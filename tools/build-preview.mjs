#!/usr/bin/env node
// Builds a self-contained preview of the website into dist/preview/, for places that allow a page no
// network at all, such as a Claude artifact. The website normally reads FracTracker's service and Esri's
// map tiles; the preview carries a saved copy instead:
//   tracker.json   the tracker's projects and victories as read today, and the local rules that cover
//                  the projects nearest each example ZIP
//   tiles.json     the map tiles of the opening example's zoom, from the wide view down to the site
//   preview.js     points the panel at those two files, then opens on the example
//   index.html     the page, in the form an artifact takes (no doctype or head; the host adds them)
// Everything else is the website as tools/build-web.sh builds it. A search outside the opening example
// works in full except that its map has no pictures, and a rule lookup outside the saved ones says so.
//
//   node tools/build-preview.mjs [zip]        default 47240 (Greensburg, Indiana)
// It needs the network (the tracker, Esri) and Playwright with Chromium.
import { execFileSync } from 'node:child_process';
import { cpSync, createReadStream, existsSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const zip = /^\d{5}$/.test(process.argv[2] || '') ? process.argv[2] : '47240';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, 'dist', 'web');
const out = join(root, 'dist', 'preview');
const today = new Date().toISOString().slice(0, 10);
const todayText = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });

execFileSync('sh', [join(root, 'tools', 'build-web.sh')], { stdio: 'ignore' });
rmSync(out, { recursive: true, force: true });
cpSync(site, out, { recursive: true });
for (const f of ['index.html', '404.html', '_headers', 'robots.txt', 'web-config.js', 'about.html', 'about.js']) rmSync(join(out, f), { force: true });

// ---------- the tracker, saved ----------
const TRACKER = require(join(root, 'extension', 'tracker.js'));
const { ZIPS } = await import(pathToFileURL(join(root, 'extension', 'data', 'zips.js')).href);
const data = await TRACKER.load();
const miles = (a, b, c, d) => { const r = Math.PI / 180; const x = (d - b) * r * Math.cos(((a + c) / 2) * r); const y = (c - a) * r; return Math.sqrt(x * x + y * y) * 3958.8; };
const EXAMPLES = ['47240', '55963', '86046', '20147'];
const rules = {};
const key = (lat, lon) => `${Number(lat).toFixed(5)},${Number(lon).toFixed(5)}`;
for (const z of new Set([zip, ...EXAMPLES])) {
  const [lat, lon] = ZIPS[z];
  const near = data.rows.filter((r) => Number.isFinite(r.lat) && !/^(suspended|cancelled)$/i.test(r.phase || ''))
    .map((r) => ({ r, d: miles(lat, lon, r.lat, r.lon) })).sort((a, b) => a.d - b.d).slice(0, 8);
  for (const { r } of near) {
    if (key(r.lat, r.lon) in rules) continue;
    try { rules[key(r.lat, r.lon)] = await TRACKER.rulesAt(r.lat, r.lon); } catch { /* left out: the preview says it could not be read */ }
  }
}
writeFileSync(join(out, 'tracker.json'), JSON.stringify({ saved: today, rows: data.rows, wins: data.wins, rules }));
console.log(`tracker.json: ${data.rows.length} projects, ${data.wins.length} victories, rules for ${Object.keys(rules).length} sites`);

