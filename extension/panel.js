// The panel: type a ZIP, see the nearest tracked data center, the officials who decide and a letter to send.
// The same code runs in two places: as the extension's own page (app.html), and as a side drawer on
// FracTracker's tracker page. The tracker's data is a public service, so neither needs the other.
(() => {
  if (window.__dcfPanel) return;
  window.__dcfPanel = true;

  // The cache holds the tracker's whole download, already cleaned by tracker.js.
  const CACHE_KEY = 'dcfC1Cache';
  const PREFS_KEY = 'dcfPrefs';
  const PENDING_KEY = 'dcfPending';
  // True on the extension's own page; false in the drawer on the tracker's page.
  const SOLO = window.__dcfSolo === true || /^(chrome|moz)-extension:$/.test(location.protocol);
  const CACHE_MS = 30 * 60 * 1000;
  const NEARBY_COUNT = 6; // "Closest" list at first
  const NEARBY_MAX = 15; // after "Show more"

  // ---------- small utilities ----------

  const RAW = Symbol('raw');
  const raw = (s) => ({ [RAW]: String(s) });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function show(v) {
    if (v == null || v === false) return '';
    if (Array.isArray(v)) return v.map(show).join('');
    if (typeof v === 'object' && RAW in v) return v[RAW];
    return esc(v);
  }
  // Tagged template that escapes every interpolated value unless it was built with html`` or raw().
  function html(strings, ...vals) {
    let out = strings[0];
    vals.forEach((v, i) => { out += show(v) + strings[i + 1]; });
    return raw(out);
  }
  const setHTML = (el, frag) => { el.innerHTML = frag[RAW]; };
  // A catalog string with html`` fragments dropped into its {slots}, so markup stays out of the catalog.
  function tx(key, vars, slots = {}) {
    return html`${t(key, vars).split(/\{(\w+)\}/).map((part, i) => (i % 2 ? (part in slots ? slots[part] : `{${part}}`) : part))}`;
  }

  function safeHref(u) {
    const s = String(u || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    if (s.startsWith('/') && !s.startsWith('//')) return s;
    return '';
  }

  const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  const memStore = {};
  const store = {
    async get(key) {
      if (!hasChrome) return memStore[key];
      try { return (await chrome.storage.local.get(key))[key]; } catch { return undefined; }
    },
    async set(key, value) {
      if (!hasChrome) { memStore[key] = value; return; }
      try { await chrome.storage.local.set({ [key]: value }); } catch { /* storage full or unavailable: keep going without cache */ }
    },
    async remove(key) {
      if (!hasChrome) { delete memStore[key]; return; }
      try { await chrome.storage.local.remove(key); } catch { /* ignore */ }
    },
  };

  // The big data tables (ZIP codes, officials, photos) are ES modules loaded on first use, so visiting
  // the tracker costs nothing until someone opens the panel. Officials and portraits are bundled per
  // state (data/leaders/<xx>.js, data/photos/<xx>.js), so a search loads only the state it shows.
  const extUrl = (p) => (hasChrome && chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL(p) : (window.__dcfBase || '/') + p);
  const mods = {};
  function mod(name) {
    if (!/^[a-z]+(\/[a-z]{2})?$/.test(name)) return Promise.resolve({});
    if (!mods[name]) mods[name] = import(extUrl(`data/${name}.js`)).catch(() => ({}));
    return mods[name];
  }
  const NO_LEADERS = { state: null, counties: {}, munis: {}, asOf: '' };
  async function leadersFor(stateName) {
    const abbr = DCF.STATE_ABBR[stateName];
    const info = DCF.stateInfo(stateName);
    if (!abbr || (info && info.officials === false)) return NO_LEADERS;
    const m = await mod(`leaders/${abbr.toLowerCase()}`);
    return { state: m.STATE || null, counties: m.COUNTIES || {}, munis: m.MUNIS || {}, asOf: m.AS_OF || '' };
  }

  // First and last name initials, ignoring nicknames, middle initials and suffixes ("Aisha N. Braveboy" -> "AB").
  function initials(name) {
    const words = String(name).replace(/["“”(].*?["“”)]/g, ' ').split(/\s+/)
      .filter((w) => /^[A-Z]/.test(w) && !/^(Jr|Sr|II|III|IV|Dr)\.?,?$/.test(w) && !/^[A-Z]\.$/.test(w));
    return words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] || '?')[0];
  }
  const minutesAgo = (ts) => {
    const m = Math.round((Date.now() - ts) / 60000);
    return m < 1 ? t('panel.just_now') : m === 1 ? t('panel.one_minute_ago') : t('panel.minutes_ago', { m });
  };

  // A small stable number from a record id, to vary what is shown between projects.
  const idHash = (id) => [...String(id)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 9973, 7);

  // ---------- data ----------

  let dataCache = null; // { ts, rows, wins }

  async function loadData(force = false) {
    if (!force && dataCache && Date.now() - dataCache.ts < CACHE_MS) return dataCache;
    if (!force) {
      const saved = await store.get(CACHE_KEY);
      if (saved && Array.isArray(saved.rows) && Date.now() - saved.ts < CACHE_MS) return (dataCache = { wins: [], ...saved });
    }
    let got;
    try { got = await DCF_TRACKER.load(); } catch (err) { throw new Error(t('panel.http_error', { status: err && err.message ? err.message : '' })); }
    dataCache = { ts: Date.now(), rows: got.rows, wins: got.wins };
    await store.set(CACHE_KEY, dataCache);
    return dataCache;
  }

  async function lookupZip(zip) {
    const { ZIPS } = await mod('zips');
    const hit = DCF.zipInfo(zip, ZIPS);
    if (hit) return hit;
    if (!hasChrome || !chrome.runtime || !chrome.runtime.sendMessage) return null;
    try {
      const r = await chrome.runtime.sendMessage({ type: 'dcf-zip-lookup', zip });
      return r && Number.isFinite(r.lat) ? { zip, ...r, county: '', label: [r.place, r.state].filter(Boolean).join(', ') } : null;
    } catch {
      return null;
    }
  }

  const outsideHint = () => t('panel.outside_hint');
  const idleText = () => t('panel.idle_text');

  // ---------- shell ----------

  const host = document.createElement('div');
  host.id = 'dcf-root';
  const root = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = DCF_CSS;
  root.appendChild(style);

  const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.6A2.6 2.6 0 1 1 12 6.4a2.6 2.6 0 0 1 0 5.2z"/></svg>';
  const RACK = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="4" width="22" height="7" rx="2" fill="#fff"/><rect x="5" y="12.5" width="22" height="7" rx="2" fill="#fff" opacity=".85"/><rect x="5" y="21" width="22" height="7" rx="2" fill="#fff" opacity=".7"/><circle cx="9.5" cy="7.5" r="1.4" fill="#025687"/><circle cx="9.5" cy="16" r="1.4" fill="#025687"/><circle cx="9.5" cy="24.5" r="1.4" fill="#025687"/></svg>';

  const ICON_ME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 12a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zm0 2c-4.4 0-8 2.3-8 5.2V21h16v-1.8c0-2.9-3.6-5.2-8-5.2z"/></svg>';

  const wrap = document.createElement('div');
  const $ = (sel) => root.querySelector(sel);
  let launch, drawer, form, input, hint, inactiveBox, body, goBtn, sugList, fullBtn, langSel;

  const shellLaunch = () => html`<button class="launch" type="button" title="${t('panel.launch_title')}">${raw(PIN)}<span>${t('panel.launch_label')}</span></button>`;
  const shellHeader = () => html`<header class="top">
        ${raw(RACK)}
        <div><div class="t" id="dcf-title">${t('panel.drawer_title')}</div><div class="s">${t('panel.drawer_sub', { publisher: DCF_TRACKER.PUBLISHER })}</div></div>
        <select class="lang" aria-label="${t('panel.language')}">${DCF_I18N.langs.map((code) => html`<option value="${code}" ${code === DCF_I18N.lang ? 'selected' : ''}>${DCF_I18N.NAMES[code]}</option>`)}</select>
        <button class="full-btn" type="button" aria-label="${t('panel.full_screen')}" title="${t('panel.full_screen')}" aria-pressed="false">⤢</button>
        <button class="x" type="button" aria-label="${t('panel.close_panel')}">×</button>
      </header>`;
  const shellSearch = () => html`<form class="search" novalidate>
        <label class="lbl" for="dcf-zip">${t('panel.zip_label')}</label>
        <div class="row">
          <input id="dcf-zip" type="text" autocomplete="off" maxlength="48" placeholder="${t('panel.zip_placeholder')}" aria-describedby="dcf-hint" role="combobox" aria-autocomplete="list" aria-expanded="false">
          <button class="btn-go" type="submit">${t('panel.find')}</button>
          <ul class="sug" role="listbox" hidden></ul>
        </div>
        <div class="hint" id="dcf-hint" aria-live="polite"></div>
        <label class="toggle"><input type="checkbox" class="inactive"> ${t('panel.include_inactive')}</label>
        <details class="me">
          <summary>${raw(ICON_ME)}<span class="me-t">${t('panel.me_summary')}</span><span class="me-name"></span></summary>
          <div class="me-form">
            <div class="me-h">${t('panel.your_details')}</div>
            <input data-me="name" placeholder="${t('panel.ph_me_name')}" autocomplete="name">
            <input data-me-home maxlength="5" inputmode="numeric" placeholder="${t('panel.ph_home_zip')}" autocomplete="postal-code">
            <div class="me-homenote" aria-live="polite"></div>
            <input data-me="street" placeholder="${t('panel.ph_street')}" autocomplete="street-address">
            <input data-me="email" placeholder="${t('panel.ph_email')}" autocomplete="email">
            <input data-me="phone" placeholder="${t('panel.ph_phone')}" autocomplete="tel">
            <div class="me-note">${t('panel.me_note')}</div>
          </div>
        </details>
      </form>`;

  // The launch button, drawer header and search form. After the first build they are replaced in place
  // (the drawer, its body and the composer stay), so a language change keeps the search and the result.
  function renderShell() {
    let keep = null;
    if (!drawer) {
      setHTML(wrap, html`
    ${shellLaunch()}
    <aside class="drawer" role="dialog" aria-modal="false" aria-labelledby="dcf-title">
      ${shellHeader()}
      ${shellSearch()}
      <div class="body" tabindex="-1"></div>
    </aside>`);
      root.appendChild(wrap);
      drawer = $('.drawer');
      body = $('.body');
    } else {
      keep = { hidden: launch.hidden, value: input.value, hint: hint.textContent, err: hint.classList.contains('err'), inactive: inactiveBox.checked, disabled: goBtn.disabled };
      replaceWith(launch, shellLaunch());
      replaceWith($('header.top'), shellHeader());
      replaceWith(form, shellSearch());
      suggestions = []; sugActive = -1;
    }
    launch = $('.launch');
    form = $('.search');
    input = $('#dcf-zip');
    hint = $('.hint');
    inactiveBox = $('.inactive');
    goBtn = $('.btn-go');
    sugList = $('.sug');
    fullBtn = $('.full-btn');
    langSel = $('.lang');
    if (keep) {
      launch.hidden = keep.hidden;
      input.value = keep.value;
      hint.textContent = keep.hint;
      hint.classList.toggle('err', keep.err);
      inactiveBox.checked = keep.inactive;
      goBtn.disabled = keep.disabled;
      syncFullBtn(drawer.classList.contains('full'));
    }
    wireShell();
  }

  function wireShell() {
    // "Your details" beside the search. Enter in one of its fields must not start a search.
    const me = $('.me');
    me.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) e.preventDefault(); });
    me.addEventListener('input', (e) => { onMeInput(e.target); });
    Promise.resolve().then(fillMe); // after start-up has finished, so the saved record can be read
    launch.addEventListener('click', openDrawer);
    $('.x').addEventListener('click', closeDrawer);
    fullBtn.addEventListener('click', () => setFull(!isFull()));
    langSel.addEventListener('change', () => { const code = langSel.value; store.set('dcfLang', code); setLang(code); });
    sugList.addEventListener('mousedown', (e) => {
      const li = e.target.closest('li[data-i]');
      if (li) { e.preventDefault(); choosePlace(suggestions[Number(li.dataset.i)]); }
    });

    input.addEventListener('input', async () => {
      hint.classList.remove('err');
      const raw = input.value;
      if (/^\s*\d/.test(raw)) {
        // A ZIP: digits only, five at most.
        input.value = raw.replace(/\D/g, '').slice(0, 5);
        showSuggestions([]);
        const z = input.value;
        if (z.length < 5) { hint.textContent = ''; return; }
        const { ZIPS } = await mod('zips');
        if (input.value !== z) return;
        const hit = DCF.zipInfo(z, ZIPS);
        hint.textContent = hit ? hit.label : outsideHint();
        return;
      }
      hint.textContent = '';
      const { name, bad } = DCF.parsePlace(raw);
      if (bad) { hint.textContent = t('panel.not_a_state', { bad }); showSuggestions([]); return; }
      if (name.replace(/[^A-Za-z0-9]/g, '').length < 4) { showSuggestions([]); return; }
      if (!dataCache) loadData().catch(() => {}); // so project names can appear on the next keystroke
      const { ZIPS } = await mod('zips');
      if (input.value !== raw) return;
      const towns = DCF.searchPlaces(ZIPS, raw, 6);
      const list = [...towns, ...searchProjects(raw, towns.length ? 3 : 6)];
      showSuggestions(list);
      if (!list.length) hint.textContent = t('panel.no_town_or_project');
    });
    input.addEventListener('keydown', (e) => {
      if (sugList.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); sugActive = (sugActive + 1) % suggestions.length; markActive(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sugActive = (sugActive - 1 + suggestions.length) % suggestions.length; markActive(); }
      else if (e.key === 'Enter' && sugActive >= 0) { e.preventDefault(); choosePlace(suggestions[sugActive]); }
      else if (e.key === 'Tab') showSuggestions([]);
    });
    input.addEventListener('blur', () => setTimeout(() => showSuggestions([]), 150));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      search(input.value);
    });

    inactiveBox.addEventListener('change', async () => {
      await savePrefs();
      if (state.origin) runRanking().catch(showRenderError);
    });
  }

  // The interface language: the drawer's own select or the popup's (through chrome.storage.onChanged).
  function setLang(code) {
    const next = DCF_I18N.langs.includes(code) ? code : 'en';
    if (next === DCF_I18N.lang) return;
    DCF_I18N.lang = next;
    state.altFor = null; // the comparison decks hold rendered text, so they are rebuilt in the new language
    renderShell();
    rerenderView();
  }
  // Redraw what is on screen in the current language: the result and the composer over it, or the idle text.
  function rerenderView() {
    if (body.querySelector('.hero') && state.ranked.length) {
      const y = body.scrollTop;
      renderResult().then(() => { body.scrollTop = y; if (!composer.hidden) renderComposer(); }, showRenderError);
      return;
    }
    if (body.querySelector('.state.idle') && !state.origin) setStatus('idle', idleText());
    if (!composer.hidden) renderComposer();
  }

  renderShell();

  // Follow the reader's light or dark setting. A page that sets data-theme itself is followed instead.
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const syncTheme = () => {
    const page = document.documentElement.dataset.theme;
    host.classList.toggle('dark', page ? page === 'dark' : SOLO && !!darkQuery && darkQuery.matches);
  };
  syncTheme();
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener('change', syncTheme);
  new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  function openDrawer() {
    drawer.classList.add('open');
    launch.hidden = true;
    mod('zips'); // warm up the ZIP table so the as-you-type hint is instant
    setTimeout(() => input.focus(), 50);
    if (!SOLO && !state.ranked.length) followSelection();
    showTour();
  }

  // First open only: three lines on what this tool is for, then out of the way for good.
  const TOUR_KEY = 'dcfTourSeen';
  let tourChecked = false;
  async function showTour() {
    if (tourChecked) return;
    tourChecked = true;
    if (await store.get(TOUR_KEY)) return;
    const tour = document.createElement('div');
    tour.className = 'tour';
    tour.setAttribute('role', 'dialog');
    tour.setAttribute('aria-labelledby', 'dcf-tour-title');
    setHTML(tour, html`<div class="tcard">
      <div class="tt" id="dcf-tour-title">${t('panel.tour_title')}</div>
      <ol>
        <li><span class="ti">1</span><span><b>${t('panel.tour_step1_lead')}</b> ${t('panel.tour_step1')}</span></li>
        <li><span class="ti">2</span><span><b>${t('panel.tour_step2_lead')}</b> ${t('panel.tour_step2')}</span></li>
        <li><span class="ti">3</span><span><b>${t('panel.tour_step3_lead')}</b> ${t('panel.tour_step3')}</span></li>
      </ol>
      <button type="button" class="btn primary">${t('panel.tour_got_it')}</button>
      <div class="tf">${t('panel.tour_footer')}</div>
    </div>`);
    drawer.appendChild(tour);
    const done = () => { tour.remove(); store.set(TOUR_KEY, Date.now()); input.focus(); };
    tour.querySelector('button').addEventListener('click', done);
    tour.addEventListener('click', (e) => { if (e.target === tour) done(); });
    tour.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(); } });
    setTimeout(() => tour.querySelector('button').focus(), 60);
  }
  function closeDrawer() {
    if (SOLO) return; // the extension's own page is the panel: there is nothing behind it to go back to
    drawer.classList.remove('open');
    launch.hidden = false;
    launch.focus();
  }
  // Full screen: the drawer fills the page instead of sitting beside the tracker's map.
  function syncFullBtn(on) {
    fullBtn.textContent = on ? '⤡' : '⤢';
    fullBtn.title = on ? t('panel.back_to_sidebar') : t('panel.full_screen');
    fullBtn.setAttribute('aria-label', fullBtn.title);
    fullBtn.setAttribute('aria-pressed', String(on));
  }
  function setFull(on, { save = true } = {}) {
    drawer.classList.toggle('full', on);
    syncFullBtn(on);
    if (save) savePrefs();
  }
  const isFull = () => drawer.classList.contains('full');

  // A short notice at the bottom of the drawer (map moved, or why it could not).
  let toastTimer = 0;
  function toast(text, isError = false) {
    let el = root.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; drawer.appendChild(el); }
    el.textContent = text;
    el.classList.toggle('err', isError);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), isError ? 7000 : 2200);
  }

  // The link to the tracker's own map is drawn from the cached record at once, then corrected in place:
  // the tracker reissues its record numbers whenever it reloads its layer.
  async function refreshMapLink() {
    const hit = state.ranked[state.idx];
    const a = body.querySelector('a[data-map-link]');
    if (!hit || !a) return;
    try {
      const oid = await DCF_TRACKER.objectId(hit.rec.id);
      if (oid != null && state.ranked[state.idx] === hit && a.isConnected) { hit.rec.objectId = oid; a.href = DCF_TRACKER.mapLink(hit.rec, oid); }
    } catch { /* the link drawn from the cache stays */ }
  }

  // On the tracker's own page: when the reader selects a project on its map, the page address names that
  // record. Show the same project here, unless a letter is open.
  let followed = null;
  function selectedObjectId() {
    let hash = '';
    try { hash = decodeURIComponent(location.hash || ''); } catch { return null; }
    const m = hash.match(/data_s=id:[^&]*?:(\d+)/);
    return m ? Number(m[1]) : null;
  }
  async function followSelection() {
    const oid = selectedObjectId();
    if (oid == null || oid === followed || !drawer.classList.contains('open') || !composer.hidden) return;
    followed = oid;
    try { await loadData(); } catch { return; }
    const rec = dataCache.rows.find((r) => r.objectId === oid);
    const cur = state.ranked[state.idx];
    if (rec && !(cur && cur.rec.id === rec.id)) { input.value = rec.name; pickProject(rec); }
  }
  // Experience Builder changes the address without a hashchange event, so the address is also polled.
  if (!SOLO) { window.addEventListener('hashchange', followSelection); setInterval(followSelection, 1500); }

  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!sugList.hidden) { showSuggestions([]); return; } // first Escape closes the town list, the next the drawer
    closeDrawer();
  });

  // ---------- search state ----------

  const state = { origin: null, ranked: [], idx: 0, zoomedFor: null, showAllSources: false, alt: null, altFor: null, animatedFor: null, pendingIdx: 0, noNavFor: null, topIdx: [], sites: { muni: '', county: '' }, nearMore: false, home: null, withInactive: false };

  // The box takes a ZIP code or "Town, ST". Town suggestions appear once four letters are typed.
  let suggestions = []; let sugActive = -1;
  function showSuggestions(list) {
    suggestions = list; sugActive = list.length ? 0 : -1;
    sugList.hidden = !list.length;
    input.setAttribute('aria-expanded', String(!!list.length));
    setHTML(sugList, html`${list.map((p, i) => html`<li role="option" data-i="${i}" class="${i === sugActive ? 'on' : ''}" aria-selected="${String(i === sugActive)}">${p.kind === 'project'
      ? html`<span class="nm">${p.name}</span><span class="st">${t('panel.sug_project', { sub: p.sub })}</span>`
      : html`<span class="nm">${p.name}, ${p.abbr}</span><span class="st">${p.county ? t('panel.sug_county_sep', { county: p.county }) : ''}${t('panel.sug_zip', { zip: p.zip })}</span>`}</li>`)}`);
  }
  function markActive() {
    [...sugList.children].forEach((li, i) => { li.classList.toggle('on', i === sugActive); li.setAttribute('aria-selected', String(i === sugActive)); });
  }
  function choosePlace(p) {
    input.value = p.label;
    showSuggestions([]);
    if (p.kind === 'project') pickProject(p.rec);
    else search(p.zip, false, p.label);
  }

  // Project names from the cached rows, for the search box. Exact, then word-start, then substring.
  const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  function searchProjects(query, limit = 5) {
    const rows = (dataCache && dataCache.rows) || [];
    const k = normName(query);
    if (k.length < 4) return [];
    const scored = [];
    for (const rec of rows) {
      if (!DCF.inCoverage(rec)) continue;
      const name = normName(rec.name);
      if (!name) continue;
      const score = name === k ? 3 : name.startsWith(k) ? 2 : name.includes(k) ? 1 : 0;
      if (score) scored.push({ rec, score });
    }
    return scored.sort((a, b) => b.score - a.score || a.rec.name.localeCompare(b.rec.name)).slice(0, limit)
      .map(({ rec }) => ({ kind: 'project', rec, name: rec.name, label: rec.name, sub: t('panel.sug_phase_place', { phase: DCF.phaseLabel(rec.phase), place: DCF.placeLine(rec.municipality) }) }));
  }

  // Show one project chosen by name. Distances stay measured from the searched ZIP when there is one;
  // otherwise the project's own site stands in as the origin.
  async function pickProject(rec) {
    goBtn.disabled = true;
    setStatus('loading', t('panel.finding_project', { project: rec.name }));
    try {
      await loadData();
      if (!state.origin || !state.origin.zip) {
        const site = DCF.sitePoints(rec)[0];
        if (!site) { hint.textContent = t('panel.no_location', { project: rec.name }); hint.classList.add('err'); setStatus('idle', idleText()); return; }
        const muni = rec.municipality || {};
        state.origin = { zip: '', lat: site.lat, lon: site.lon, place: (muni.towns || [])[0] || rec.name, county: (muni.counties || [])[0] || '', state: DCF.stateCode(rec.state) || rec.state, label: DCF.placeLine(muni) };
      }
      // A withdrawn or rejected project is shown for this pick only; the checkbox and its saved preference stay as they are.
      state.withInactive = DCF.INACTIVE_PHASES.has(String(rec.phase || '').toLowerCase());
      if (state.withInactive && !inactiveBox.checked) toast(t('panel.inactive_toast', { name: rec.name, phase: DCF.phaseLabel(rec.phase).toLowerCase() }));
      const ranked = DCF.rankByDistance(dataCache.rows, state.origin.lat, state.origin.lon, { includeInactive: inactiveBox.checked || state.withInactive });
      const idx = ranked.findIndex((h) => h.rec.id === rec.id);
      if (idx < 0) toast(t('panel.no_location_nearest', { project: rec.name }), true);
      state.pendingIdx = Math.max(0, idx);
      await runRanking();
      state.nearMore = idx >= NEARBY_COUNT;
      const near = body.querySelector('section.near-blk');
      if (state.nearMore && near) replaceWith(near, nearby());
    } catch (err) {
      showRenderError(err);
    } finally {
      goBtn.disabled = false;
    }
  }
  // "Town, ST" -> the town's central ZIP; a bare ZIP passes through.
  async function resolveQuery(q) {
    q = String(q || '').trim();
    if (DCF.isZip(q)) return { zip: q, label: '' };
    const { ZIPS } = await mod('zips');
    const [best] = DCF.searchPlaces(ZIPS, q, 1);
    if (best) return { zip: best.zip, label: best.label };
    await loadData().catch(() => null);
    const [proj] = searchProjects(q, 1);
    return proj ? { project: proj.rec } : null;
  }

  async function savePrefs() {
    await store.set(PREFS_KEY, { zip: input.value, includeInactive: inactiveBox.checked, full: isFull() });
  }

  function setStatus(kind, text, extra) {
    if (kind === 'loading') {
      setHTML(body, html`<div class="state"><div class="spinner"></div><p>${text}</p></div>`);
    } else {
      setHTML(body, html`<div class="state ${kind}"><p>${text}</p>${extra || ''}</div>`);
      const retry = body.querySelector('.retry');
      if (retry) retry.addEventListener('click', () => search(input.value, true));
    }
  }

  async function search(query, force = false, shown = '') {
    goBtn.disabled = true;
    const resolved = await resolveQuery(query).finally(() => { goBtn.disabled = false; });
    if (!resolved) {
      hint.textContent = DCF.parsePlace(query).name.length >= 4
        ? t('panel.no_town_or_project_submit')
        : t('panel.enter_zip_or_town');
      hint.classList.add('err');
      input.focus();
      return;
    }
    if (resolved.project) { input.value = resolved.project.name; showSuggestions([]); return pickProject(resolved.project); }
    const zip = resolved.zip;
    input.value = shown || resolved.label || zip;
    showSuggestions([]);
    goBtn.disabled = true;
    setStatus('loading', t('panel.finding_nearest'));
    try {
      const origin = await lookupZip(zip);
      if (!origin) {
        hint.textContent = t('panel.zip_not_found', { zip });
        hint.classList.add('err');
        setStatus('idle', idleText());
        return;
      }
      hint.classList.remove('err');
      hint.textContent = origin.label;
      await loadData(force);
      state.origin = origin;
      state.withInactive = false;
      await savePrefs();
      await runRanking();
    } catch (err) {
      setStatus('error', t('panel.load_error', { error: err && err.message ? err.message : '' }), html`<button class="retry" type="button">${t('panel.try_again')}</button>`);
    } finally {
      goBtn.disabled = false;
    }
  }

  async function runRanking() {
    closeComposer(); // the roster is rebuilt below, so the composer's recipient indexes would point at the wrong people
    state.ranked = DCF.rankByDistance(dataCache.rows, state.origin.lat, state.origin.lon, { includeInactive: inactiveBox.checked || state.withInactive });
    state.idx = state.pendingIdx && state.pendingIdx < state.ranked.length ? state.pendingIdx : 0;
    state.pendingIdx = 0;
    state.showAllSources = false;
    state.nearMore = false;
    state.altFor = null;
    state.animatedFor = null;
    if (!state.ranked.length) {
      setStatus('idle', t('panel.no_match'));
      return;
    }
    await renderResult();
  }

  // ---------- rendering ----------

  function phaseChip(phase) {
    const key = String(phase || '').toLowerCase();
    return html`<span class="chip ph-${key.replace(/[^a-z]/g, '')}">${DCF.phaseLabel(phase)}</span>`;
  }

  // The zoom view: a map that starts wide and flies in on the project (extension/sitemap.js). The frame
  // is filled by mountMap() once the result is in the page.
  function picture(hit) {
    const conf = hit.site.locationConfidence || hit.rec.locationConfidence;
    const hasZip = !!(state.origin && state.origin.zip);
    const acres = DCF.metric(hit.rec, 'sizeAcres', 'sizeAcresMax');
    const topAcres = acres.max || acres.min;
    return html`
      <figure class="pic">
        <div class="pic-h">
          <h3>${t('panel.zoom_heading')}</h3>
          <span class="coords">${Number(hit.site.lat).toFixed(4)}, ${Number(hit.site.lon).toFixed(4)}</span>
        </div>
        <div class="frame"><div class="loading">${t('panel.loading_imagery')}</div></div>
        <figcaption class="cap">
          <span class="key"><i class="k-site" style="background: ${DCF.stageInfo(hit.rec.phase).color}"></i>${t('panel.zoom_key_site')}</span>
          <span class="key"><i class="k-other"></i>${t('panel.zoom_key_other')}</span>
          ${hasZip ? html`<span class="key"><i class="k-zip"></i>${t('panel.zoom_key_zip')}</span>` : ''}
          ${topAcres ? html`<span class="key"><i class="k-area"></i>${t('panel.zoom_key_area', { acres: DCF.count(topAcres) })}</span>` : ''}
          <span class="cap-line">${conf && DCF.CONFIDENCE[conf] ? html`${DCF.label(DCF.CONFIDENCE, conf)} · ` : ''}<span data-zm-attr>${t('panel.attribution_map')}</span></span>
        </figcaption>
      </figure>`;
  }

  let siteMap = null;
  function mountMap() {
    if (siteMap) { siteMap.destroy(); siteMap = null; }
    const frame = body.querySelector('.pic .frame');
    const hit = state.ranked[state.idx];
    if (!frame || !hit || typeof DCF_SITEMAP === 'undefined') return;
    const { rec, site } = hit;
    const o = state.origin;
    const attr = body.querySelector('.pic [data-zm-attr]');
    const acres = DCF.metric(rec, 'sizeAcres', 'sizeAcresMax');
    const topAcres = acres.max || acres.min;
    siteMap = DCF_SITEMAP.mount(frame, {
      site: { lat: site.lat, lon: site.lon },
      color: DCF.stageInfo(rec.phase).color,
      confidence: site.locationConfidence || rec.locationConfidence,
      origin: o && o.zip && Number.isFinite(o.lat) && Number.isFinite(o.lon) ? { lat: o.lat, lon: o.lon, label: t('panel.pic_zip_badge', { zip: o.zip }) } : null,
      area: topAcres ? { m2: topAcres * 4046.8564, label: `${DCF.count(topAcres)} ${t('panel.unit_acres')}` } : null,
      others: (dataCache ? dataCache.rows : []).filter((r) => r.id !== rec.id).map((r) => ({ id: r.id, lat: r.lat, lon: r.lon, name: r.name, color: DCF.stageInfo(r.phase).color })),
      // The fly-in plays when a new project appears, not when the same one is drawn again.
      animate: state.zoomedFor !== rec.id,
      text: {
        group: t('panel.zoom_group', { project: rec.name }), zoomIn: t('panel.zoom_in'), zoomOut: t('panel.zoom_out'), replay: t('panel.zoom_replay'),
        map: t('panel.zoom_layer_map'), satellite: t('panel.view_satellite'), pick: t('panel.zoom_pick'),
        stops: { trip: t('panel.zoom_key_zip'), region: t('panel.zoom_stop_region'), area: t('panel.zoom_stop_area'), site: t('panel.zoom_stop_site') },
      },
      onPick: (id) => { const r = dataCache && dataCache.rows.find((x) => x.id === id); if (r) pickProject(r); },
      onMove: ({ layer }) => { if (attr) attr.textContent = layer === 'satellite' ? t('panel.attribution_imagery') : t('panel.attribution_map'); },
    });
    state.zoomedFor = rec.id;
  }

  function mediaBlock(rec) {
    const items = (Array.isArray(rec.media) ? rec.media : []).filter((m) => safeHref(m.src));
    if (!items.length) return '';
    return items.slice(0, 2).map((m) => {
      const src = safeHref(m.src);
      const credit = m.credit ? (safeHref(m.creditUrl) ? html`<a href="${safeHref(m.creditUrl)}" target="_blank" rel="noopener">${m.credit}</a>` : m.credit) : '';
      const el = m.type === 'video'
        ? html`<video controls preload="metadata" src="${src}"></video>`
        : html`<img src="${src}" alt="${m.caption || rec.name}">`;
      const mcap = m.caption && credit ? tx('panel.media_caption_join', { caption: m.caption }, { credit }) : html`${m.caption || ''}${credit}`;
      return html`<div class="media">${el}<div class="mcap">${mcap}</div></div>`;
    });
  }

  const ICON_MAIL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M3.5 6.5h17v11h-17zM3.5 7l8.5 6 8.5-6"/></svg>';
  const ICON_PHONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M6.6 3.5h3l1.6 4-2 1.4a11 11 0 0 0 5.9 5.9l1.4-2 4 1.6v3a2 2 0 0 1-2.1 2A16.5 16.5 0 0 1 4.6 5.6a2 2 0 0 1 2-2.1z"/></svg>';
  const ICONS = {
    power: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 2 4 13.5h6.2L9 22l10-12.2h-6.3z"/></svg>',
    land: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 20h18v2H3zm4-2-4-6 4-6 4 6zm8-2-3-4.5L15 7l3 4.5zm-2.5 2L16 13l5 5z"/></svg>',
    building: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 21V8l9-5 9 5v13h-6v-6H9v6zm4-9h2v-2H7zm4 0h2v-2h-2zm4 0h2v-2h-2z"/></svg>',
    cost: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M11 2h2v2.1c2.3.3 4 1.8 4.2 4h-2.4c-.2-1.1-1.3-1.9-2.8-1.9-1.7 0-2.8.8-2.8 2 0 1.1.9 1.6 3.1 2.1 3.1.7 5.1 1.7 5.1 4.4 0 2.3-1.8 3.9-4.4 4.2V21h-2v-2.1c-2.6-.3-4.4-1.9-4.6-4.3h2.4c.2 1.3 1.5 2.2 3.2 2.2 1.8 0 3-.8 3-2.1 0-1.1-.8-1.7-3.3-2.2C8.8 11.9 7 10.8 7 8.3c0-2.1 1.6-3.8 4-4.2z"/></svg>',
    carbon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 19a5 5 0 0 1-.6-9.96A6.5 6.5 0 0 1 18.9 10.2 4.5 4.5 0 0 1 18 19z"/></svg>',
    jobs: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm7 1a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 19.5C2 16.5 5.1 14 9 14s7 2.5 7 5.5V21H2zm15.5 1.5v-1.5c0-1.6-.6-3-1.6-4.2 3.3.3 6.1 2.3 6.1 4.7V21z"/></svg>',
    timeline: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 2h2v2h6V2h2v2h3v18H4V4h3zm-1 7v11h12V9zm2 2h3v3H8z"/></svg>',
  };

  // One "big figure" card: headline number, then plain-English comparisons.
  function figure(kind, labelText, big, unit, lines, extra = '') {
    return html`<div class="fig ${kind}">
      <div class="ico">${raw(ICONS[kind])}</div>
      <div class="fbody">
        <div class="fk">${labelText}</div>
        <div class="big"><span class="num">${big}</span>${unit ? html`<span class="unit">${unit}</span>` : ''}</div>
        ${lines.length ? html`<ul class="ana">${lines.map((text) => html`<li>${text}</li>`)}</ul>` : ''}
        ${extra}
      </div>
    </div>`;
  }

  function meter(share, caption) {
    const pct = Math.min(share, 1) * 100;
    return html`<div class="meter" role="img" aria-label="${caption}"><span data-w="${pct.toFixed(1)}"></span>${share > 1 ? html`<em>×${String(Number(share.toFixed(1)))}</em>` : ''}</div><div class="mcap">${caption}</div>`;
  }

  // Shuffle the "could instead…" comparisons once per project, so re-renders keep the same ones.
  function buildDecks(rec, inputs) {
    if (state.altFor === rec.id && state.alt) return;
    state.altFor = rec.id;
    state.alt = {};
    for (const { kind, value, heading } of inputs) {
      if (value) state.alt[kind] = { items: DCF_PERSPECTIVES.deck(kind, value, { state: rec.state }), i: 0, heading };
    }
  }

  function fillTemplate(item) {
    return item.text.split(/\{(\w+)\}/).map((part, i) => (i % 2 ? (item[part] != null ? html`<b>${item[part]}</b>` : `{${part}}`) : part));
  }

  function altBlock(kind) {
    const d = state.alt && state.alt[kind];
    if (!d || !d.items.length) return '';
    const shown = [...new Set([0, 1].map((k) => d.items[(d.i + k) % d.items.length]))];
    return html`<div class="alt" data-kind="${kind}">
      <div class="alt-h">${d.heading}</div>
      <ul>${shown.map((item) => html`<li>${fillTemplate(item)}</li>`)}</ul>
      ${d.items.length > 2 ? html`<button type="button" class="shuffle" data-kind="${kind}">${t('panel.another_comparison')}</button>` : ''}
    </div>`;
  }

  // The headline figures in one row under the title: what the project draws, emits, covers and costs,
  // each with one comparison. The cards below carry the rest.
  function kpis(rec) {
    const mw = DCF.metric(rec, 'capacityMw', 'capacityMaxMw');
    const acres = DCF.metric(rec, 'sizeAcres', 'sizeAcresMax');
    const cost = DCF.costInfo(rec);
    const cell = (kind, labelText, big, unit, sub) => html`<div class="kpi ${kind}">
        <div class="kk">${labelText}</div>
        <div class="kv"><span class="num">${big}</span>${unit ? html`<span class="unit">${unit}</span>` : ''}</div>
        <div class="ks">${sub}</div>
      </div>`;
    const cells = [];
    if (mw.min) {
      const top = mw.max || mw.min;
      cells.push(cell('power', t('panel.power_capacity'), DCF.range(mw.min, mw.max, DCF.count), t('panel.unit_mw'), t('panel.kpi_homes', { n: DCF.powerCompare(top, rec.state).homes })));
      const carbon = DCF.carbonCompare(top, rec);
      if (carbon) cells.push(cell('carbon', t('panel.carbon'), carbon.tonsText, t('panel.carbon_unit'), t('panel.kpi_cars', { n: carbon.cars })));
    }
    if (acres.min) cells.push(cell('land', t('panel.land'), DCF.range(acres.min, acres.max, DCF.count), t('panel.unit_acres'), t('panel.kpi_fields', { n: DCF.landCompare(acres.max || acres.min).fields })));
    const sqft = DCF.metric(rec, 'facilitySizeSqft');
    if (sqft.min) cells.push(cell('building', t('panel.building_size'), DCF.count(sqft.min), t('panel.unit_sqft'), t('panel.kpi_floor', { n: DCF.floorCompare(sqft.min).fields })));
    if (cost.kind !== 'none') {
      cells.push(cell('cost', t('panel.project_cost'), cost.text, '', html`<span class="tag ${cost.kind === 'reported' ? 'rep' : 'est'}">${t(cost.kind === 'reported' ? 'panel.tag_reported' : 'panel.tag_estimate')}</span>`));
    }
    if (!cells.length) return '';
    return html`<section class="kpis" aria-label="${t('panel.kpi_heading')}">${cells}</section>`;
  }

  function numbers(rec) {
    const mw = DCF.metric(rec, 'capacityMw', 'capacityMaxMw');
    const acres = DCF.metric(rec, 'sizeAcres', 'sizeAcresMax');
    const sqft = DCF.metric(rec, 'facilitySizeSqft');
    const buildings = DCF.metric(rec, 'numberOfBuildings', 'numberOfBuildingsMax');
    const cost = DCF.costInfo(rec);
    const cards = [];
    const missing = [];
    const H = DCF_PERSPECTIVES.HEADINGS;
    // Ranges: size comparisons use the top of the range (matching "up to"); money uses the low end.
    buildDecks(rec, [
      { kind: 'power', value: (mw.max || mw.min) * 8760, heading: H.power },
      { kind: 'land', value: acres.max || acres.min, heading: H.land },
      { kind: 'floor', value: sqft.min, heading: H.floor },
      { kind: 'money', value: cost.low, heading: cost.high > cost.low ? t('panel.money_heading_low', { amount: DCF.money(cost.low) }) : H.money },
    ]);

    if (mw.min) {
      const top = mw.max || mw.min;
      const p = DCF.powerCompare(top, rec.state);
      const upTo = mw.max ? t('panel.up_to') : '';
      const shareText = p.share >= 0.995
        ? t('panel.share_times', { share: String(Number(p.share.toFixed(1))), city: p.city.name })
        : t('panel.share_percent', { percent: Math.max(1, Math.round(p.share * 100)), city: p.city.name });
      const atTop = upTo ? t('panel.at_top', { mw: DCF.count(top) }) : t('panel.it');
      cards.push(figure('power', t('panel.power_capacity'), DCF.range(mw.min, mw.max, DCF.count), t('panel.unit_mw'), [
        tx('panel.power_homes', { atTop }, { homes: html`<b>${p.homes}</b>` }),
        tx('panel.power_hour', {}, { time: html`<b>${p.hourAsHome}</b>` }),
        tx('panel.power_city', { city: p.city.name }, { time: html`<b>${p.cityTime}</b>` }),
      ], html`${meter(p.share, `${upTo ? t('panel.up_to_cap') : ''}${shareText}`)}${altBlock('power')}`));
    } else missing.push(t('panel.missing_power'));

    // Carbon at full load, from the state's grid rate or the gas rate for an on-site gas plant.
    const carbon = mw.min ? DCF.carbonCompare(mw.max || mw.min, rec) : null;
    if (carbon) {
      cards.push(figure('carbon', t('panel.carbon'), carbon.tonsText, t('panel.carbon_unit'), [
        tx('panel.carbon_cars', {}, { cars: html`<b>${carbon.cars}</b>` }),
      ], html`<div class="fnote">${carbon.gas ? t('panel.carbon_gas_note') : t('panel.carbon_grid_note', { state: rec.state, year: carbon.year })}</div>`));
    }

    if (acres.min) {
      const top = acres.max || acres.min;
      const l = DCF.landCompare(top);
      const upTo = acres.max ? t('panel.up_to_cap') : '';
      const lines = [tx('panel.land_fields', { upTo }, { fields: html`<b>${l.fields}</b>` })];
      cards.push(figure('land', t('panel.land'), DCF.range(acres.min, acres.max, DCF.count), l.sqmi ? t('panel.unit_acres_sqmi', { sqmi: l.sqmi }) : t('panel.unit_acres'), lines, altBlock('land')));
    } else missing.push(t('panel.missing_land'));

    if (sqft.min || buildings.min) {
      const lines = [];
      const noun = (buildings.max || buildings.min) === 1 ? t('panel.building_one') : t('panel.building_many');
      const bText = buildings.min ? t('panel.buildings_text', { range: DCF.range(buildings.min, buildings.max, DCF.count), noun }) : '';
      if (sqft.min) {
        const f = DCF.floorCompare(sqft.min);
        lines.push(tx('panel.floor_fields', {}, { fields: html`<b>${f.fields}</b>` }));
        if (bText) lines.push(tx('panel.spread_across', {}, { buildings: html`<b>${bText}</b>` }));
        cards.push(figure('building', t('panel.building_size'), DCF.count(sqft.min), t('panel.unit_sqft'), lines, altBlock('floor')));
      } else {
        cards.push(figure('building', t('panel.buildings_planned'), DCF.range(buildings.min, buildings.max, DCF.count), noun, []));
        missing.push(t('panel.missing_floor'));
      }
    } else missing.push(t('panel.missing_building'));

    const per = cost.kind !== 'none' ? DCF.perResident(cost.low, cost.high, rec.state) : null;
    const perLine = per ? [tx('panel.per_resident', { who: per.who }, { amount: html`<b>${per.text}</b>` })] : [];
    if (cost.kind === 'reported') {
      cards.push(figure('cost', html`${t('panel.project_cost')} <span class="tag rep">${t('panel.tag_reported')}</span>`, cost.text, '', perLine,
        html`${altBlock('money')}<div class="fnote">${t('panel.cost_published', { qualifier: cost.qualifier ? t('panel.cost_qualifier', { qualifier: cost.qualifier }) : '' })}</div>`));
    } else if (cost.kind === 'estimate') {
      cards.push(figure('cost', html`${t('panel.project_cost')} <span class="tag est">${t('panel.tag_estimate')}</span>`, cost.text, '', perLine,
        html`${altBlock('money')}<div class="fnote">${t('panel.cost_estimate_note', { basis: cost.basis })}</div>`));
    } else missing.push(t('panel.missing_cost'));

    // Permanent jobs, set against the land and the money.
    const jobsL = DCF.metric(rec, 'jobsLongTerm').min;
    const jobsC = DCF.metric(rec, 'jobsConstruction').min;
    if (jobsL) {
      const lines = [];
      const topAcres = acres.max || acres.min;
      if (topAcres && jobsL < topAcres) lines.push(tx('panel.jobs_per_acre', {}, { acres: html`<b>${DCF.friendly(topAcres / jobsL)}</b>` }));
      if (cost.kind !== 'none' && cost.low) lines.push(tx('panel.cost_per_job', {}, { amount: html`<b>${DCF.money(cost.low / jobsL)}</b>` }));
      if (jobsC) lines.push(tx('panel.jobs_construction_line', {}, { n: html`<b>${DCF.count(jobsC)}</b>` }));
      cards.push(figure('jobs', t('panel.jobs_card'), DCF.count(jobsL), jobsL === 1 ? t('panel.jobs_unit_one') : t('panel.jobs_unit_many'), lines,
        html`<div class="fnote">${t('panel.jobs_note')}</div>`));
    }

    // Announcement to planned opening.
    const tl = DCF.timeline(rec);
    if (tl) {
      cards.push(figure('timeline', t('panel.timeline'), tl.yearsText, Number(tl.yearsText) === 1 ? t('panel.timeline_unit_one') : t('panel.timeline_unit_many'), [
        tx('panel.timeline_announced', {}, { date: html`<b>${tl.announced}</b>` }),
        tx('panel.timeline_online', {}, { date: html`<b>${tl.online}</b>` }),
      ], html`<div class="fnote">${t('panel.timeline_note')}</div>`));
    }

    const hasAlt = state.alt && Object.values(state.alt).some((d) => d.items.length);
    return html`<section class="numbers">
      <h3>${t('panel.by_the_numbers')}</h3>
      ${cards}
      ${missing.length ? html`<div class="missing">${t('panel.not_disclosed', { list: missing.join(', ') })}</div>` : ''}
      ${hasAlt ? html`<div class="missing">${t('panel.could_instead_note')}</div>` : ''}
    </section>`;
  }

  // "Did you know?": one short fact at a time, in this order: what the tracker records about this very
  // project (a non-disclosure agreement, its own power plant, generators), then what residents have
  // already won, then sourced facts about bills and water. People act on what is near and on what can
  // still be changed, so those come before the national figures.
  function dykFacts(rec) {
    const rows = (dataCache && dataCache.rows) || [];
    const count = (test) => rows.filter(test).length;
    const phase = (r) => String(r.phase || '').toLowerCase();
    const out = [];
    if (rec.nda) out.push(t('panel.dyk_nda'));
    if (String(rec.btmPower) === 'true') out.push(rec.btmPowerName && rec.btmPowerName.length ? t('panel.dyk_plant_named', { name: rec.btmPowerName[0] }) : t('panel.dyk_plant'));
    const gens = rec.generatorsText || (rec.numberOfGenerators ? DCF.range(rec.numberOfGenerators, rec.numberOfGeneratorsMax, DCF.count) : '');
    if (gens) out.push(t('panel.dyk_generators', { n: gens }));
    const wins = ((dataCache && dataCache.wins) || []).length;
    const cancelled = count((r) => phase(r) === 'cancelled');
    const suspended = count((r) => phase(r) === 'suspended');
    if (wins && cancelled && suspended) out.push(t('panel.dyk_stopped', { wins: DCF.count(wins), cancelled: DCF.count(cancelled), suspended: DCF.count(suspended) }));
    const inState = count((r) => r.state === rec.state);
    const open = count((r) => r.state === rec.state && (phase(r) === 'proposed' || phase(r) === 'preliminary'));
    if (inState > 1 && open > 1) out.push(t('panel.dyk_state', { n: DCF.count(inState), open: DCF.count(open), state: rec.state }));
    out.push(t('panel.dyk_bills'), t('panel.dyk_water'), t('panel.dyk_depreciation'), t('panel.dyk_power'));
    return out;
  }
  function didYouKnow(rec) {
    const facts = dykFacts(rec);
    const i = (state.dykOffset || 0) % facts.length;
    return html`<section class="dyk" data-i="${i}">
      <h3>${t('panel.dyk_heading')}</h3>
      <p>${facts[i]}</p>
      ${facts.length > 1 ? html`<button type="button" class="shuffle" data-act="dyk-next">${t('panel.dyk_another')}</button>` : ''}
    </section>`;
  }

  // Count the headline figures up from zero, keeping their formatting ("$3.6B – $16.3B", "2,200").
  function animateNumbers(scope, countUp = true) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scope.querySelectorAll('.meter span[data-w]').forEach((bar) => {
      if (!countUp) bar.style.transition = 'none';
      requestAnimationFrame(() => { bar.style.width = `${bar.dataset.w}%`; });
    });
    if (reduce || !countUp) return;
    // The locale's grouping and decimal marks ("12,345.6" in English, "12.345,6" in Spanish).
    const locale = DCF_I18N.locale();
    const sample = (12345.6).toLocaleString(locale);
    const group = sample[2];
    const dec = sample[sample.length - 2];
    scope.querySelectorAll('.big .num').forEach((el) => {
      const final = el.textContent;
      const parts = final.split(/(\d[\d.,]*(?:[.,]\d+)?)/);
      const start = performance.now();
      const ms = 900;
      const step = (now) => {
        const t = Math.min(1, (now - start) / ms);
        const k = 1 - (1 - t) ** 3;
        el.textContent = t >= 1 ? final : parts.map((p, i) => {
          if (i % 2 === 0) return p;
          const decimals = (p.split(dec)[1] || '').length;
          const v = parseFloat(p.split(group).join('').replace(dec, '.')) * k;
          return v.toLocaleString(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: p.includes(group) });
        }).join('');
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  const yesNo = (v, yes, no) => (String(v) === 'true' ? yes : String(v) === 'false' ? no : '');

  function facts(rec, hit) {
    const jobsC = DCF.metric(rec, 'jobsConstruction').min;
    const jobsL = DCF.metric(rec, 'jobsLongTerm').min;
    const jobsT = DCF.metric(rec, 'jobsTotal').min;
    const jobs = [jobsC && t('panel.jobs_construction', { n: DCF.count(jobsC) }), jobsL && t('panel.jobs_permanent', { n: DCF.count(jobsL) }), !jobsC && !jobsL && jobsT && t('panel.jobs_total', { n: DCF.count(jobsT) })].filter(Boolean).join(' · ');
    const power = (Array.isArray(rec.powerSource) ? rec.powerSource : []).map((p) => DCF.label(DCF.POWER, p)).join(', ');
    const btm = (Array.isArray(rec.btmPowerName) ? rec.btmPowerName : []).join(', ');
    const cooling = [DCF.label(DCF.COOLING_SOURCE, rec.coolingSource), DCF.COOLING_TYPE[rec.coolingType] || ''].filter(Boolean).join(', ');
    const online = [DCF.fmtDate(rec.dateOnline), rec.dateOnlineMax ? t('panel.date_range_to', { date: DCF.fmtDate(rec.dateOnlineMax) }) : ''].filter(Boolean).join(' ');
    const gens = DCF.metric(rec, 'numberOfGenerators', 'numberOfGeneratorsMax');
    const water = (Array.isArray(rec.waterUse) ? rec.waterUse : []).map((w) => [w.amount != null ? DCF.friendly(w.amount) : '', w.unit, w.type, w.basis ? `(${w.basis})` : ''].filter(Boolean).join(' ')).filter(Boolean).join('; ');
    const rows = [
      [t('panel.fact_status'), DCF.phaseLabel(rec.phase)],
      [t('panel.fact_record_type'), rec.type && rec.type !== 'Data Center' ? rec.type : ''],
      [t('panel.fact_size_class'), rec.sizeRank || ''],
      [t('panel.fact_purpose'), rec.purpose || ''],
      [t('panel.fact_focus'), (Array.isArray(rec.niche) ? rec.niche : []).map((n) => DCF.label(DCF.NICHES, n)).join(', ')],
      [t('panel.fact_announced'), DCF.fmtDate(rec.dateAnnounced)],
      [t('panel.fact_expected_online'), rec.onlineText && !/^\d{4}$/.test(rec.onlineText) ? rec.onlineText : online],
      [t('panel.fact_power_source'), power],
      [t('panel.fact_onsite_plant'), btm || yesNo(rec.btmPower, t('panel.planned_btm'), '')],
      [t('panel.fact_substation'), yesNo(rec.dedicatedSubstation, t('panel.planned'), t('panel.not_mentioned'))],
      [t('panel.fact_generators'), DCF.range(gens.min, gens.max, DCF.count) || rec.generatorsText || ''],
      [t('panel.fact_buildings_note'), rec.buildingsText || ''],
      [t('panel.fact_cost_note'), rec.costText || ''],
      [t('panel.fact_cooling'), cooling],
      [t('panel.fact_water_use'), water],
      [t('panel.fact_jobs'), jobs],
      [t('panel.fact_land_sold'), yesNo(rec.landSold, t('panel.yes'), t('panel.no'))],
      [t('panel.fact_zoned'), yesNo(rec.zoningAllowance, t('panel.yes'), t('panel.no'))],
      [t('panel.fact_nda'), rec.nda ? String(rec.nda) : ''],
      [t('panel.fact_address'), hit.site.address || rec.address],
      [t('panel.fact_sites'), Array.isArray(rec.sites) && rec.sites.length > 1 ? t('panel.sites_showing_closest', { n: rec.sites.length }) : ''],
      [t('panel.fact_accuracy'), DCF.CONFIDENCE[hit.site.locationConfidence || rec.locationConfidence] || ''],
      [t('panel.fact_added'), DCF.fmtDate(rec.dateAdded)],
      [t('panel.fact_updated'), DCF.fmtDate(rec.dateUpdated)],
    ].filter(([, v]) => v);
    return html`<section class="blk"><h3>${t('panel.key_details')}</h3><dl class="facts">${rows.map(([k, v]) => html`<dt>${k}</dt><dd>${v}</dd>`)}</dl></section>`;
  }

  // Who decides land use differs by state; the wording, directory link and election note live in states.json.
  // In the tip, "{here}" becomes " (here: Town)" when the project's municipality is known.
  function tipHtml(tip, town) {
    const [head, ...rest] = String(tip).split('{here}');
    return html`${head}${rest.length ? html`${town ? tx('panel.tip_here', {}, { town: html`<b>${town}</b>` }) : ''}${rest.join('')}` : ''}`;
  }
  const GENERIC_GOV = {
    tip: () => html`${t('panel.generic_tip')}`,
    get directory() { return ['https://www.naco.org/counties', t('panel.generic_directory')]; },
    election: '',
    countyLevel: true,
  };
  function govFor(stateName) {
    const s = DCF.stateInfo(stateName);
    if (!s) return GENERIC_GOV;
    // A state whose who-decides text is not written yet keeps the general wording and the national directory.
    return { tip: s.tip ? (town) => tipHtml(s.tip, town) : GENERIC_GOV.tip, directory: Array.isArray(s.directory) ? s.directory : GENERIC_GOV.directory, election: s.election || '', countyLevel: s.countyLevel !== false, planningDecides: !!s.planningDecides };
  }

  const norm = (s) => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  function lookupKey(table, key) {
    if (!table || !key) return null;
    const found = Object.keys(table).find((k) => norm(k) === norm(key));
    return found ? table[found] : null;
  }

  // L is the state's leaders module (see leadersFor): { state, counties, munis, asOf }.
  function leaderInfo(L, stateName, county) {
    if (stateName === 'District of Columbia') return L.counties['District of Columbia'] || null;
    return lookupKey(L.counties, county);
  }

  function muniInfo(L, county, town) {
    return lookupKey(L.munis, `${county}|${town}`);
  }

  const PARTY_NAMES = { D: 'panel.party_d', R: 'panel.party_r', I: 'panel.party_i' };

  const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(s || ''));

  // Other ways to reach a board when nobody on it publishes an email: the board's (or the office's)
  // phone, mailing address and official social accounts.
  function altFor(body, record) {
    const office = (record && record.contact) || {};
    const pick = (k) => String((body && body[k]) || office[k] || '').trim();
    const asList = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? [x] : []);
    const socialSrc = asList(body && body.social).length ? asList(body.social) : asList(office.social);
    const alt = { phone: pick('phone'), address: pick('address'), social: socialSrc.filter((s) => s && safeHref(s.url)) };
    return alt.phone || alt.address || alt.social.length ? alt : null;
  }
  const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, '')}`;

  // Where a letter to this person can go: their own address, else the body's, else the office's, else a web form,
  // else only the phone / mailing address / social channels (alt).
  function contactFor(p, body, record) {
    const alt = altFor(body, record);
    const withAlt = (c) => (alt ? { ...c, alt } : c);
    if (isEmail(p.email)) return withAlt({ email: p.email, via: '' });
    if (body && isEmail(body.email)) return withAlt({ email: body.email, via: body.name });
    const office = (record && record.contact) || {};
    if (isEmail(office.email)) return withAlt({ email: office.email, via: office.label || t('panel.via_the_office') });
    const form = safeHref((body && body.form) || office.form);
    if (form) return withAlt({ form, via: body && body.form ? body.name : office.label || t('panel.via_the_office') });
    if (alt) return { alt, via: body ? body.name : t('panel.via_this_office') };
    return null;
  }

  // Contact line for a board or office: email, phone, mailing address, official accounts.
  function contactLine(src) {
    if (!src) return '';
    const parts = [];
    if (isEmail(src.email)) parts.push(html`<a href="mailto:${src.email}">${src.email}</a>`);
    if (safeHref(src.form)) parts.push(html`<a href="${safeHref(src.form)}" target="_blank" rel="noopener">${t('panel.contact_form')}</a>`);
    if (src.phone) parts.push(html`<a href="${telHref(src.phone)}">${src.phone}</a>`);
    if (src.address) parts.push(html`<span>${src.address}</span>`);
    for (const s of (Array.isArray(src.social) ? src.social : src.social && typeof src.social === 'object' ? [src.social] : [])) if (s && safeHref(s.url)) parts.push(html`<a href="${safeHref(s.url)}" target="_blank" rel="noopener">${s.name || t('panel.official_account')} ${t('panel.board_count_link')}</a>`);
    return parts.length ? html`<div class="bcontact">${parts}</div>` : '';
  }

  // People may carry from/until dates (YYYY-MM-DD), so a roster changes on the day the seat does.
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const seated = (list) => { const now = todayIso(); return (Array.isArray(list) ? list : []).filter((p) => p && (!p.from || p.from <= now) && (!p.until || p.until > now)); };
  // Under a roster that is about to change: who takes a seat, and when.
  function incomingNote(list) {
    const now = todayIso();
    const next = (Array.isArray(list) ? list : []).filter((p) => p && p.from && p.from > now);
    if (!next.length) return '';
    return html`<div class="fine incoming">${next.map((p) => html`<div>${tx('panel.incoming', { date: DCF.fmtDate(p.from), title: p.title || '' }, { name: html`<b>${p.name}</b>` })}</div>`)}</div>`;
  }
  // A seat whose term on file has ended with nobody recorded after it: say so, rather than show nobody.
  // Results that were not certified when the roster was compiled leave such a gap on the handover day.
  // The holder may have been re-elected, so the notice says the term ended, not that the person left.
  function lapsedNote(list) {
    const now = todayIso();
    const all = Array.isArray(list) ? list : [];
    const held = new Set(seated(all).map((p) => norm(p.title)));
    // An incoming person may name whom they succeed, for when the two titles differ (a vice chair's seat
    // passes to a plain commissioner).
    const succeeded = new Set(all.filter((p) => p && p.succeeds && (!p.from || p.from <= now)).map((p) => norm(p.succeeds)));
    const gone = all.filter((p) => p && p.until && p.until <= now && !held.has(norm(p.title)) && !succeeded.has(norm(p.name)));
    const seen = new Set();
    const lines = gone.filter((p) => !seen.has(norm(p.title)) && seen.add(norm(p.title)));
    if (!lines.length) return '';
    return html`<div class="warn">${lines.map((p) => html`<div>${t('panel.lapsed', { title: p.title || '', date: DCF.fmtDate(p.until) })}${safeHref(p.url) ? html` <a href="${safeHref(p.url)}" target="_blank" rel="noopener">${t('panel.website_link')}</a>` : ''}</div>`)}</div>`;
  }

  // Every person drawn in the current result, so the composer can find them by index.
  let recipients = [];

  // How much a letter to this person can change the outcome, with the reason shown on the badge.
  // The body that casts the binding vote scores highest; recommenders, staff and state officials lower.
  function impact(p, ctx) {
    const title = String(p.title || '').toLowerCase();
    const heads = /\b(chair|president|presiding|mayor|first selectman|supervisor|executive|director of the board)\b/.test(title) && !/vice|deputy|pro tem/.test(title);
    const local = ctx.tier === 'municipal' || (ctx.tier === 'county' && ctx.decides);
    // Secretaries, clerks and liaisons listed on a board are staff, not voting members.
    const role = ctx.role !== 'staff' && /\b(secretary|clerk|liaison|staff|administrator|coordinator)\b/.test(title) && !heads ? 'staff' : ctx.role;
    ctx = { ...ctx, role };
    // why is a catalog key, resolved with t() where the badge is drawn so it follows the language.
    let score = 0; let why = '';
    if (ctx.tier === 'state') {
      if (/governor/.test(title) && !/lieutenant/.test(title)) { score = 68; why = 'panel.why_governor'; }
      else if (/utilit|public service|psc|puc|bpu|pura|regulatory authority|commerce commission|power agency|regulatory staff|public counsel/.test(title)) { score = 58; why = 'panel.why_utility'; }
      else if (/siting council|siting board|site evaluation/.test(title)) { score = 56; why = 'panel.why_siting'; }
      else if (/environment|natural resources|\b(dep|deq|dec|mde|dnr|dnrec|dem|des|epd)\b/.test(title)) { score = 52; why = 'panel.why_environment'; }
      else if (/\benergy\b/.test(title)) { score = 50; why = 'panel.why_energy'; }
      else if (/state planning/.test(title)) { score = 46; why = 'panel.why_state_planning'; }
      else if (/commerce|economic|development|eda/.test(title)) { score = 42; why = 'panel.why_commerce'; }
      else { score = 30; why = 'panel.why_state_leadership'; }
    } else if (ctx.role === 'staff') {
      score = local ? 48 : 28; why = /manager|administrator|executive director/.test(title) ? 'panel.why_staff_manager' : 'panel.why_staff';
    } else if (ctx.role === 'governing') {
      score = (local ? 100 : 60) - (heads ? 0 : 16); why = heads ? 'panel.why_governing_chair' : 'panel.why_governing';
    } else if (ctx.role === 'zoning') {
      score = (local ? 88 : 52) - (heads ? 0 : 18); why = heads ? 'panel.why_zoning_chair' : 'panel.why_zoning';
    } else if (ctx.role === 'planning' && ctx.planningDecides) {
      // Connecticut-style: the planning and zoning commission itself casts the binding vote.
      score = (local ? 100 : 60) - (heads ? 0 : 16); why = heads ? 'panel.why_planning_decides_chair' : 'panel.why_planning_decides';
    } else if (ctx.role === 'planning') {
      score = (local ? 62 : 36) - (heads ? 0 : 14); why = heads ? 'panel.why_planning_chair' : 'panel.why_planning';
    } else { score = 20; }
    if (isEmail(p.email)) score += 6; // a letter that lands in their own inbox
    return { score, why };
  }

  // One person: photo (filled in once photos load) or initials, name, title, party and a write button.
  function person(p, ctx, small = false) {
    const party = String(p.party || '').toUpperCase();
    const url = safeHref(p.url);
    const contact = contactFor(p, ctx.body, ctx.record);
    const imp = impact(p, ctx);
    let write = '';
    let idx = -1;
    let sent = false;
    if (contact) {
      const r = { person: p, tier: ctx.tier, role: ctx.role, place: ctx.place, contact, impact: imp };
      recipients.push(r);
      idx = recipients.length - 1;
      sent = isSent(r);
      const altOnly = !contact.email && !contact.form;
      write = html`<button type="button" class="write ${altOnly ? 'alt' : ''}" data-write="${idx}" aria-label="${altOnly ? t('panel.write_call_or_post') : t('panel.write_a_letter')}" title="${contact.email ? t('panel.write_title_email', { email: contact.email }) : contact.form ? t('panel.write_title_form') : t('panel.write_title_alt')}">${raw(altOnly ? ICON_PHONE : ICON_MAIL)}</button>`;
    }
    return html`<li class="${small ? 'sm' : ''} ${sent ? 'sent' : ''}" data-score="${imp.score}" data-why="${imp.why}" data-ridx="${idx}">
      <span class="av"${p.photo ? html` data-photo="${p.photo}"` : ''} aria-hidden="true">${initials(p.name)}</span>
      <span class="who"><div class="nm">${url ? html`<a href="${url}" target="_blank" rel="noopener">${p.name}</a>` : p.name}</div><div class="ti">${p.title}${p.role ? tx('panel.role_sep', {}, { role: html`<i>${p.role}</i>` }) : ''}${p.until && p.until > todayIso() ? html` <span class="until">${t('panel.until', { date: DCF.fmtDate(p.until) })}</span>` : ''}</div></span>
      ${sent ? html`<span class="sentmark" title="${t('panel.you_wrote')}">✓</span>` : ''}
      ${PARTY_NAMES[party] ? html`<span class="party ${party}" title="${t(PARTY_NAMES[party])}">${party}</span>` : ''}
      ${write}
    </li>`;
  }

  // After the result is drawn: star the handful of people whose decision matters most, and list them first.
  const STAR_COUNT = 5;
  function markImpact() {
    const who = body.querySelector('.who');
    if (!who) return;
    const ranked = [...who.querySelectorAll('.leaders li[data-score]')]
      .map((li) => ({ li, score: Number(li.dataset.score) || 0 }))
      .filter((x) => x.score >= 40)
      .sort((a, b) => b.score - a.score);
    // At most two people per board, so the chairs of other deciding bodies make the list too.
    const perBody = new Map();
    const items = [];
    for (const x of ranked) {
      const ul = x.li.parentElement;
      const n = perBody.get(ul) || 0;
      if (n >= 2) continue;
      perBody.set(ul, n + 1);
      items.push(x);
      if (items.length === STAR_COUNT) break;
    }
    if (!items.length) return;
    const list = document.createElement('ol');
    list.className = 'leaders start';
    for (const { li } of items) {
      li.classList.add('star');
      const badge = document.createElement('span');
      badge.className = 'why';
      badge.textContent = t(li.dataset.why);
      li.querySelector('.who').appendChild(badge);
      // Show the hidden board this person sits on, so the star is not buried.
      const det = li.closest('details.board');
      if (det) det.open = true;
      const clone = li.cloneNode(true);
      clone.classList.add('sm');
      list.appendChild(clone);
    }
    const box = document.createElement('div');
    box.className = 'starbox';
    setHTML(box, html`<div class="sh">${t('panel.start_here')}</div>`);
    box.appendChild(list);
    const anchor = who.querySelector('.writeall') || who.querySelector('h3');
    anchor.insertAdjacentElement('afterend', box);
    // The same people drive the sticky bar under the title, the first thing a reader can act on.
    state.topIdx = items.map(({ li }) => Number(li.dataset.ridx)).filter((i) => i >= 0);
    renderCta();
  }

  // Sticky call-to-action under the title: faces of the people who decide, one button, progress.
  function renderCta() {
    const bar = body.querySelector('.cta');
    if (!bar) return;
    const idx = (state.topIdx || []).filter((i) => recipients[i]);
    if (!idx.length) { bar.hidden = true; return; }
    const sent = idx.filter((i) => isSent(recipients[i])).length;
    // "Governor Wes Moore"; staff and untitled officials keep their bare name in every language.
    const names = idx.map((i) => { const p = recipients[i].person; return DCF_LETTER.titled(p) ? `${DCF_LETTER.honorific(p, DCF_I18N.lang)} ${p.name}` : p.name; }).join(', ');
    setHTML(bar, html`<div class="row"><span class="faces"></span><button type="button" class="btn primary" data-act="write-top">${idx.length === 1 ? t('panel.cta_write_one') : t('panel.cta_write_many', { n: idx.length })}</button></div>
      <div class="sub">${sent ? html`<span class="prog">${t('panel.cta_progress', { sent, n: idx.length })}</span>` : ''}${names}</div>`);
    const faces = bar.querySelector('.faces');
    for (const i of idx) {
      const av = body.querySelector(`.leaders li[data-ridx="${i}"] .av`);
      if (av) faces.appendChild(av.cloneNode(true));
    }
    bar.hidden = false;
  }

  // A board or commission, collapsed unless it is the one that decides.
  function board(b, open, ctx) {
    const members = seated(b.members);
    // A board whose every seat is between holders is still shown, with its contact line and the notices,
    // so the office can be reached and the reader knows why no names are listed.
    const dated = (Array.isArray(b.members) ? b.members : []).some((p) => p && (p.from || p.until));
    if (!members.length && !dated) return '';
    const bctx = { ...ctx, body: b, role: b.role };
    return html`<details class="board" ${open ? 'open' : ''}>
      <summary><b>${b.name}</b> <span class="cnt">${members.length}</span>${b.url ? html` <a href="${safeHref(b.url)}" target="_blank" rel="noopener" class="blink">${t('panel.board_count_link')}</a>` : ''}</summary>
      ${contactLine(b)}
      <ul class="leaders">${members.map((m) => person(m, bctx, true))}</ul>
      ${incomingNote(b.members)}${lapsedNote(b.members)}
    </details>`;
  }

  function staffList(list, ctx) {
    const staff = seated(list);
    return staff.length ? html`<ul class="leaders staff">${staff.map((m) => person(m, { ...ctx, role: 'staff' }, true))}</ul>` : '';
  }

  function confidenceWarn(info) {
    return info && info.confidence && info.confidence !== 'high'
      ? html`<div class="warn">${t('panel.confidence_warn')}</div>` : '';
  }

  // kind: a small eyebrow naming the level of government (Municipality / County / State).
  function tier(kind, heading, sub, body) {
    return html`<div class="tier"><div class="th"><div class="tk">${kind}</div><div class="tt">${heading}</div>${sub ? html`<div class="ts">${sub}</div>` : ''}</div>${body}</div>`;
  }

  function leadership(L, stateName, county, town) {
    const gov = govFor(stateName);
    const isDC = stateName === 'District of Columbia';
    const tiers = [];
    recipients = [];
    state.sites = { muni: '', county: '' };

    // 1. The municipality: in most of these states this is where zoning is decided.
    const muni = !isDC && town ? muniInfo(L, county, town) : null;
    if (muni) {
      const bodies = Array.isArray(muni.bodies) ? muni.bodies : [];
      state.sites.muni = safeHref(muni.website);
      const unincorporated = !bodies.length && /unincorp|hamlet|military/i.test(muni.type || '');
      const sub = html`${muni.type || ''}${muni.website ? html` · <a href="${safeHref(muni.website)}" target="_blank" rel="noopener">${t('panel.website_link')}</a>` : ''}`;
      const mctx = { tier: 'municipal', place: muni.municipality || town, record: muni, planningDecides: gov.planningDecides };
      tiers.push(tier(t('panel.tier_municipality'), muni.municipality || town, sub, html`
        ${contactLine(muni.contact)}
        ${unincorporated ? html`<div class="fine">${t('panel.unincorporated')}</div>` : ''}
        ${bodies.map((b) => board(b, b.role === 'governing' || b.role === 'zoning', mctx))}
        ${staffList(muni.staff, mctx)}
        ${muni.note ? html`<div class="fine">${muni.note}</div>` : ''}
        ${!unincorporated && !bodies.length ? html`<div class="fine">${t('panel.no_rosters')}</div>` : ''}
        ${confidenceWarn(muni)}`));
    } else if (!isDC && town) {
      tiers.push(tier(t('panel.tier_municipality'), town, t('panel.muni_not_bundled_sub'), html`<div class="fine">${t('panel.muni_not_bundled')}</div>`));
    }

    // 2. The county (or DC itself). Skipped where the state has no county government (Connecticut).
    // place feeds the letter's address line, so it stays English; placeShown is the heading.
    const info = gov.countyLevel ? leaderInfo(L, stateName, county) : null;
    const place = isDC ? DCF_I18N.tIn('en', 'finder.city_dc') : gov.countyLevel ? county : '';
    const placeShown = isDC ? t('finder.city_dc') : place;
    if (info) {
      const bodies = Array.isArray(info.bodies) ? info.bodies : [];
      state.sites.county = safeHref(info.website);
      const countyDecides = !muni || !(muni.bodies || []).length;
      const cctx = { tier: 'county', place, record: info, role: 'governing', decides: countyDecides };
      tiers.push(tier(isDC ? t('panel.tier_district') : t('panel.tier_county'), placeShown, html`${info.governmentType}${info.seat && !isDC ? t('panel.county_seat', { seat: info.seat }) : ''}${info.website ? html` · <a href="${safeHref(info.website)}" target="_blank" rel="noopener">${t('panel.website_link')}</a>` : ''}`, html`
        ${contactLine(info.contact)}
        <ul class="leaders">${seated(info.leaders).map((p) => person(p, cctx))}</ul>
        ${incomingNote(info.leaders)}${lapsedNote(info.leaders)}
        ${bodies.map((b) => board(b, countyDecides && b.role !== 'planning', cctx))}
        ${staffList(info.staff, cctx)}
        ${info.note ? html`<div class="fine">${info.note}</div>` : ''}
        ${gov.election ? html`<div class="fine">${gov.election}</div>` : ''}
        ${confidenceWarn(info)}
        ${info.leadershipPage ? html`<div class="links"><a href="${safeHref(info.leadershipPage)}" target="_blank" rel="noopener">${t('panel.leadership_page')}</a></div>` : ''}`));
    } else if (place) {
      tiers.push(tier(t('panel.tier_county'), placeShown, t('panel.county_not_bundled'), html`<div class="links"><a href="${gov.directory[0]}" target="_blank" rel="noopener">${gov.directory[1]} ${t('panel.board_count_link')}</a></div>`));
    }

    // 3. The state: governor, utility regulators, environmental and economic agencies.
    const st = L.state;
    if (st && Array.isArray(st.leaders) && st.leaders.length) {
      const sctx = { tier: 'state', place: stateName, record: st, role: 'governing' };
      tiers.push(tier(t('panel.tier_state'), stateName, t('panel.state_sub'), html`
        <details class="board" open><summary><b>${t('panel.state_leaders')}</b> <span class="cnt">${seated(st.leaders).length}</span></summary>
        ${contactLine(st.contact)}
        <ul class="leaders">${seated(st.leaders).map((p) => person(p, sctx, true))}</ul>
        ${incomingNote(st.leaders)}${lapsedNote(st.leaders)}</details>
        ${st.note ? html`<details class="rnote"><summary>${t('panel.research_notes')}</summary><div class="fine">${st.note}</div></details>` : ''}`));
    }

    const emailable = recipients.filter((r) => r.contact.email).length;
    const formOnly = recipients.filter((r) => !r.contact.email && r.contact.form).length;
    const altOnly = recipients.length - emailable - formOnly;
    const reach = [t('panel.reach_email', { n: emailable }), formOnly ? t('panel.reach_form', { n: formOnly }) : '', altOnly ? t('panel.reach_alt', { n: altOnly }) : ''].filter(Boolean).join('; ');
    return html`<section class="blk who"><h3>${t('panel.who_decides')}</h3>
      <div class="fine">${gov.tip(town)}</div>
      ${recipients.length ? html`<div class="writeall">
        <button type="button" class="btn primary" data-act="write-all">${t('panel.write_to_everyone', { n: recipients.length })}</button>
        <div class="fine">${t('panel.write_all_note', { reach })}</div>
      </div>` : ''}
      ${tiers}
      <div class="fine">${t('panel.compiled', { asOf: L.asOf })}</div>
    </section>`;
  }

  // Swap initials for official portraits once the photo modules have loaded. Portrait ids start with the
  // state's postal code ("pa-…"), and each state's portraits live in their own module.
  async function fillPhotos() {
    const slots = [...body.querySelectorAll('.av[data-photo]')];
    if (!slots.length) return;
    const prefixes = [...new Set(slots.map((el) => el.dataset.photo.split('-')[0]))].filter((p) => /^[a-z]{2}$/.test(p));
    const tables = await Promise.all(prefixes.map((p) => mod(`photos/${p}`).then((m) => m.PHOTOS || {})));
    const PHOTOS = Object.assign({}, ...tables);
    for (const el of slots) {
      if (!el.isConnected) continue; // a newer result replaced this one while the module loaded
      const src = PHOTOS[el.dataset.photo];
      if (!src || !/^data:image\//.test(src)) continue;
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.loading = 'lazy';
      el.replaceChildren(img);
      el.classList.add('has-photo');
    }
  }

  // ---------- local action: what residents and local governments have already done ----------

  // Where FracTracker takes reports of petitions, groups, victories and local rules it has missed.
  const SUBMIT_FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSd3Bfp1rp6MuyRmsUDoGhHbVv-TZiFJlUpm3LffOcU9TLYQcw/viewform';
  const hostName = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

  // The petition and the community groups the tracker records for this project. The links open pages
  // run by residents. The extension signs nothing and joins nothing.
  const ICON_HORN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 10v4a1 1 0 0 0 1 1h2l1.5 5h2.3L8.6 15H10l7 4V5l-7 4H4a1 1 0 0 0-1 1zm16-1.5v7a4 4 0 0 0 0-7z"/></svg>';
  const ICON_PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 17.2V21h3.8L17.9 9.9l-3.8-3.8zM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.7 3.8z"/></svg>';
  const ICON_STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m12 2 2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.2l-6.1 3.4 1.4-6.8L2.2 9.1l6.9-.8z"/></svg>';
  const ICON_SHIELD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5zm-1.2 14.2-3.5-3.5 1.4-1.4 2.1 2.1 4.5-4.5 1.4 1.4z"/></svg>';

  // The petition and the community groups the tracker records for this project. The links open pages
  // run by residents. The extension signs nothing and joins nothing. Where residents are already at
  // work the block says so first and puts the petition up front: this is the part worth joining.
  function community(rec) {
    const c = rec.community;
    if (!c) return '';
    const status = c.resistance ? t(`panel.resistance_${c.resistance}`) : c.pushback ? t('panel.resistance_reported') : '';
    const groups = Array.isArray(c.groups) ? c.groups : [];
    const live = !!(c.petition || groups.length || c.pushback || c.resistance === 'organized' || c.resistance === 'emerging');
    return html`<section class="blk action${live ? ' live' : ''}">
      <h3>${raw(ICON_HORN)}${t('panel.local_action')}</h3>
      ${live ? html`<div class="a-lead">${t('panel.action_lead')}</div>` : ''}
      ${status ? html`<div class="chips"><span class="chip act">${status}</span></div>` : ''}
      ${c.advocacy ? html`<p class="summary">${c.advocacy}</p>` : ''}
      ${c.petition || groups.length ? html`<div class="actions">
        ${c.petition ? html`<a class="btn primary petition" href="${safeHref(c.petition)}" target="_blank" rel="noopener">${raw(ICON_PEN)}<span>${t('panel.sign_petition')}</span></a>` : ''}
        ${groups.map((g) => html`<a class="btn group" href="${safeHref(g)}" target="_blank" rel="noopener">${raw(ICONS.jobs)}<span>${t('panel.community_group', { site: hostName(g) })}</span></a>`)}
      </div>` : ''}
      <div class="fine">${t('panel.local_action_note', { publisher: DCF_TRACKER.PUBLISHER })}</div>
    </section>`;
  }

  // A victory the tracker has recorded for this project: a banner with a medal, because it is one.
  function victory(rec) {
    const v = rec.victory;
    if (!v) return '';
    const links = Array.isArray(v.links) ? v.links : [];
    return html`<section class="victory">
      <div class="v-badge" aria-hidden="true">${raw(ICON_STAR)}</div>
      <div class="v-body">
        <div class="v-eyebrow">${t('panel.victory_heading')}</div>
        <div class="vh">${t('panel.victory_title')}</div>
        ${v.kind ? html`<div class="vk">${v.kind}</div>` : ''}
        ${v.narrative ? html`<p>${v.narrative}</p>` : ''}
        ${links.length ? html`<div class="links">${links.map((u) => html`<a href="${safeHref(u)}" target="_blank" rel="noopener">${hostName(u)} ↗</a>`)}</div>` : ''}
        <div class="fine">${t('panel.victory_note', { publisher: DCF_TRACKER.PUBLISHER })}</div>
      </div>
    </section>`;
  }

  // The three victories nearest the search, whatever stage their projects are in, under the count of all
  // the victories the tracker records.
  function winsNear() {
    const wins = (dataCache && dataCache.wins) || [];
    const o = state.origin;
    if (!wins.length || !o) return '';
    const list = wins.map((w) => ({ w, miles: DCF.distanceMiles(o.lat, o.lon, w.lat, w.lon) })).sort((a, b) => a.miles - b.miles).slice(0, 3);
    return html`<section class="blk wins">
      <h3>${raw(ICON_STAR)}${t('panel.wins_heading')}</h3>
      <div class="w-score"><span class="w-n">${DCF.count(wins.length)}</span><span class="w-l">${t('panel.wins_score', { publisher: DCF_TRACKER.PUBLISHER })}</span></div>
      <ol class="winlist">${list.map(({ w, miles }) => html`
      <li><div class="win"><span class="medal" aria-hidden="true">${raw(ICON_STAR)}</span>
        <span class="nn"><div class="w-name">${w.name}</div>
        <div class="sub"><span class="mi">${t('panel.miles_short', { miles: miles.toFixed(0) })}</span> · ${[w.city, w.state].filter(Boolean).join(', ')}</div>
        ${w.kind ? html`<div class="w-kind">${w.kind}</div>` : ''}
        ${w.narrative ? html`<div class="sub">${w.narrative}</div>` : ''}
        <div class="links">${w.recId ? html`<button type="button" class="more" data-act="pick-id" data-id="${w.recId}">${t('panel.wins_view')}</button>` : ''}${(w.links || []).slice(0, 2).map((u) => html`<a href="${safeHref(u)}" target="_blank" rel="noopener">${hostName(u)} ↗</a>`)}</div></span></div></li>`)}</ol>
      <div class="fine">${t('panel.wins_note')}</div></section>`;
  }

  // Moratoriums, bans and zoning restrictions whose area covers the site. They are read from the
  // tracker's restrictions layer once per project, after the result is drawn, and kept on the record so
  // the letter can cite them.
  const RULE_KINDS = ['moratorium', 'ban', 'zoning_restriction', 'curative_amendment'];
  const RULE_STATUSES = ['active', 'pending', 'defeated', 'cancelled', 'expired'];
  const RULE_LEVELS = ['municipality', 'county', 'tribal', 'state'];
  function ruleLine(r) {
    const kind = t(`panel.rule_kind_${RULE_KINDS.includes(r.category) ? r.category : 'other'}`);
    const status = RULE_STATUSES.includes(r.status) ? r.status : 'unknown';
    const dates = [r.from ? t('panel.rule_from', { date: DCF.fmtDate(r.from) }) : '', r.to ? t('panel.rule_to', { date: DCF.fmtDate(r.to) }) : ''].filter(Boolean).join(' ');
    // A moratorium or ban in effect is a local win too: it carries a shield.
    return html`<li class="rule rule-${status}">
      <div>${status === 'active' ? html`<span class="shield" aria-hidden="true">${raw(ICON_SHIELD)}</span>` : ''}<b>${r.name}</b> <span class="lvl">${t(`panel.rule_level_${RULE_LEVELS.includes(r.level) ? r.level : 'other'}`)}</span></div>
      <div><span class="chip rs-${status}">${t(`panel.rule_status_${status}`)}</span> ${kind}${dates ? html` · ${dates}` : ''}</div>
      ${r.notes ? html`<div class="sub">${r.notes}</div>` : ''}
      ${r.sources.length ? html`<div class="links">${r.sources.slice(0, 3).map((src) => html`<a href="${safeHref(src.id)}" target="_blank" rel="noopener">${src.text} ↗</a>`)}</div>` : ''}
    </li>`;
  }
  // rec.rules: undefined while loading, null when the request failed, else the list.
  function rulesBlock(rec) {
    const rules = rec.rules;
    const inner = rules === undefined
      ? html`<div class="fine">${t('panel.rules_loading')}</div>`
      : rules === null
        ? html`<div class="fine">${t('panel.rules_failed')}</div>`
        : rules.length
          ? html`<ul class="plain rules">${rules.map(ruleLine)}</ul>`
          : html`<div class="fine">${t('panel.rules_none', { publisher: DCF_TRACKER.PUBLISHER })}</div>`;
    return html`<section class="blk rules-blk">
      <h3>${t('panel.rules_heading')}</h3>
      ${inner}
      <div class="fine">${tx('panel.rules_note', { publisher: DCF_TRACKER.PUBLISHER }, { form: html`<a href="${SUBMIT_FORM}" target="_blank" rel="noopener">${t('panel.rules_tell')}</a>` })}</div>
    </section>`;
  }
  async function fillRules(hit) {
    const { rec, site } = hit;
    if (Array.isArray(rec.rules)) return;
    let rules = null;
    try { rules = await DCF_TRACKER.rulesAt(site.lat, site.lon); } catch { rules = null; }
    rec.rules = rules;
    const cur = state.ranked[state.idx];
    const el = body.querySelector('section.rules-blk');
    if (cur && cur.rec === rec && el) replaceWith(el, rulesBlock(rec));
  }

  function companies(rec) {
    const groups = rec.stakeholders && typeof rec.stakeholders === 'object' ? rec.stakeholders : {};
    const chips = [];
    for (const [code, names] of Object.entries(groups)) {
      for (const name of Array.isArray(names) ? names : []) chips.push(html`<span class="chip">${tx('panel.company_role_chip', { role: DCF.ROLES[code] ? t(DCF.ROLES[code]) : code }, { name: html`<b>${name}</b>` })}</span>`);
    }
    if (!chips.length && Array.isArray(rec.companies)) rec.companies.forEach((n) => chips.push(html`<span class="chip"><b>${n}</b></span>`));
    if (!chips.length) return '';
    return html`<section class="blk"><h3>${t('panel.companies_involved')}</h3><div class="co">${chips}</div></section>`;
  }

  function approvals(rec) {
    const list = Array.isArray(rec.approvals) ? rec.approvals : [];
    if (!list.length) return '';
    return html`<section class="blk"><h3>${t('panel.local_approvals')}</h3><ul class="plain">${list.map((a) => {
      const notes = a.notes && !/^migrated from/i.test(a.notes) ? `: ${a.notes}` : '';
      const status = DCF.label(DCF.APPROVAL_STATUS, a.status) || t('panel.status_unknown');
      return html`<li>${tx('panel.approval_line', { type: DCF.label(DCF.APPROVAL_TYPES, a.type), by: a.body ? t('panel.by_body', { body: a.body }) : '', date: a.date ? ` (${DCF.fmtDate(a.date)})` : '', notes }, { status: html`<b>${status}</b>` })}</li>`;
    })}</ul></section>`;
  }

  function notes(rec) {
    const list = (Array.isArray(rec.notes) ? rec.notes : []).map((n) => String(n).replace(/\\n/g, ' ').trim()).filter(Boolean);
    if (!list.length) return '';
    return html`<section class="blk"><h3>${t('panel.notes_from_tracker')}</h3><ul class="plain">${list.map((n) => html`<li>${n}</li>`)}</ul></section>`;
  }

  function sources(rec) {
    const list = (Array.isArray(rec.sources) ? rec.sources : []).filter((s) => safeHref(s.id))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''), undefined, { numeric: true }));
    if (!list.length) return '';
    const shown = state.showAllSources ? list : list.slice(0, 5);
    return html`<section class="blk"><h3>${t('panel.sources', { n: list.length })}</h3><ul class="plain src">${shown.map((s) => html`<li><a href="${safeHref(s.id)}" target="_blank" rel="noopener">${s.text || s.id}</a>${s.date ? html` <span class="d">· ${DCF.fmtDate(s.date)}</span>` : ''}</li>`)}</ul>
      ${list.length > shown.length ? html`<button class="more" type="button" data-act="all-sources">${t('panel.show_all_sources', { n: list.length })}</button>` : ''}</section>`;
  }

  function nearby() {
    const shown = state.nearMore ? NEARBY_MAX : NEARBY_COUNT;
    const list = state.ranked.slice(0, shown);
    if (list.length < 2) return '';
    const rest = Math.min(NEARBY_MAX, state.ranked.length) - list.length;
    return html`<section class="blk near-blk"><h3>${t('panel.closest_to', { origin: originLabel() })}</h3><ol class="near">${list.map((h, i) => html`
      <li><button type="button" data-pick="${i}" aria-current="${String(i === state.idx)}"><span class="mi">${t('panel.miles_short', { miles: h.miles.toFixed(1) })}</span>
        <span class="nn"><div>${h.rec.name}${h.rec.victory ? html` <span class="wonmark" title="${t('panel.victory_chip')}">★</span>` : ''}</div><div class="sub"><span class="dot" style="background: ${DCF.stageInfo(h.rec.phase).color}"></span>${t('panel.sug_phase_place', { phase: DCF.phaseLabel(h.rec.phase), place: DCF.placeLine(h.site.municipality || h.rec.municipality) })}</div></span></button></li>`)}</ol>
      ${rest > 0 ? html`<button class="more" type="button" data-act="near-more">${t('panel.show_more', { n: rest })}</button>` : ''}
      <div class="fine">${t('panel.not_the_project')}</div></section>`;
  }
  // "ZIP 18503" for a ZIP search, or the project's own site when a project was chosen by name without a ZIP.
  function originLabel() {
    const o = state.origin || {};
    return o.zip ? t('panel.origin_zip', { zip: o.zip }) : t('panel.origin_site', { place: o.place || t('panel.origin_project') });
  }

  // The stage the project is in, what it means for letter-writing, and the color key.
  function stageBlock(phase) {
    const s = DCF.stageInfo(phase);
    const key = String(phase || '').toLowerCase();
    return html`<section class="stage win-${s.window}" style="--stage: ${s.color}; --stage-bg: ${s.bg}; --stage-ink: ${s.ink}">
      <div class="st-head"><span class="dot"></span><b>${s.label}</b><span class="win">${t(`finder.window_${s.window}`)}</span></div>
      <div class="st-short">${s.short}</div>
      <div class="st-note">${s.note}</div>
      <details class="legend"><summary>${t('panel.what_colors_mean')}</summary>
        <ul>${DCF.STAGE_ORDER.map((k) => { const st = DCF.STAGES[k]; return html`<li class="${k === key ? 'cur' : ''}"><span class="dot" style="background: ${st.color}"></span><b>${st.label}</b><span class="lw lw-${st.window}">${t(`finder.window_${st.window}_short`)}</span></li>`; })}</ul>
        <div class="fine">${t('panel.colors_note')}</div>
      </details>
    </section>`;
  }

  // Why the nearest project may be far away: the tracker lists only what has surfaced publicly.
  function coverageNote(hit) {
    const origin = state.origin || {};
    const originState = origin.state ? (DCF.stateName(origin.state) || origin.state) : '';
    if (!originState || state.idx > 0 || hit.miles <= 40) return '';
    const inState = ((dataCache && dataCache.rows) || []).filter((r) => r.state === originState).length;
    const sameState = hit.rec.state === originState;
    const projects = inState === 1 ? t('panel.project_one') : t('panel.project_many');
    const why = inState === 0
      ? tx('panel.gap_none_recorded', { state: originState }, { lead: html`<b>${t('panel.gap_none_recorded_lead', { state: originState })}</b>` })
      : html`${t('panel.gap_far', { origin: originLabel(), state: originState, n: inState, projects })}`;
    return html`<section class="gap"><b>${t('panel.gap_lead', { inState: sameState ? '' : t('panel.in_state', { state: originState }) })}</b>${tx('panel.gap_nearest', { miles: hit.miles.toFixed(0), inState: sameState ? '' : t('panel.in_state', { state: hit.rec.state }) }, { why })}</section>`;
  }

  // The tracker's summaries mark paragraph breaks with a literal "\n".
  function paragraphs(text) {
    const parts = String(text || '').split(/\\n|\n/).map((p) => p.trim()).filter(Boolean);
    return parts.map((p) => html`<p class="summary">${p}</p>`);
  }

  let renderSeq = 0;
  async function renderResult() {
    const hit = state.ranked[state.idx];
    const { rec, site } = hit;
    const seq = ++renderSeq;
    const L = await leadersFor(rec.state);
    if (seq !== renderSeq) return; // a newer search or pick superseded this one while its officials loaded
    const muni = site.municipality || rec.municipality || {};
    const county = (muni.counties || [])[0] || '';
    const town = (muni.towns || [])[0] || '';
    const gmaps = `https://www.google.com/maps/search/?api=1&query=${site.lat},${site.lon}`;
    const stage = DCF.stageInfo(rec.phase);
    if (state.animatedFor !== rec.id) state.dykOffset = 0; // a new project starts from its first fact
    setHTML(body, html`
      ${coverageNote(hit)}
      <div class="hero" style="--stage: ${stage.color}; --stage-bg: ${stage.bg}; --stage-ink: ${stage.ink}">
        <div class="hmain">
          <div class="chips">${phaseChip(rec.phase)}${(rec.niche || []).map((n) => html`<span class="chip">${DCF.label(DCF.NICHES, n)}</span>`)}${rec.type && rec.type !== 'Data Center' ? html`<span class="chip">${rec.type}</span>` : ''}</div>
          <h2>${rec.name}</h2>
          <div class="where">${DCF.placeLine(muni)}</div>
        </div>
        ${!state.origin.zip && hit.miles < 0.05
          ? html`<div class="dist"><span>${t('panel.chosen_by_name', { place: DCF.placeLine(muni) || rec.state })}</span></div>`
          : html`<div class="dist"><strong class="dnum">${t('panel.miles_short', { miles: hit.miles.toFixed(1) })}</strong> <span>${t('panel.dir_of_origin', { dir: hit.dir, origin: originLabel(), place: state.origin.zip && state.origin.place ? t('panel.place_sep', { place: state.origin.place }) : '' })}</span></div>`}
      </div>
      <div class="cta" hidden></div>
      ${victory(rec)}
      ${kpis(rec)}
      <div class="bench">
        <div class="col col-site">
          ${picture(hit)}
          ${mediaBlock(rec)}
          ${stageBlock(rec.phase)}
          ${facts(rec, hit)}
          ${companies(rec)}
          ${approvals(rec)}
          ${notes(rec)}
          ${sources(rec)}
          <div class="actions maplinks">
            <a class="btn primary" data-map-link href="${DCF_TRACKER.mapLink(rec)}" target="_blank" rel="noopener">${t('panel.show_on_map')}</a>
            <a class="btn" href="${gmaps}" target="_blank" rel="noopener">${t('panel.open_google_maps')}</a>
          </div>
        </div>
        <div class="col col-impact">
          ${numbers(rec)}
          ${didYouKnow(rec)}
          ${community(rec)}
          ${rulesBlock(rec)}
          ${winsNear()}
        </div>
        <div class="col col-act">
          ${leadership(L, rec.state, county, town)}
          ${nearby()}
        </div>
      </div>
      <div class="foot">
        ${tx('panel.foot_data', { ago: minutesAgo(dataCache.ts) }, { tracker: html`<a href="${DCF_TRACKER.EXPERIENCE}" target="_blank" rel="noopener">${DCF_TRACKER.NAME}</a>`, publisher: html`<a href="${DCF_TRACKER.HOME}" target="_blank" rel="noopener">${DCF_TRACKER.PUBLISHER}</a>` })}<button type="button" data-act="refresh">${t('panel.refresh')}</button><br>
        ${t('panel.foot_zip')}<br>
        ${t('panel.foot_comparisons')}<br>
        ${t('panel.foot_credit')}${hasChrome && chrome.runtime && chrome.runtime.getURL ? html` · <a href="${chrome.runtime.getURL('about.html')}" target="_blank" rel="noopener">${t('panel.about_link')}</a>` : ''}
      </div>`);
    mountMap();
    // Count the figures up only when a new project appears, not when the same one re-renders.
    body.dataset.win = stage.window; // red accents appear only while a decision is still ahead
    animateNumbers(body, state.animatedFor !== rec.id);
    state.animatedFor = rec.id;
    body.scrollTop = 0;
    markImpact();
    fillPhotos();
    refreshMapLink();
    fillRules(hit);
  }

  function showRenderError(err) {
    setStatus('error', t('panel.render_error', { error: err && err.message ? err.message : '' }), html`<button class="retry" type="button">${t('panel.try_again')}</button>`);
  }

  function replaceWith(el, frag) {
    const tmp = document.createElement('div');
    setHTML(tmp, frag);
    const next = tmp.firstElementChild;
    el.replaceWith(next);
    return next;
  }

  // One delegated handler for everything clickable in the results, so re-renders never stack listeners.
  body.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !body.contains(btn)) return;
    const { pick, kind, act, write } = btn.dataset;
    if (pick != null) {
      state.idx = Number(pick);
      state.showAllSources = false;
      renderResult().catch(showRenderError);
    } else if (btn.classList.contains('shuffle') && kind) {
      const d = state.alt[kind];
      d.i = (d.i + 2) % d.items.length;
      const next = replaceWith(btn.closest('.alt'), altBlock(kind));
      next.classList.add('fresh');
      next.querySelector('.shuffle').focus();
    } else if (act === 'pick-id') {
      const rec = dataCache.rows.find((r) => r.id === btn.dataset.id);
      if (rec) pickProject(rec);
    } else if (act === 'all-sources') {
      state.showAllSources = true;
      const y = body.scrollTop;
      renderResult().then(() => { body.scrollTop = y; }, showRenderError);
    } else if (act === 'refresh') {
      if (state.origin.zip) search(state.origin.zip, true); else loadData(true).then(runRanking, showRenderError);
    } else if (act === 'dyk-next') {
      state.dykOffset = (state.dykOffset || 0) + 1;
      const next = replaceWith(btn.closest('section.dyk'), didYouKnow(state.ranked[state.idx].rec));
      const b = next.querySelector('.shuffle'); if (b) b.focus();
    } else if (act === 'near-more') {
      state.nearMore = true;
      const y = body.scrollTop;
      replaceWith(body.querySelector('section.near-blk'), nearby());
      body.scrollTop = y;
    } else if (write != null) {
      openComposer([Number(write)]);
    } else if (act === 'write-all') {
      openComposer(recipients.map((_, i) => i));
    } else if (act === 'write-top') {
      openComposer(state.topIdx || []);
    }
  });

  // ---------- letter composer ----------
  // Opens over the result. Sending stays with the user: it hands the letter to Gmail, Outlook, Yahoo,
  // the mail app, the clipboard or the official's contact form. Nothing is sent by the extension itself.

  const YOU_KEY = 'dcfYou'; // { name, street, town, email, phone }
  const LETTER_PREFS_KEY = 'dcfLetter'; // { tone, detail, mail, personal }; 0.2.x wrote length: 'full'|'short'
  const SENT_KEY = 'dcfSent'; // { [projectId]: { [recipientKey]: timestamp } }
  const HOME_KEY = 'dcfHome'; // { zip, place, county, state, label, lat, lon, ts }: where the writer lives, if set
  const composer = document.createElement('div');
  composer.className = 'composer';
  composer.hidden = true;
  drawer.appendChild(composer);
  const comp = { list: [], i: 0, mode: 'each', you: {}, tone: 'oppose', detail: 'full', mail: 'gmail', personal: '', done: false };
  let sentAll = {};

  // Where a letter can be handed off. Every option stays visible; the one used last is highlighted.
  const q = encodeURIComponent;
  // label and name are catalog keys, resolved with t() where they are drawn.
  const MAIL = {
    gmail: { label: 'panel.mail_gmail', name: 'panel.mail_name_gmail', blank: true, url: (to, l) => `https://mail.google.com/mail/?view=cm&fs=1&to=${q(to)}&su=${q(l.subject)}&body=${q(l.body)}` },
    outlook: { label: 'panel.mail_outlook', name: 'panel.mail_name_outlook', blank: true, url: (to, l) => `https://outlook.office.com/mail/deeplink/compose?to=${q(to)}&subject=${q(l.subject)}&body=${q(l.body)}` },
    yahoo: { label: 'panel.mail_yahoo', name: 'panel.mail_name_yahoo', blank: true, url: (to, l) => `https://compose.mail.yahoo.com/?to=${q(to)}&subject=${q(l.subject)}&body=${q(l.body)}` },
    // RFC 6068: several addresses are separated by plain commas; an encoded comma breaks Outlook's parser.
    app: { label: 'panel.mail_app', name: 'panel.mail_name_app', blank: false, url: (to, l) => `mailto:${to.split(',').map((a) => q(a.trim())).filter(Boolean).join(',')}?subject=${q(l.subject)}&body=${q(l.body)}` },
  };
  // Beyond these lengths the compose page or the mail program silently cuts the body short: webmail
  // around 6,000 characters of URL; a mailto link far less on Windows, where the shell caps it near 2,000.
  const URL_MAX = { gmail: 6000, outlook: 6000, yahoo: 6000, app: /Win/.test(navigator.platform) ? 1900 : 6000 };
  const tooLong = (k, to, l) => MAIL[k].url(to, l).length > URL_MAX[k];
  const pasteNote = () => t('panel.paste_note');

  const rkey = (r) => `${r.person.name}|${r.contact.email || r.contact.form || ''}`;
  const projectSent = () => { const hit = currentHit(); return (hit && sentAll[String(hit.rec.id)]) || {}; };
  const isSent = (r) => !!projectSent()[rkey(r)];
  async function markSent(rs) {
    const id = String(currentHit().rec.id);
    const m = sentAll[id] || (sentAll[id] = {});
    for (const r of rs) m[rkey(r)] = Date.now();
    await store.set(SENT_KEY, sentAll);
    // The same person appears in the roster and, when starred, as a clone in the "Start here" box: tick both.
    for (const r of rs) {
      for (const li of body.querySelectorAll(`.leaders li[data-ridx="${recipients.indexOf(r)}"]`)) {
        if (li.classList.contains('sent')) continue;
        li.classList.add('sent');
        const who = li.querySelector('.who');
        if (who) { const s = document.createElement('span'); s.className = 'sentmark'; s.title = t('panel.you_wrote'); s.textContent = '✓'; li.insertBefore(s, who.nextSibling); }
      }
    }
    renderCta();
  }
  async function unmarkSent(rs) {
    const id = String(currentHit().rec.id);
    const m = sentAll[id];
    if (m) { for (const r of rs) delete m[rkey(r)]; if (!Object.keys(m).length) delete sentAll[id]; }
    await store.set(SENT_KEY, sentAll);
    for (const r of rs) {
      for (const li of body.querySelectorAll(`.leaders li[data-ridx="${recipients.indexOf(r)}"]`)) {
        li.classList.remove('sent');
        const mark = li.querySelector('.sentmark');
        if (mark) mark.remove();
      }
    }
    renderCta();
  }

  function currentHit() { return state.ranked[state.idx]; }

  // Where the writer lives: the home ZIP when one is saved, else the searched ZIP.
  // A project chosen by name with no ZIP borrows its own site as the ranking origin (pickProject); that
  // says nothing about where the writer lives, so it is not a residence.
  const residence = () => state.home || (state.origin && state.origin.zip ? state.origin : null);
  let homeSeq = 0;
  async function setHome(zip) {
    const seq = ++homeSeq;
    if (!zip) { state.home = null; await store.remove(HOME_KEY); return null; }
    const info = await lookupZip(zip);
    if (seq !== homeSeq) return undefined; // a later edit superseded this lookup: leave state alone
    if (!info) return null;
    state.home = { ...info, ts: Date.now() };
    await store.set(HOME_KEY, state.home);
    return state.home;
  }
  // False when the writer lives more than an hour's drive from the site, so the letter does not say "nearby".
  function nearSite() {
    const o = residence();
    const hit = currentHit();
    if (!o || !hit || !Number.isFinite(o.lat) || !Number.isFinite(hit.site.lat)) return true;
    return DCF.distanceMiles(o.lat, o.lon, hit.site.lat, hit.site.lon) <= 60;
  }

  // "Town, ST ZIP" from where the writer lives, offered as the signature's town line.
  function originTown() {
    const o = residence();
    if (!o) return '';
    const st = DCF.stateCode(o.state) || o.state || '';
    return `${[o.place, st].filter(Boolean).join(', ')}${o.zip ? ` ${o.zip}` : ''}`.trim();
  }

  // "As your constituent" only when the writer's ZIP sits inside this official's jurisdiction.
  function constituentFor(r) {
    const o = residence();
    const hit = currentHit();
    if (!hit) return true;
    if (!o) return false; // no ZIP given: never claim to be a constituent
    // The writer's county arrives in the interface language ("Condado de Lackawanna"); the roster's is English.
    const strip = (s) => norm(s).replace(/^(city|town|village|borough|township) of /, '').replace(/^(condado|ciudad|parroquia) de /, '').replace(/ (county|parish|city|borough|township|town|village)$/, '');
    const same = (a, b) => !!a && !!b && strip(a) === strip(b);
    const sameState = (DCF.stateName(o.state) || o.state) === hit.rec.state;
    if (r.tier === 'state') return sameState;
    if (r.tier === 'county') return sameState && same(o.county, r.place);
    return sameState && same(o.place, r.place);
  }

  async function openComposer(indexes) {
    comp.list = indexes.filter((i) => recipients[i]);
    if (!comp.list.length) return;
    comp.i = Math.max(0, comp.list.findIndex((i) => !isSent(recipients[i])));
    comp.mode = 'each';
    comp.done = false;
    comp.you = (await store.get(YOU_KEY)) || {};
    if (comp.you.address && !comp.you.street && !comp.you.town) { comp.you.street = comp.you.address; delete comp.you.address; }
    // The town line follows the searched ZIP until the writer edits it themselves.
    if (!comp.you.town || comp.you.townAuto) { comp.you.town = originTown(); comp.you.townAuto = true; }
    const lp = (await store.get(LETTER_PREFS_KEY)) || {};
    comp.tone = DCF_LETTER.TONES[lp.tone] ? lp.tone : 'oppose';
    comp.detail = DCF_LETTER.DETAILS[lp.detail] ? lp.detail : lp.length === 'short' ? 'brief' : 'full';
    comp.mail = MAIL[lp.mail] ? lp.mail : 'gmail';
    comp.personal = String(lp.personal || '');
    renderComposer();
    composer.hidden = false;
    drawer.classList.add('composing');
    composer.scrollTop = 0;
    if (!comp.you.name) { const f = composer.querySelector('input[data-you="name"]'); if (f) f.focus(); }
  }
  function closeComposer() { composer.hidden = true; drawer.classList.remove('composing'); comp.list = []; comp.i = 0; comp.done = false; fillMe(); }

  // ---------- "Your details" beside the search ----------
  // The same record the composer keeps (name, street, email, phone, home ZIP), so a writer can fill it in
  // while looking for a project and find every letter already signed. Saved on this computer only.
  let meYou = {};
  async function fillMe() {
    const box = $('.me');
    if (!box) return;
    meYou = (await store.get(YOU_KEY)) || {};
    box.querySelectorAll('[data-me]').forEach((f) => { if (root.activeElement !== f) f.value = meYou[f.dataset.me] || ''; });
    const h = box.querySelector('[data-me-home]');
    if (root.activeElement !== h) h.value = state.home ? state.home.zip : '';
    box.querySelector('.me-name').textContent = meYou.name ? t('panel.me_name_sep', { name: meYou.name }) : '';
    box.querySelector('.me-homenote').textContent = state.home ? t('panel.me_home_set', { label: state.home.label }) : '';
  }
  async function onMeInput(f) {
    const box = $('.me');
    if (f.matches('[data-me-home]')) {
      f.value = f.value.replace(/\D/g, '').slice(0, 5);
      if (f.value.length !== 0 && f.value.length !== 5) return;
      // While the composer is open its own field does the work, so the letter on screen follows.
      const twin = composer.hidden ? null : composer.querySelector('[data-home]');
      if (twin) { twin.value = f.value; twin.dispatchEvent(new Event('input', { bubbles: true })); return; }
      const home = await setHome(f.value);
      if (home === undefined) return; // a later keystroke took over
      box.querySelector('.me-homenote').textContent = home ? t('panel.me_home_set', { label: home.label }) : f.value ? t('panel.me_home_unknown') : '';
      return;
    }
    const key = f.dataset.me;
    if (!key) return;
    const twin = composer.hidden ? null : composer.querySelector(`[data-you="${key}"]`);
    if (twin) { twin.value = f.value; twin.dispatchEvent(new Event('input', { bubbles: true })); } else { meYou[key] = f.value.trim(); await store.set(YOU_KEY, meYou); }
    if (key === 'name') box.querySelector('.me-name').textContent = f.value.trim() ? t('panel.me_name_sep', { name: f.value.trim() }) : '';
  }
  const saveLetterPrefs = () => store.set(LETTER_PREFS_KEY, { tone: comp.tone, detail: comp.detail, mail: comp.mail, personal: comp.personal });
  const letterOpts = (lang = 'en') => ({ tone: comp.tone, detail: comp.detail, personal: comp.personal, lang });
  // The letter that is sent is always English. When the interface is in another language, a second copy
  // in that language is shown read-only under the textarea (letter.translated); it is never sent.
  const en = (key, vars) => DCF_I18N.tIn('en', key, vars);
  const translatedLang = () => (DCF_I18N.lang === 'en' ? '' : DCF_I18N.lang);
  const forwardLines = (L, who, official, body) => `${L('panel.attention', { who })}\n${L('panel.please_forward', { official })}\n\n${body}`;

  function letterFor(r) {
    const hit = currentHit();
    const ctx = {
      person: r.person, tier: r.tier, role: r.role, title: r.person.title, place: r.place,
      address: (r.contact.alt && r.contact.alt.address) || '',
      constituent: constituentFor(r), originPlace: (residence() || {}).place || '', near: nearSite(),
    };
    const l = DCF_LETTER.build(hit.rec, hit, ctx, comp.you, letterOpts());
    const tl = translatedLang();
    const tr = tl ? DCF_LETTER.build(hit.rec, hit, ctx, comp.you, letterOpts(tl)) : null;
    // A letter routed through a shared mailbox (a clerk's or office inbox) says who it is for on the
    // subject line and on the first line of the body, so the clerk can forward it without reading it.
    if ((r.contact.email || r.contact.form) && r.contact.via) {
      const who = [r.person.name, r.person.title, r.place].filter(Boolean).join(', ');
      const official = DCF_LETTER.shortAddress(r.person);
      l.subject = en('panel.for_subject', { name: r.person.name, subject: l.subject });
      l.body = forwardLines(en, who, official, l.body);
      if (tr) tr.body = forwardLines(t, who, official, tr.body);
    }
    l.translated = tr ? tr.body : '';
    return l;
  }

  // One letter addressed to everyone with an email, for people who'd rather send once.
  function combinedLetter() {
    const hit = currentHit();
    const all = comp.list.map((i) => recipients[i]).filter((r) => r.contact.email);
    const o = residence() || {};
    const ctx = { person: { name: '', title: '' }, tier: 'county', role: 'governing', title: '', place: '', combined: true, constituent: all.length > 0 && all.every(constituentFor), originPlace: o.place || '', near: nearSite() };
    const letter = DCF_LETTER.build(hit.rec, hit, ctx, comp.you, letterOpts());
    const tl = translatedLang();
    const tr = tl ? DCF_LETTER.build(hit.rec, hit, ctx, comp.you, letterOpts(tl)) : null;
    // Officials reached through a shared mailbox are named up front, as in letterFor, so the clerk
    // knows who the one message is for and can forward it.
    const routed = all.filter((r) => r.contact.via);
    if (routed.length) {
      const names = routed.map((r) => [r.person.name, r.person.title, r.place].filter(Boolean).join(', ')).join('; ');
      const shorts = routed.map((r) => DCF_LETTER.shortAddress(r.person)).join(', ');
      letter.subject = en('panel.for_subject', { name: shorts, subject: letter.subject });
      letter.body = forwardLines(en, names, shorts, letter.body);
      if (tr) tr.body = forwardLines(t, names, shorts, tr.body);
    }
    return { ...letter, translated: tr ? tr.body : '', to: [...new Set(all.map((r) => r.contact.email))], recipients: all };
  }

  // When to check back, for the reminder offered after a letter. A dated pending approval on the
  // tracker's record wins; otherwise the project's stage sets the interval, since most records carry no
  // dated approval. Unknown stages fall to 30 days. The reminder links the municipal or county website.
  const REMIND_DAYS = { proposed: 14, preliminary: 30, approved: 45, expansion: 21, operational: 90, suspended: 60, cancelled: 0 };
  const ymd = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  function calendarLink(title, dayStart, details) {
    const dayEnd = new Date(dayStart); dayEnd.setDate(dayEnd.getDate() + 1);
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${q(title)}&dates=${ymd(dayStart)}/${ymd(dayEnd)}&details=${q(details)}`;
  }
  function reminder(rec) {
    const site = state.sites.muni || state.sites.county || '';
    const siteLine = site ? t('panel.agenda_and_minutes', { site }) : '';
    const pending = DCF_LETTER.nextPending(rec); // the same decision the letter's ask names
    if (pending) {
      const [y, m, d] = pending.iso.split('-').map(Number);
      const text = `${DCF.label(DCF.APPROVAL_TYPES, pending.type)}${pending.body ? t('panel.by_body', { body: pending.body }) : ''}`;
      return { kind: 'decision', date: DCF.fmtDate(pending.date), text, site, calendar: calendarLink(t('panel.calendar_decision_title', { project: rec.name }), new Date(y, m - 1, d), t('panel.calendar_decision_details', { text, siteLine, url: DCF_TRACKER.EXPERIENCE })) };
    }
    const key = String(rec.phase || '').toLowerCase();
    const days = key in REMIND_DAYS ? REMIND_DAYS[key] : 30;
    if (!days) return null;
    const s = DCF.stageInfo(rec.phase);
    const when = new Date(); when.setDate(when.getDate() + days);
    const date = DCF.fmtDate(`${when.getFullYear()}-${when.getMonth() + 1}-${when.getDate()}`);
    return { kind: 'stage', date, days, text: t('panel.stage_label_short', { label: s.label, short: s.short }), site, calendar: calendarLink(t('panel.calendar_check_title', { project: rec.name }), when, t('panel.calendar_check_details', { label: s.label, note: s.note, siteLine, url: DCF_TRACKER.EXPERIENCE })) };
  }

  // A link whose letter is too long for its method is marked copy-first: the click copies the letter,
  // then opens the compose page with a one-line note, and the writer pastes over it.
  function sendLinks(to, l, canSend) {
    return Object.keys(MAIL).map((k) => {
      const long = tooLong(k, to, l);
      return html`<a class="btn ${k === comp.mail ? 'primary' : ''} ${canSend ? '' : 'off'}" href="${MAIL[k].url(to, long ? { ...l, body: pasteNote() } : l)}" data-mail="${k}"${long ? raw(' data-copy-first="1"') : ''}${MAIL[k].blank ? raw(' target="_blank" rel="noopener"') : ''}>${t(MAIL[k].label)}${long ? t('panel.copy_then_paste') : ''}</a>`;
    });
  }

  // Each slider reads one order list and one label table from letter.js. The range is the keyboard
  // control: the label names it and aria-valuetext reads the stop's name and meaning. The stop names
  // under the track are mouse targets only, hidden from assistive technology so nothing is read twice.
  const SLIDERS = {
    tone: { label: 'panel.slider_tone', order: 'TONE_ORDER', table: 'TONES' },
    detail: { label: 'panel.slider_detail', order: 'DETAIL_ORDER', table: 'DETAILS' },
  };
  function sliderStop(key, i) {
    const order = DCF_LETTER[SLIDERS[key].order];
    const k = order[Math.max(0, Math.min(order.length - 1, Number(i) || 0))];
    // The tone's captions follow the project's stage (letter.js: toneCaption).
    const hit = key === 'tone' ? currentHit() : null;
    const cap = hit ? DCF_LETTER.toneCaption(k, hit.rec.phase) : DCF_LETTER[SLIDERS[key].table][k];
    return { key: k, index: order.indexOf(k), label: cap.label, short: cap.short };
  }
  function slider(key) {
    const order = DCF_LETTER[SLIDERS[key].order];
    const cur = sliderStop(key, order.indexOf(comp[key]));
    const id = `dcf-${key}`;
    return html`<div class="slide">
      <label class="sl" for="${id}">${t(SLIDERS[key].label)}</label>
      <input type="range" id="${id}" data-slider="${key}" min="0" max="${order.length - 1}" step="1" value="${cur.index}" aria-valuetext="${t('panel.slider_valuetext', { label: cur.label, short: cur.short })}">
      <div class="stops" aria-hidden="true">${order.map((k, j) => html`<button type="button" class="stop${j === cur.index ? ' on' : ''}" data-stop="${key}" data-value="${j}" tabindex="-1">${sliderStop(key, j).label}</button>`)}</div>
      <div class="sv" id="${id}-v">${cur.short}</div>
    </div>`;
  }
  // While a slider moves, only its caption and stop names follow the thumb; the letter is rebuilt on
  // 'change' (mouse release, or each keypress), so the control is never replaced under a drag.
  function previewSlider(s) {
    const stop = sliderStop(s.dataset.slider, s.value);
    s.setAttribute('aria-valuetext', t('panel.slider_valuetext', { label: stop.label, short: stop.short }));
    const cap = composer.querySelector(`#dcf-${s.dataset.slider}-v`);
    if (cap) cap.textContent = stop.short;
    composer.querySelectorAll(`.stop[data-stop="${s.dataset.slider}"]`).forEach((b) => b.classList.toggle('on', Number(b.dataset.value) === stop.index));
  }
  function applySlider(key, i) {
    const stop = sliderStop(key, i);
    if (comp[key] === stop.key) return;
    comp[key] = stop.key;
    personalPrev = '';
    saveLetterPrefs();
    const cbody = composer.querySelector('.cbody');
    const top = cbody ? cbody.scrollTop : 0;
    renderComposer();
    const nb = composer.querySelector('.cbody'); if (nb) nb.scrollTop = top;
    const f = composer.querySelector(`input[data-slider="${key}"]`); if (f) f.focus({ preventScroll: true });
  }

  // The home-ZIP caption under the composer's details form.
  const homeNote = () => (state.home ? t('panel.home_set_note', { label: state.home.label }) : t('panel.home_unset_note'));
  // panel.translated_copy (English for the catalog): What this letter says, in your language. The English above is what is sent.
  function translatedBlock(text) {
    return text ? html`<div class="translated"><div class="lbl">${t('panel.translated_copy')}</div><p class="tx" style="white-space: pre-wrap">${text}</p></div>` : '';
  }

  function renderComposer() {
    const you = comp.you;
    const total = comp.list.length;
    const canSend = !!you.name;
    const hit = currentHit();
    const youForm = html`<details class="you" ${canSend ? '' : 'open'}><summary>${t('panel.your_details')}${canSend ? html` · <span class="yn">${you.name}</span>` : ''}</summary>
      <div class="yf">
        <input data-you="name" placeholder="${t('panel.ph_full_name')}" value="${you.name || ''}" autocomplete="name">
        <input data-you="town" placeholder="${t('panel.ph_town')}" value="${you.town || ''}">
        <input data-home maxlength="5" inputmode="numeric" placeholder="${t('panel.ph_home_zip')}" value="${state.home ? state.home.zip : ''}">
        <div class="lbl">${homeNote()}</div>
        <input data-you="street" placeholder="${t('panel.ph_street')}" value="${you.street || ''}" autocomplete="street-address">
        <input data-you="email" placeholder="${t('panel.ph_email')}" value="${you.email || ''}" autocomplete="email">
        <input data-you="phone" placeholder="${t('panel.ph_phone')}" value="${you.phone || ''}" autocomplete="tel">
        <div class="lbl">${t('panel.details_note')}</div>
      </div></details>`;
    const toggles = html`<div class="sliders">${slider('tone')}${slider('detail')}</div>
    <input class="personal" data-personal maxlength="240" placeholder="${t('panel.ph_personal')}" value="${comp.personal}">`;
    const need = canSend ? '' : html`<div class="need">${t('panel.need_name')}</div>`;
    const longNote = html`<div class="need long">${t('panel.long_note')}</div>`;
    const failNote = html`<div class="fine">${t('panel.fail_note')}</div>`;
    const sentCount = comp.list.filter((i) => isSent(recipients[i])).length;
    let doneBox = '';
    if (comp.done || sentCount === total) {
      const rem = reminder(hit.rec);
      const siteLink = rem && rem.site ? html` <a href="${rem.site}" target="_blank" rel="noopener">${state.sites.muni ? t('panel.site_link_municipal') : t('panel.site_link_county')}</a>` : '';
      const addReminder = rem ? html`<a href="${rem.calendar}" target="_blank" rel="noopener">${t('panel.add_reminder')}</a>` : '';
      doneBox = html`<div class="done"><b>${t('panel.done_lead', { sent: sentCount, total })}</b> ${t('panel.thank_you')} ${rem
        ? rem.kind === 'decision'
          ? html`<div class="fine">${tx('panel.next_decision', { text: rem.text }, { date: html`<b>${rem.date}</b>` })} ${addReminder}${siteLink}</div>`
          : html`<div class="fine">${t('panel.check_again', { text: rem.text, days: rem.days, date: rem.date })} ${addReminder}${siteLink}</div>`
        : html`<div class="fine">${t('panel.nothing_pending')}</div>`}</div>`;
    }

    let main;
    if (comp.mode === 'all') {
      const l = combinedLetter();
      const to = l.to.join(',');
      const long = tooLong(comp.mail, to, l);
      const allSent = l.recipients.length > 0 && l.recipients.every(isSent);
      main = html`
        <div class="to"><b>${t('panel.to')}</b> ${l.to.length === l.recipients.length ? t('panel.to_all', { n: l.to.length }) : t('panel.to_addresses', { addresses: l.to.length, n: l.recipients.length })}<div class="fine">${l.to.join(', ')}</div></div>
        <textarea class="letter" spellcheck="false">${l.body}</textarea>
        ${translatedBlock(l.translated)}
        ${need}${long ? longNote : ''}
        <div class="send">${sendLinks(to, l, canSend)}</div>
        <div class="send2">
          <button type="button" class="btn" data-copy>${t('panel.copy_letter')}</button>
          <button type="button" class="btn" data-copy-text="${l.to.join(', ')}">${t('panel.copy_addresses')}</button>
          <button type="button" class="btn" data-copy-text="${l.subject}">${t('panel.copy_subject')}</button>
          <button type="button" class="btn" data-mark-all>${allSent ? t('panel.unmark_all') : t('panel.mark_all_sent')}</button>
        </div>
        ${failNote}`;
    } else {
      const r = recipients[comp.list[comp.i]];
      const l = letterFor(r);
      const c = r.contact;
      const altOnly = !c.email && !c.form;
      const sent = isSent(r);
      const how = c.email ? html`${c.email}${c.via ? t('panel.via', { via: c.via }) : ''}`
        : c.form ? html`${t('panel.form_only')}`
        : html`${t('panel.alt_only', { via: c.via || t('panel.this_board') })}`;
      const altBlock = c.alt ? html`<div class="altc">${altOnly ? '' : html`<span class="lbl">${t('panel.also')}</span>`}${c.alt.phone ? html`<a href="${telHref(c.alt.phone)}">${c.alt.phone}</a>` : ''}${c.alt.address ? html`<span>${c.alt.address}</span>` : ''}${c.alt.social.map((s) => html`<a href="${safeHref(s.url)}" target="_blank" rel="noopener">${s.name || t('panel.official_account')} ${t('panel.board_count_link')}</a>`)}</div>` : '';
      const long = c.email && tooLong(comp.mail, c.email, l);
      let sendRow;
      if (c.email) {
        // Through a shared mailbox, the office phone sits beside the send buttons for a follow-up call.
        const boardPhone = c.via && c.alt && c.alt.phone ? html`<a class="btn" href="${telHref(c.alt.phone)}">${t('panel.call_the_office', { phone: c.alt.phone })}</a>` : '';
        sendRow = html`${long ? longNote : ''}<div class="send">${sendLinks(c.email, l, canSend)}${boardPhone}</div>
          <div class="send2">
            <button type="button" class="btn" data-copy>${t('panel.copy_letter')}</button>
            <button type="button" class="btn" data-copy-text="${c.email}">${t('panel.copy_address')}</button>
            <button type="button" class="btn" data-copy-text="${l.subject}">${t('panel.copy_subject')}</button>
            <button type="button" class="btn" data-mark>${sent ? t('panel.sent_undo') : t('panel.mark_as_sent')}</button>
          </div>
          ${failNote}`;
      } else if (c.form) {
        sendRow = html`<div class="send">
            <button type="button" class="btn primary" data-form="${safeHref(c.form)}">${t('panel.open_contact_form')}</button>
            <button type="button" class="btn ${canSend ? '' : 'off'}" data-copy>${t('panel.copy_letter')}</button>
          </div>
          <div class="send2">
            <button type="button" class="btn" data-copy-text="${l.subject}">${t('panel.copy_subject')}</button>
            ${you.email ? html`<button type="button" class="btn" data-copy-text="${you.email}">${t('panel.copy_your_email')}</button>` : ''}
            <button type="button" class="btn" data-mark>${sent ? t('panel.sent_undo') : t('panel.mark_as_sent')}</button>
          </div>
          <div class="fine">${t('panel.form_note')}</div>`;
      } else {
        // The call is made in English; a copy in the interface language sits under each script.
        const callCtx = { person: r.person, originPlace: (residence() || {}).place || '' };
        const s = DCF_LETTER.callScript(hit.rec, hit, callCtx, you, { tone: comp.tone, lang: 'en' });
        const tl = translatedLang();
        const st = tl ? DCF_LETTER.callScript(hit.rec, hit, callCtx, you, { tone: comp.tone, lang: tl }) : null;
        sendRow = html`<div class="script">
            <h4>${t('panel.call_heading')}</h4><p>${s.call}</p>${st ? translatedBlock(st.call) : ''}
            <h4>${t('panel.voicemail_heading')}</h4><p>${s.voicemail}</p>${st ? translatedBlock(st.voicemail) : ''}
            <div class="send2"><button type="button" class="btn" data-copy-text="${s.call}">${t('panel.copy_call_script')}</button>${c.alt && c.alt.phone ? html`<a class="btn primary" href="${telHref(c.alt.phone)}">${t('panel.call_phone', { phone: c.alt.phone })}</a>` : ''}</div>
          </div>
          <div class="send">
            <button type="button" class="btn ${canSend ? 'primary' : 'off'}" data-print>${t('panel.print_letter')}</button>
            <button type="button" class="btn" data-copy>${t('panel.copy_letter')}</button>
          </div>
          <div class="send2">
            ${c.alt && c.alt.address ? html`<button type="button" class="btn" data-copy-text="${c.alt.address}">${t('panel.copy_mailing_address')}</button>` : ''}
            <button type="button" class="btn" data-mark>${sent ? t('panel.done_undo') : t('panel.mark_as_done')}</button>
          </div>`;
      }
      main = html`
        <div class="to"><b>${t('panel.to')}</b> ${t('panel.to_person', { name: r.person.name, title: r.person.title, place: r.place ? `, ${r.place}` : '' })}${sent ? html` <span class="sentmark">${t('panel.sent_mark')}</span>` : ''}
          <div class="fine">${how}</div>${altBlock}</div>
        <textarea class="letter" spellcheck="false">${l.body}</textarea>
        ${translatedBlock(l.translated)}
        ${need}
        ${sendRow}
        ${total > 1 ? html`<div class="steps"><button type="button" class="btn" data-step="-1" ${comp.i === 0 ? 'disabled' : ''}>${t('panel.previous')}</button><span>${t('panel.step_of', { i: comp.i + 1, total })}${sentCount ? html`<span class="prog">${t('panel.step_sent', { n: sentCount })}</span>` : ''}</span><button type="button" class="btn" data-step="1" ${comp.i === total - 1 ? 'disabled' : ''}>${sent ? t('panel.next') : t('panel.skip')}</button></div>` : ''}`;
    }

    const emailable = comp.list.filter((i) => recipients[i].contact.email).length;
    setHTML(composer, html`
      <div class="ctop"><div><div class="t">${total === 1 ? t('panel.write_to_this_official') : t('panel.write_to_n_officials', { n: total })}</div><div class="s">${t('panel.about_project', { project: hit.rec.name })}</div></div><button type="button" class="x" data-close aria-label="${t('panel.close')}">×</button></div>
      <div class="cbody">
        ${doneBox}
        ${youForm}
        ${toggles}
        ${total > 1 && emailable > 1 ? html`<div class="modes"><button type="button" data-mode="each" aria-pressed="${String(comp.mode === 'each')}">${t('panel.mode_each', { n: total })}</button><button type="button" data-mode="all" aria-pressed="${String(comp.mode === 'all')}">${t('panel.mode_all', { n: emailable })}</button></div>` : ''}
        ${main}
        <div class="fine">${t('panel.composer_footer')}</div>
      </div>`);
  }

  // Current letter text + subject, for the send links and the copy buttons.
  function currentLetter() {
    const ta = composer.querySelector('textarea.letter');
    const fresh = comp.mode === 'all' ? combinedLetter() : letterFor(recipients[comp.list[comp.i]]);
    return { subject: fresh.subject, body: ta ? ta.value : fresh.body, translated: fresh.translated, to: comp.mode === 'all' ? fresh.to.join(',') : recipients[comp.list[comp.i]].contact.email || '' };
  }
  function refreshLinks() {
    const l = currentLetter();
    composer.querySelectorAll('.send a[data-mail]').forEach((a) => {
      const k = a.dataset.mail;
      const long = tooLong(k, l.to, l);
      a.href = MAIL[k].url(l.to, long ? { ...l, body: pasteNote() } : l);
      a.toggleAttribute('data-copy-first', long);
      a.textContent = t(MAIL[k].label) + (long ? t('panel.copy_then_paste') : '');
      a.classList.toggle('off', !comp.you.name);
    });
    // The translated copy follows the regenerated English letter; it is never edited by hand.
    const tr = composer.querySelector('.translated .tx');
    if (tr && l.translated) tr.textContent = l.translated;
    composer.querySelectorAll('.send [data-copy], .send [data-print]').forEach((b) => {
      b.classList.toggle('off', !comp.you.name);
      if (b.dataset.print != null) b.classList.toggle('primary', !!comp.you.name);
    });
    const need = composer.querySelector('.need:not(.long)');
    if (need && comp.you.name) need.remove();
  }

  // The textarea always holds the English letter, so these match its English sign-off and salutation.
  const SINCERELY = () => `\n${DCF_I18N.tIn('en', 'letter.sincerely')}\n`;
  const SALUTATION_RE = /^(Dear |To the officials)/m;
  // Keep the edited letter's text but take the signature block from a freshly built one.
  function refreshSignature(ta, fresh) {
    const sig = fresh.split(SINCERELY())[1];
    if (sig != null) ta.value = `${ta.value.split(SINCERELY())[0]}${SINCERELY()}${sig}`;
  }

  // The personal line is swapped in place, so edits elsewhere in the letter survive.
  function applyPersonal(ta, prev, next) {
    let v = ta.value;
    if (prev && v.includes(`\n\n${prev}\n`)) { v = v.replace(`\n\n${prev}\n`, next ? `\n\n${next}\n` : '\n'); }
    else if (next) {
      const sal = v.search(SALUTATION_RE);
      const start = v.indexOf('\n\n', sal) + 2; // the opening paragraph
      const end = v.indexOf('\n\n', start);
      v = end > 0 ? `${v.slice(0, end)}\n\n${next}${v.slice(end)}` : `${v}\n\n${next}`;
    }
    ta.value = v;
  }

  // Keep the letter in sync with the signature and personal-line fields without re-rendering the textarea.
  let personalPrev = '';
  let linksTimer = 0;
  composer.addEventListener('input', (e) => {
    const ta = composer.querySelector('textarea.letter');
    const s = e.target.closest('input[data-slider]');
    if (s) { previewSlider(s); return; }
    const h = e.target.closest('[data-home]');
    if (h) {
      const z = h.value.replace(/\D/g, '').slice(0, 5);
      h.value = z;
      if (z.length && z.length < 5) return;
      // The letter as generated before the change, to tell an untouched letter from an edited one.
      const was = ta ? (comp.mode === 'all' ? combinedLetter() : letterFor(recipients[comp.list[comp.i]])).body : '';
      setHome(z).then((home) => {
        if (home === undefined || h.value !== z) return; // superseded, or typed on while the lookup ran
        if (z && !home) { toast(t('panel.home_zip_not_found', { zip: z }), true); return; }
        if (comp.you.townAuto) comp.you.town = originTown();
        // Update in place: a rebuild would drop letter edits and close the details panel being typed in.
        const town = composer.querySelector('input[data-you="town"]');
        if (town && comp.you.townAuto) town.value = comp.you.town;
        const cap = h.nextElementSibling;
        if (cap && cap.classList.contains('lbl')) cap.textContent = homeNote();
        if (ta) {
          const fresh = comp.mode === 'all' ? combinedLetter() : letterFor(recipients[comp.list[comp.i]]);
          if (ta.value === was) { ta.value = fresh.body; personalPrev = ''; }
          else refreshSignature(ta, fresh.body);
        }
        refreshLinks();
      });
      return;
    }
    const f = e.target.closest('[data-you]');
    if (f) {
      comp.you[f.dataset.you] = f.value.trim();
      if (f.dataset.you === 'town') comp.you.townAuto = false;
      store.set(YOU_KEY, comp.you);
      if (ta) {
        const fresh = comp.mode === 'all' ? combinedLetter() : letterFor(recipients[comp.list[comp.i]]);
        refreshSignature(ta, fresh.body);
      }
      refreshLinks();
      return;
    }
    const p = e.target.closest('[data-personal]');
    if (p) {
      const next = p.value.trim();
      if (ta) applyPersonal(ta, personalPrev || comp.personal, next);
      personalPrev = next;
      comp.personal = next;
      saveLetterPrefs();
      refreshLinks();
      return;
    }
    // Typing in the letter rebuilds four send links from the whole text; once per pause is enough.
    if (e.target === ta) { clearTimeout(linksTimer); linksTimer = setTimeout(refreshLinks, 150); }
  });
  composer.addEventListener('change', (e) => {
    const s = e.target.closest('input[data-slider]');
    if (s) applySlider(s.dataset.slider, s.value);
  });

  function printLetter(text, address) {
    const w = window.open('', '_blank', 'popup,width=720,height=900');
    if (!w) { toast(t('panel.popups_blocked'), true); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(t('panel.print_title'))}</title><style>body{font:14px/1.5 Georgia,"Times New Roman",serif;margin:1in;white-space:pre-wrap}</style></head><body>${esc(address ? `${address}\n\n` : '')}${esc(text)}</body></html>`);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  // After a send, move on to the next person who hasn't been written to yet.
  function advance() {
    const next = comp.list.findIndex((i, k) => k > comp.i && !isSent(recipients[i]));
    if (next >= 0) comp.i = next; else comp.done = true;
    renderComposer();
    composer.scrollTop = 0;
  }

  // After a send link is used, wait for a sign that something opened: a new tab or the mail program
  // takes focus, so this page blurs or goes hidden. A mailto with no mail program does neither. The
  // recipient is never marked on a timer; the writer confirms, in the strip below, after pressing Send.
  // Chrome's own "Open Mail?" confirmation also blurs the page before anything launches. For the mail
  // app a blur counts only once it has lasted a second: Cancel hands focus straight back, a launched
  // mail program keeps it. A blur that ends sooner settles nothing, so the timer decides.
  const HANDOFF_MS = { gmail: 1500, outlook: 1500, yahoo: 1500, app: 6000 };
  const APP_SETTLE_MS = 1000;
  function awaitHandOff(key) {
    return new Promise((resolve) => {
      let settled = false;
      const fin = (ok) => { if (settled) return; settled = true; window.removeEventListener('blur', onBlur); document.removeEventListener('visibilitychange', onVis); resolve(ok); };
      const onBlur = () => {
        if (key !== 'app') { fin(true); return; }
        setTimeout(() => { if (!document.hasFocus()) fin(true); }, APP_SETTLE_MS);
      };
      const onVis = () => { if (document.hidden) fin(true); };
      window.addEventListener('blur', onBlur);
      document.addEventListener('visibilitychange', onVis);
      setTimeout(() => fin(false), HANDOFF_MS[key] || 1500);
    });
  }
  // The strip carries the recipients the link was clicked for, so a Skip or a slider change during the
  // wait cannot make the confirmation mark someone else. A re-render discards the strip and its target.
  function showHandOff(opened, key, who, target) {
    const old = composer.querySelector('.handoff');
    if (old) old.remove();
    const strip = document.createElement('div');
    strip.className = `handoff ${opened ? '' : 'err'}`;
    strip.handOffTarget = target;
    const where = t(MAIL[key].name);
    const tail = t('panel.handoff_tail');
    setHTML(strip, opened
      ? html`<span>${key === 'app' ? t('panel.handoff_app_opened') : t('panel.handoff_opened', { where })}</span><button type="button" class="btn primary" data-confirm-sent>${t('panel.mark_who_sent', { who })}</button><button type="button" class="btn" data-dismiss>${t('panel.not_yet')}</button>`
      : html`<span>${key === 'app' ? t('panel.handoff_nothing_opened', { tail }) : t('panel.handoff_not_opened', { where, tail })}</span><button type="button" class="btn" data-copy>${t('panel.copy_letter')}</button><button type="button" class="btn" data-confirm-sent>${t('panel.it_opened')}</button><button type="button" class="btn" data-dismiss>${t('panel.close')}</button>`);
    const anchor = composer.querySelector('.send2') || composer.querySelector('.send');
    if (!anchor) return;
    anchor.insertAdjacentElement('afterend', strip);
    strip.querySelector('button').focus();
  }
  async function confirmSent(target) {
    if (composer.hidden || !currentHit() || !target || !target.rs.length) return;
    await markSent(target.rs);
    if (target.all) { comp.done = true; renderComposer(); }
    else if (comp.mode === 'each' && recipients[comp.list[comp.i]] === target.rs[0]) advance();
    else renderComposer();
  }

  composer.addEventListener('click', async (e) => {
    const el = e.target.closest('button, a');
    if (!el) return;
    const d = el.dataset;
    if (d.close != null) { closeComposer(); return; }
    if (d.mode) { comp.mode = d.mode; renderComposer(); return; }
    if (d.stop) { applySlider(d.stop, d.value); return; }
    if (d.step) { comp.i = Math.max(0, Math.min(comp.list.length - 1, comp.i + Number(d.step))); personalPrev = ''; renderComposer(); composer.scrollTop = 0; return; }
    if (d.mark != null) {
      const r = recipients[comp.list[comp.i]];
      if (isSent(r)) { await unmarkSent([r]); comp.done = false; renderComposer(); } else { await markSent([r]); advance(); }
      return;
    }
    if (d.markAll != null) {
      const rs = combinedLetter().recipients;
      if (rs.length && rs.every(isSent)) { await unmarkSent(rs); comp.done = false; } else { await markSent(rs); comp.done = true; }
      renderComposer();
      return;
    }
    if (d.confirmSent != null) { const s = el.closest('.handoff'); await confirmSent(s && s.handOffTarget); return; }
    if (d.dismiss != null) { const s = el.closest('.handoff'); if (s) s.remove(); return; }
    if (d.form) { window.open(d.form, 'dcf-form', 'popup,width=760,height=900'); return; }
    if (d.print != null) {
      if (!comp.you.name) { toast(t('panel.name_first_print'), true); return; }
      printLetter(currentLetter().body, ''); // the letter's own head block carries the name, title and mailing address
      return;
    }
    if (d.copy != null || d.copyText != null) {
      if (d.copy != null && !comp.you.name) { toast(t('panel.name_first_copy'), true); composer.querySelector('details.you').open = true; return; }
      const text = d.copyText != null ? d.copyText : currentLetter().body;
      const label = el.textContent;
      try { await navigator.clipboard.writeText(text); el.textContent = t('panel.copied'); setTimeout(() => { el.textContent = label; }, 1500); } catch { el.textContent = t('panel.copy_manually'); }
      return;
    }
    // Send links: block until there is a signature, refresh the href from the edited text, remember the
    // method, then wait for a sign that the mail window opened and ask the writer to confirm the send.
    // Everything before the first await runs inside the click, so the link navigates with the edited letter.
    if (el.tagName === 'A' && d.mail) {
      if (!comp.you.name) {
        e.preventDefault();
        composer.querySelector('details.you').open = true;
        const f = composer.querySelector('input[data-you="name"]'); if (f) f.focus();
        toast(t('panel.name_first_send'), true);
        return;
      }
      const key = d.mail;
      const l = currentLetter();
      const long = tooLong(key, l.to, l);
      el.href = MAIL[key].url(l.to, long ? { ...l, body: pasteNote() } : l);
      comp.mail = key;
      saveLetterPrefs();
      const who = comp.mode === 'all' ? t('panel.everyone') : recipients[comp.list[comp.i]].person.name;
      const target = { all: comp.mode === 'all', rs: comp.mode === 'all' ? combinedLetter().recipients : [recipients[comp.list[comp.i]]] };
      if (long) {
        e.preventDefault();
        try { await navigator.clipboard.writeText(l.body); } catch { toast(t('panel.copy_failed'), true); return; }
        toast(t('panel.letter_copied'));
        if (MAIL[key].blank) window.open(el.href, '_blank', 'noopener'); else location.href = el.href;
      }
      const opened = await awaitHandOff(key);
      showHandOff(opened, key, who, target);
    }
  });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !composer.hidden) { e.stopPropagation(); closeComposer(); } }, true);

  // ---------- start-up ----------

  async function checkPending() {
    const pending = await store.get(PENDING_KEY);
    if (!pending || (!pending.zip && !pending.query) || Date.now() - pending.ts > 2 * 60 * 1000) return;
    await store.remove(PENDING_KEY);
    // A search carried over from another tracker page: keep the picked project and do not bounce again.
    state.pendingIdx = Number.isFinite(pending.idx) ? pending.idx : 0;
    state.noNavFor = pending.navFor || null;
    openDrawer();
    search(pending.zip || pending.query, false, pending.query || '');
  }

  (async () => {
    // The shell was built in English above; it joins the page only once the language is known.
    await DCF_I18N.init();
    if (DCF_I18N.lang !== 'en') renderShell();
    (document.body || document.documentElement).appendChild(host);
    const [prefs, sent, home] = await Promise.all([store.get(PREFS_KEY), store.get(SENT_KEY), store.get(HOME_KEY)]);
    sentAll = sent && typeof sent === 'object' ? sent : {};
    state.home = home && /^\d{5}$/.test(String(home.zip || '')) && Number.isFinite(home.lat) ? home : null;
    fillMe();
    const p = prefs || {};
    if (p.zip) input.value = p.zip;
    inactiveBox.checked = !!p.includeInactive;
    if (SOLO) { drawer.classList.add('solo', 'full'); openDrawer(); }
    else if (p.full) setFull(true, { save: false });
    setStatus('idle', idleText());
    await checkPending();
  })();

  if (hasChrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || msg.type !== 'dcf-pending') return;
      // The popup has left a search in storage. On the extension's own page, bring this tab forward too.
      checkPending();
      if (SOLO && chrome.tabs && chrome.tabs.getCurrent) {
        chrome.tabs.getCurrent((tab) => {
          if (!tab) return;
          chrome.tabs.update(tab.id, { active: true });
          if (chrome.windows && tab.windowId != null) chrome.windows.update(tab.windowId, { focused: true });
        });
      }
      sendResponse({ ok: true });
    });
  }
  // The popup can change the language, or set or clear the home ZIP, while a tracker page is open.
  if (hasChrome && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.dcfLang) setLang(changes.dcfLang.newValue);
      if (!changes[HOME_KEY]) return;
      const next = changes[HOME_KEY].newValue || null;
      if ((next && next.ts) === (state.home && state.home.ts)) return; // this tab's own setHome already applied it
      state.home = next && /^\d{5}$/.test(String(next.zip || '')) && Number.isFinite(next.lat) ? next : null;
      fillMe();
      if (composer.hidden) return; // openComposer recomputes the town line
      if (comp.you.townAuto) comp.you.town = originTown();
      personalPrev = '';
      renderComposer();
    });
  }

  // Exposed for the test harness only.
  window.__dcfSearch = (zip) => { openDrawer(); return search(zip); };
})();
