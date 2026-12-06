// The zoom view: a small map that starts wide and flies in on the data center in question.
//
// It draws Esri's public basemap tiles itself (the topographic map the tracker uses, then satellite
// imagery close in), so it needs no map library and works both on the extension's own page and inside the
// drawer on the tracker's page. Over the tiles it draws the site in its stage colour, the ring of an
// reported land area as a circle drawn to scale, the searched ZIP with a line to the site, and the tracker's
// other projects as dots.
//
//   const map = DCF_SITEMAP.mount(element, {
//     site: { lat, lon }, color: '#eba519', confidence: 'exact' | 'approximate' | 'uncertain',
//     origin: { lat, lon, label } | null,
//     area: { m2, label } | null,                     // reported land area: drawn as a circle of that area
//     others: [{ id, lat, lon, color, name }],       // the tracker's other projects
//     text: { zoomIn, zoomOut, replay, map, satellite, stops: { trip, region, area, site }, group, pick },
//     animate: true,                                  // false: open already zoomed in
//     onPick(id) {},                                  // a dot was pressed
//     onMove({ zoom, layer }) {},                     // after every change of view
//   });
//   map.destroy();
const DCF_SITEMAP = (() => {
  const TILE = 256;
  const SERVICES = {
    map: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile',
    satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile',
  };
  const MIN_Z = 3;
  const MAX_Z = 18;
  const SWITCH_Z = 13.5; // at and beyond this the automatic layer is satellite imagery
  // How close the fly-in ends: no closer than the tracker's confidence in the location supports.
  const SITE_Z = { exact: 16.5, approximate: 15, uncertain: 12.5 };
  const NS = 'http://www.w3.org/2000/svg';

  // Longitude and latitude to "world" units: the whole Web Mercator world is 1 by 1.
  const world = (lon, lat) => {
    const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
    return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
  };
  const unworld = (x, y) => [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI];
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const el = (tag, cls, parent) => { const n = document.createElement(tag); if (cls) n.className = cls; if (parent) parent.appendChild(n); return n; };
  const svg = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k of Object.keys(attrs)) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };

  function mount(container, opts) {
    const text = opts.text || {};
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const site = world(opts.site.lon, opts.site.lat);
    const origin = opts.origin && Number.isFinite(opts.origin.lat) ? world(opts.origin.lon, opts.origin.lat) : null;
    const others = (opts.others || []).filter((o) => Number.isFinite(o.lat) && Number.isFinite(o.lon)).map((o) => ({ ...o, w: world(o.lon, o.lat) }));
    const cosLat = Math.cos((opts.site.lat * Math.PI) / 180);
    const areaR = opts.area && opts.area.m2 > 0 ? Math.sqrt(opts.area.m2 / Math.PI) : 0; // metres
    // Set at the first measure: close enough to see the site, wide enough to hold its whole area.
    let siteZ = SITE_Z[opts.confidence] || SITE_Z.approximate;

    container.textContent = '';
    const rootEl = el('div', 'zm', container);
    const view = el('div', 'zm-view', rootEl);
    view.tabIndex = 0;
    view.setAttribute('role', 'application');
    if (text.group) view.setAttribute('aria-label', text.group);
    const tiles = el('div', 'zm-tiles', view);
    const over = svg('svg', { class: 'zm-over' }, view);
    const scaleBar = el('div', 'zm-scale', view);
    const ctl = el('div', 'zm-ctl', view);
    const btn = (parent, label, title, fn) => { const b = el('button', '', parent); b.type = 'button'; b.textContent = label; if (title) { b.title = title; b.setAttribute('aria-label', title); } b.addEventListener('click', fn); return b; };
    btn(ctl, '+', text.zoomIn, () => zoomBy(1));
    btn(ctl, '−', text.zoomOut, () => zoomBy(-1));
    const layerBox = el('div', 'zm-layer', view);
    const layerBtns = {
      map: btn(layerBox, text.map || 'Map', '', () => setLayer('map')),
      satellite: btn(layerBox, text.satellite || 'Satellite', '', () => setLayer('satellite')),
    };
    const ladder = el('div', 'zm-ladder', rootEl);

    let W = 0; let H = 0;
    let center = site.slice();
    let zf = siteZ;
    let forced = ''; // '' = automatic by zoom, or 'map' / 'satellite'
    let raf = 0;
    let dead = false;
    const layers = new Map(); // "service/z" -> { node, z, ox, oy, imgs: Map, born }

    const layerName = () => forced || (zf >= SWITCH_Z ? 'satellite' : 'map');

    // The view that holds both the searched ZIP and the site, or a regional view when there is no ZIP.
    function startView() {
      if (!origin || !W) return { c: site.slice(), z: Math.min(siteZ - 2, 6.5) };
      const dx = Math.abs(origin[0] - site[0]);
      const dy = Math.abs(origin[1] - site[1]);
      const z = Math.log2(Math.min((W * 0.62) / (TILE * Math.max(dx, 1e-9)), (H * 0.62) / (TILE * Math.max(dy, 1e-9))));
      return { c: [(origin[0] + site[0]) / 2, (origin[1] + site[1]) / 2], z: Math.max(4, Math.min(z, siteZ - 1.5, 13)) };
    }
    let STOPS = [];
    let stopBtns = [];
    function buildLadder() {
      if (areaR) siteZ = Math.min(siteZ, Math.max(11.5, Math.log2((Math.min(W, H) * 0.3 * 156543.03392 * cosLat) / areaR)));
      STOPS = [
        ...(origin ? [['trip', () => startView()]] : []),
        ['region', () => ({ c: site.slice(), z: 7 })],
        ['area', () => ({ c: site.slice(), z: 11 })],
        ['site', () => ({ c: site.slice(), z: siteZ })],
      ].filter(([key, get]) => key === 'trip' || key === 'site' || get().z < siteZ - 0.5);
      stopBtns = STOPS.map(([key, get]) => {
        const b = btn(ladder, (text.stops && text.stops[key]) || key, '', () => { forced = ''; flyTo(get(), 900); });
        b.dataset.stop = key;
        return b;
      });
      btn(ladder, text.replay || 'Replay', '', () => fly()).className = 'zm-replay';
    }

    // ---------- tiles ----------

    function layerFor(name, z) {
      const key = `${name}/${z}`;
      let L = layers.get(key);
      if (!L) {
        const scale = 2 ** z;
        L = { key, name, z, node: el('div', 'zm-l', tiles), imgs: new Map(), born: performance.now(),
          ox: Math.floor((center[0] * scale * TILE - W / 2) / TILE) * TILE, oy: Math.floor((center[1] * scale * TILE - H / 2) / TILE) * TILE };
        layers.set(key, L);
      }
      return L;
    }

    function place(L) {
      const k = 2 ** (zf - L.z); // how much this layer's tiles are stretched on screen
      const left = center[0] * 2 ** L.z * TILE - W / (2 * k);
      const top = center[1] * 2 ** L.z * TILE - H / (2 * k);
      L.node.style.transform = `translate(${((L.ox - left) * k).toFixed(2)}px, ${((L.oy - top) * k).toFixed(2)}px) scale(${k.toFixed(5)})`;
      return { left, top, right: left + W / k, bottom: top + H / k };
    }

    function fill(L, box) {
      const n = 2 ** L.z;
      for (let ty = Math.max(0, Math.floor(box.top / TILE)); ty <= Math.min(n - 1, Math.floor(box.bottom / TILE)); ty += 1) {
        for (let tx = Math.floor(box.left / TILE); tx <= Math.floor(box.right / TILE); tx += 1) {
          const id = `${tx}/${ty}`;
          if (L.imgs.has(id)) continue;
          const img = el('img', '', L.node);
          img.alt = '';
          img.draggable = false;
          img.referrerPolicy = 'no-referrer';
          img.decoding = 'async';
          img.style.left = `${tx * TILE - L.ox}px`;
          img.style.top = `${ty * TILE - L.oy}px`;
          img.addEventListener('load', () => img.classList.add('in'), { once: true });
          // A page that may not reach Esri (the self-contained preview) supplies saved tiles instead.
          const src = api.tileUrl ? api.tileUrl(L.name, L.z, ty, ((tx % n) + n) % n) : `${SERVICES[L.name]}/${L.z}/${ty}/${((tx % n) + n) % n}`;
          if (!src) { img.remove(); L.imgs.set(id, { complete: true }); continue; }
          img.src = src;
          L.imgs.set(id, img);
        }
      }
    }

    // ---------- overlay ----------

    const toScreen = (w) => [(w[0] - center[0]) * 2 ** zf * TILE + W / 2, (w[1] - center[1]) * 2 ** zf * TILE + H / 2];
    const metresPerPx = () => (156543.03392 * cosLat) / 2 ** zf;

    // The overlay's shapes are made once and moved on every frame. Making them afresh each frame, with
    // some 1,700 dots for the tracker's other projects, cost more than the tiles did during the fly-in.
    const shapes = {};
    function buildOverlay() {
      shapes.dots = svg('g', {}, over);
      for (const o of others) {
        o.node = svg('circle', { fill: o.color || '#77777a', stroke: '#111a28', class: 'zm-dot', role: 'button', display: 'none' }, shapes.dots);
        svg('title', {}, o.node).textContent = text.pick ? text.pick.replace('{name}', o.name) : o.name;
        o.node.dataset.id = o.id;
        o.shown = false;
      }
      if (origin) {
        shapes.trip = svg('line', { class: 'zm-trip' }, over);
        shapes.origin = svg('rect', { width: 12, height: 12, class: 'zm-origin' }, over);
        if (opts.origin.label) { shapes.olabel = svg('text', { class: 'zm-olabel' }, over); shapes.olabel.textContent = opts.origin.label; }
      }
      // The reported land area as a circle of that area. The real boundary is not on file.
      if (areaR) {
        shapes.area = svg('circle', { class: 'zm-area' }, over);
        if (opts.area.label) { shapes.alabel = svg('text', { class: 'zm-alabel', 'text-anchor': 'middle' }, over); shapes.alabel.textContent = opts.area.label; }
      }
      // The site: the tracker's own marker (stage colour, dark ring) inside a survey cross.
      shapes.cross = [[1, 0], [-1, 0], [0, 1], [0, -1]].map((d) => ({ d, node: svg('line', { class: 'zm-cross' }, over) }));
      shapes.site = svg('circle', { r: 10, fill: opts.color || '#eba519', class: 'zm-site' }, over);
    }
    const put = (node, attrs) => { for (const k of Object.keys(attrs)) node.setAttribute(k, attrs[k]); };
    const show = (node, on) => { if (node) node.setAttribute('display', on ? 'inline' : 'none'); };

    function drawOverlay() {
      if (!shapes.site) buildOverlay();
      over.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const k = 2 ** zf * TILE;
      const [sx, sy] = toScreen(site);
      // Dots grow a little as the view closes in, and take keyboard focus only once they can be told apart.
      const r = zf < 6 ? 2.5 : zf < 10 ? 4 : 5.5;
      const sw = zf < 6 ? 0.6 : 1.2;
      const tab = zf >= 8 ? 0 : -1;
      for (const o of others) {
        const x = (o.w[0] - center[0]) * k + W / 2;
        const y = (o.w[1] - center[1]) * k + H / 2;
        const on = x > -8 && y > -8 && x < W + 8 && y < H + 8;
        if (on) put(o.node, { cx: x.toFixed(1), cy: y.toFixed(1), r, 'stroke-width': sw, tabindex: tab });
        if (on !== o.shown) { show(o.node, on); o.shown = on; }
      }
      if (origin) {
        const [ox, oy] = toScreen(origin);
        put(shapes.trip, { x1: ox.toFixed(1), y1: oy.toFixed(1), x2: sx.toFixed(1), y2: sy.toFixed(1) });
        const near = ox > -40 && oy > -40 && ox < W + 40 && oy < H + 40;
        show(shapes.origin, near); show(shapes.olabel, near);
        if (near) {
          put(shapes.origin, { x: (ox - 6).toFixed(1), y: (oy - 6).toFixed(1) });
          if (shapes.olabel) put(shapes.olabel, { x: (ox + 11).toFixed(1), y: (oy + 4).toFixed(1) });
        }
      }
      if (shapes.area) {
        const rr = areaR / metresPerPx();
        show(shapes.area, rr > 12); show(shapes.alabel, rr > 34);
        if (rr > 12) put(shapes.area, { cx: sx.toFixed(1), cy: sy.toFixed(1), r: rr.toFixed(1) });
        if (rr > 34 && shapes.alabel) put(shapes.alabel, { x: sx.toFixed(1), y: (sy - rr - 6).toFixed(1) });
      }
      for (const { d, node } of shapes.cross) put(node, { x1: (sx + d[0] * 15).toFixed(1), y1: (sy + d[1] * 15).toFixed(1), x2: (sx + d[0] * 27).toFixed(1), y2: (sy + d[1] * 27).toFixed(1) });
      put(shapes.site, { cx: sx.toFixed(1), cy: sy.toFixed(1) });
    }

    function drawScale() {
      const mpp = metresPerPx();
      const miles = (mpp * 96) / 1609.344;
      const nice = [2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.25, 0.1, 0.05].find((v) => v <= miles) || 0.05;
      scaleBar.style.width = `${Math.round((nice * 1609.344) / mpp)}px`;
      scaleBar.textContent = nice >= 1 ? `${nice} mi` : `${Math.round(nice * 5280)} ft`;
    }

    // ---------- drawing a frame ----------

    function draw(settled = true) {
      if (dead || !W) return;
      const name = layerName();
      const z = Math.max(MIN_Z, Math.min(MAX_Z, Math.round(zf)));
      const cur = layerFor(name, z);
      fill(cur, place(cur));
      tiles.appendChild(cur.node); // newest on top
      const now = performance.now();
      for (const L of [...layers.values()]) {
        if (L === cur) continue;
        // An older layer stays underneath, stretched, until the new one has had time to load.
        const loaded = [...cur.imgs.values()].every((i) => i.complete);
        if ((settled && loaded) || now - L.born > 6000 || Math.abs(L.z - zf) > 2.5 || layers.size > 4) { L.node.remove(); layers.delete(L.key); } else place(L);
      }
      drawOverlay();
      drawScale();
      layerBtns.map.setAttribute('aria-pressed', String(name === 'map'));
      layerBtns.satellite.setAttribute('aria-pressed', String(name === 'satellite'));
      let best = -1; let gap = 0.6;
      STOPS.forEach(([, get], i) => { const d = Math.abs(get().z - zf); if (d < gap) { gap = d; best = i; } });
      stopBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === best)));
      if (settled) {
        rootEl.dataset.zoom = zf.toFixed(1);
        rootEl.dataset.layer = name;
        if (opts.onMove) opts.onMove({ zoom: zf, layer: name, center: unworld(center[0], center[1]) });
        // Old layers are dropped once the new tiles are in.
        if (layers.size > 1) setTimeout(() => { if (!dead && !raf) draw(true); }, 700);
      }
    }

    // ---------- moving ----------

    function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; rootEl.classList.remove('flying'); }

    // Fly from the present view to a target. While the zoom changes, the target point slides to the centre.
    function flyTo(target, ms) {
      stop();
      const z0 = zf; const c0 = center.slice();
      const tz = Math.max(MIN_Z, Math.min(MAX_Z, target.z));
      if (reduce || ms <= 0) { zf = tz; center = target.c.slice(); draw(true); return; }
      const t0 = performance.now();
      rootEl.classList.add('flying');
      const step = (now) => {
        const t = Math.min(1, (now - t0) / ms);
        const e = ease(t);
        zf = z0 + (tz - z0) * e;
        // Offset from the target shrinks with the zoom (so the target stays put on screen) and with time.
        const shrink = 2 ** -(zf - z0) * (1 - e);
        center = [target.c[0] + (c0[0] - target.c[0]) * shrink, target.c[1] + (c0[1] - target.c[1]) * shrink];
        if (t < 1) { draw(false); raf = requestAnimationFrame(step); } else { raf = 0; rootEl.classList.remove('flying'); zf = tz; center = target.c.slice(); draw(true); }
      };
      raf = requestAnimationFrame(step);
    }

    // The fly-in: from the wide view down to the site.
    function fly() {
      stop();
      forced = '';
      const s = startView();
      zf = s.z; center = s.c.slice();
      draw(true);
      flyTo({ c: site.slice(), z: siteZ }, Math.min(4200, 900 + (siteZ - s.z) * 330));
    }

    function zoomBy(d) { flyTo({ c: center.slice(), z: Math.round(zf + d) }, 260); }
    function setLayer(name) { forced = forced === name ? '' : name; draw(true); }

    // Drag to move.
    let drag = null;
    view.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button') || e.target.classList.contains('zm-dot')) return;
      stop();
      drag = { x: e.clientX, y: e.clientY, c: center.slice() };
      view.setPointerCapture(e.pointerId);
      view.classList.add('dragging');
    });
    view.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const k = 2 ** zf * TILE;
      center = [drag.c[0] - (e.clientX - drag.x) / k, Math.max(0.02, Math.min(0.98, drag.c[1] - (e.clientY - drag.y) / k))];
      draw(false);
    });
    const endDrag = () => { if (!drag) return; drag = null; view.classList.remove('dragging'); draw(true); };
    view.addEventListener('pointerup', endDrag);
    view.addEventListener('pointercancel', endDrag);
    view.addEventListener('dblclick', (e) => {
      if (e.target.closest('button')) return;
      const box = view.getBoundingClientRect();
      const k = 2 ** zf * TILE;
      flyTo({ c: [center[0] + (e.clientX - box.left - W / 2) / k, center[1] + (e.clientY - box.top - H / 2) / k], z: Math.round(zf + 1) }, 260);
    });
    view.addEventListener('keydown', (e) => {
      const k = 2 ** zf * TILE;
      const pan = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key];
      if (pan) { stop(); center = [center[0] + pan[0] / k, center[1] + pan[1] / k]; draw(true); e.preventDefault(); } else if (e.key === '+' || e.key === '=') { zoomBy(1); e.preventDefault(); } else if (e.key === '-') { zoomBy(-1); e.preventDefault(); }
    });
    // A dot is another project: pressing it asks the panel to show that one.
    const pick = (e) => { const id = e.target && e.target.dataset && e.target.dataset.id; if (id && opts.onPick) opts.onPick(id); };
    over.addEventListener('click', pick);
    over.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { pick(e); e.preventDefault(); } });

    let started = false;
    const measure = () => {
      const w = view.clientWidth; const h = view.clientHeight;
      if (!w || !h || (w === W && h === H)) return;
      W = w; H = h;
      for (const L of layers.values()) L.node.remove();
      layers.clear();
      if (!started) { started = true; buildLadder(); if (opts.animate === false) { zf = siteZ; center = site.slice(); draw(true); } else fly(); } else draw(true);
    };
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(view);
    measure();

    return {
      fly,
      flyTo,
      get zoom() { return zf; },
      destroy() { dead = true; stop(); if (ro) ro.disconnect(); container.textContent = ''; },
    };
  }

  // tileUrl: optional (layer, z, y, x) => address, or '' for no tile. Unset, tiles come from Esri.
  const api = { mount, world, SITE_Z, tileUrl: null };
  return api;
})();
if (typeof module !== 'undefined') module.exports = DCF_SITEMAP;