// ---------- the opening example's map tiles, saved ----------
// The live website is driven through the zoom on a wide map, and every tile it asks Esri for is kept.
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };
const serve = (dir, wrap) => new Promise((ok) => {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(dir, normalize(path === '/' ? '/index.html' : path));
    if (!file.startsWith(dir) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    // The artifact host wraps the page in a document; a local look at it needs the same.
    if (wrap && file.endsWith('index.html')) res.write('<!doctype html><html><head><meta charset="utf8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>');
    createReadStream(file).pipe(res);
  });
  server.listen(0, '127.0.0.1', () => ok(server));
});
const browser = await chromium.launch();
const tiles = {};
{
  const server = await serve(site);
  const page = await browser.newPage({ viewport: { width: 880, height: 1000 } });
  const pending = [];
  page.on('response', (res) => {
    const m = res.url().match(/services\/(World_Topo_Map|World_Imagery)\/MapServer\/tile\/(\d+)\/(\d+)\/(\d+)$/);
    if (!m || !res.ok()) return;
    pending.push(res.body().then((buf) => { tiles[`${m[1] === 'World_Imagery' ? 'satellite' : 'map'}/${m[2]}/${m[3]}/${m[4]}`] = `data:${res.headers()['content-type'] || 'image/jpeg'};base64,${buf.toString('base64')}`; }, () => {}));
  });
  const settle = async () => {
    await page.waitForFunction(() => { const z = document.querySelector('#dcf-root').shadowRoot.querySelector('.zm'); return z && !z.classList.contains('flying') && z.dataset.zoom; }, null, { timeout: 40000 });
    await page.waitForTimeout(1800);
  };
  await page.goto(`http://127.0.0.1:${server.address().port}/?zip=${zip}`);
  const panel = page.locator('#dcf-root');
  await panel.locator('.hero h2').waitFor({ timeout: 60000 });
  const tour = panel.locator('.tour button');
  if (await tour.count()) await tour.click();
  await settle();
  // Every stop of the ladder in both layers, and the zoom once more, slowly enough for each level to load.
  for (const stop of await panel.locator('.zm-ladder [data-stop]').all()) {
    await stop.click(); await settle();
    for (const layer of await panel.locator('.zm-layer button').all()) { await layer.click(); await page.waitForTimeout(1500); }
    await panel.locator('.zm-layer button[aria-pressed="true"]').click(); // back to the automatic layer
    await page.waitForTimeout(600);
  }
  await panel.locator('.zm-replay').click();
  await settle();
  await Promise.all(pending);
  await page.close();
  server.close();
}
writeFileSync(join(out, 'tiles.json'), JSON.stringify({ zip, saved: today, tiles }));
console.log(`tiles.json: ${Object.keys(tiles).length} tiles for ZIP ${zip}`);

// ---------- the page and its switch ----------
writeFileSync(join(out, 'preview.js'), `// Written by tools/build-preview.mjs. The preview may not reach FracTracker's service or Esri's tiles, so
// the panel is pointed at the copies saved beside it, then opened on ZIP ${zip}.
(() => {
  window.__dcfSolo = true;
  window.__dcfBase = './';
  const saved = fetch('tracker.json').then((r) => r.json());
  const key = (lat, lon) => Number(lat).toFixed(5) + ',' + Number(lon).toFixed(5);
  DCF_TRACKER.load = async () => { const d = await saved; return { rows: d.rows, wins: d.wins }; };
  // Rules were saved for the sites nearest each example. For any other site the lookup fails, and the
  // panel says the rules could not be read, which is true here.
  DCF_TRACKER.rulesAt = async (lat, lon) => { const d = await saved; const k = key(lat, lon); if (k in d.rules) return d.rules[k]; throw new Error('not saved in the preview'); };
  // The saved record's own id serves for the link to the tracker's map; the live id cannot be asked for here.
  DCF_TRACKER.objectId = async () => null;
  let tiles = {};
  DCF_SITEMAP.tileUrl = (layer, z, y, x) => tiles[layer + '/' + z + '/' + y + '/' + x] || '';
  const start = () => {
    // The panel picks this up as a search handed to it, the way the extension's popup hands one over.
    try { localStorage.setItem('dcfPending', JSON.stringify({ zip: '${zip}', query: '', ts: Date.now() })); } catch { /* no storage: the start screen shows instead */ }
    const s = document.createElement('script');
    s.src = 'panel.js';
    document.body.appendChild(s);
  };
  // The tiles come first, so the opening zoom has its pictures. Without them the map is plain.
  fetch('tiles.json').then((r) => r.json()).then((d) => { tiles = d.tiles || {}; }, () => {}).then(start);
  const note = document.getElementById('pv-note');
  if (note) note.querySelector('button').addEventListener('click', () => { note.hidden = true; });
})();
`);
writeFileSync(join(out, 'index.html'), `<title>Datawriter c.01 Preview</title>
<style>
  /* The panel fills the page and carries its own palette; these tokens colour only the ground and the note. */
  :root { --bg: #e6ebef; --fg: #191c1b; --note-bg: #012b45; --note-fg: #ffffff; --note-accent: #ffc857; }
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --bg: #0a151d; --fg: #e8eef2; --note-bg: #ffc857; --note-fg: #1e1500; --note-accent: #012b45; color-scheme: dark; } }
  :root[data-theme="dark"] { --bg: #0a151d; --fg: #e8eef2; --note-bg: #ffc857; --note-fg: #1e1500; --note-accent: #012b45; color-scheme: dark; }
  html, body { height: 100%; }
  body { background: var(--bg); color: var(--fg); font-family: "Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", Helvetica, Arial, sans-serif; }
  .pv-note {
    position: fixed; z-index: 2147483600; left: max(12px, env(safe-area-inset-left, 0px)); bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    display: flex; align-items: center; gap: 10px; max-width: min(430px, calc(100vw - 24px)); padding: 8px 8px 8px 12px;
    border-left: 4px solid var(--note-accent); border-radius: 3px; background: var(--note-bg); color: var(--note-fg);
    font-size: 12.5px; line-height: 1.4; box-shadow: 0 4px 14px rgba(1, 43, 69, .35);
  }
  .pv-note b { font-weight: 750; }
  .pv-note button { flex: none; width: 28px; height: 28px; border: 1px solid currentColor; border-radius: 3px; background: none; color: inherit; font-size: 16px; line-height: 1; cursor: pointer; }
  .pv-note button:focus-visible { outline: 3px solid var(--note-accent); outline-offset: 2px; }
</style>
<div class="pv-note" id="pv-note" role="note">
  <span><b>Preview.</b> Project data was saved on ${todayText}; the live site reads it fresh. Map pictures are saved for ZIP ${zip} only. Mail links may not open from here.</span>
  <button type="button" id="pv-close" aria-label="Hide this note">×</button>
</div>
<script src="i18n.js"></script>
<script src="states.js"></script>
<script src="finder.js"></script>
<script src="tracker.js"></script>
<script src="perspectives.js"></script>
<script src="letter.js"></script>
<script src="sitemap.js"></script>
<script src="panel-css.js"></script>
<script src="preview.js"></script>
`);

// ---------- check it with the network shut, as an artifact has it ----------
{
  const server = await serve(out, true);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  await page.route((url) => !String(url).startsWith(origin), (route) => route.abort());
  await page.goto(`${origin}/`);
  const panel = page.locator('#dcf-root');
  await panel.locator('.hero h2').waitFor({ timeout: 60000 }).catch(() => problems.push('the opening example did not appear'));
  await page.waitForFunction(() => { const z = document.querySelector('#dcf-root').shadowRoot.querySelector('.zm'); return z && !z.classList.contains('flying') && Number(z.dataset.zoom) >= 11; }, null, { timeout: 40000 }).catch(() => problems.push('the zoom did not finish'));
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => { const r = document.querySelector('#dcf-root').shadowRoot; return { title: (r.querySelector('.hero h2') || {}).textContent, tiles: r.querySelectorAll('.zm-l img.in').length, portraits: r.querySelectorAll('.av img').length, rules: !!r.querySelector('section.rules-blk') }; });
  if (!seen.tiles) problems.push('no saved map tiles on screen');
  if (!seen.portraits) problems.push('no portraits');
  await page.screenshot({ path: join(root, 'tools', 'harness', 'out', 'preview.png') }).catch(() => {});
  await page.close();
  server.close();
  console.log(`with the network shut: "${seen.title}", ${seen.tiles} tiles, ${seen.portraits} portraits`);
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; }
}
await browser.close();

const files = [];
const walk = (dir, rel) => { for (const n of readdirSync(dir).sort()) { const p = join(dir, n); if (statSync(p).isDirectory()) walk(p, `${rel}${n}/`); else files.push(`${rel}${n}`); } };
walk(out, '');
const mb = files.reduce((s, f) => s + statSync(join(out, f)).size, 0) / 1048576;
// The list of files to publish beside the page, kept outside the folder so the folder holds the page and nothing else.
writeFileSync(join(root, 'dist', 'preview-files.txt'), `${files.filter((f) => f !== 'index.html').join('\n')}\n`);
console.log(`built ${out}: ${files.length} files, ${mb.toFixed(1)} MB`);
