#!/usr/bin/env node
// A smoke test against the tracker's live service: no stand-ins. It searches one ZIP code, waits for the
// project, the officials and the local rules, and writes screenshots to tools/harness/out/. Use it to
// see that the tracker's layers still answer in the shape tracker.js expects.
//   node tools/harness/live.mjs [zip]        default 20147 (Ashburn, Virginia)
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const zip = /^\d{5}$/.test(process.argv[2] || '') ? process.argv[2] : '20147';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, 'out');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  try {
    const path = normalize(new URL(req.url, 'http://localhost').pathname);
    if (path.includes('..')) throw new Error('outside the repository');
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(await readFile(join(root, path)));
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, r));
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1 });
const hosts = new Set();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => { try { const h = new URL(r.url()).hostname; if (h !== 'localhost') hosts.add(h); } catch { /* data: */ } });
await page.goto(`http://localhost:${server.address().port}/tools/harness/solo.html`);
await page.waitForFunction(() => typeof window.__dcfSearch === 'function');
const inDrawer = (sel) => page.locator('#dcf-root').locator(sel);
await inDrawer('.tour button').click();
await page.evaluate((z) => window.__dcfSearch(z), zip);
await inDrawer('.hero h2').waitFor({ timeout: 60000 });
await inDrawer('section.rules-blk').waitFor({ timeout: 30000 });
await page.waitForFunction(() => !/Checking for/.test(document.querySelector('#dcf-root').shadowRoot.querySelector('section.rules-blk').textContent), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2500);
const text = await inDrawer('.body').innerText();
const title = await inDrawer('.hero h2').innerText();
const count = await page.evaluate(() => document.querySelector('#dcf-root').shadowRoot.querySelectorAll('section.who .leaders li').length);
console.log(`ZIP ${zip}: nearest is "${title}"`);
console.log(`officials listed: ${count}; local rules block: ${(text.match(/LOCAL RULES ON DATA CENTERS[\s\S]{0,260}/i) || [''])[0].replace(/\s+/g, ' ')}`);
console.log(`hosts contacted: ${[...hosts].sort().join(', ')}`);
await page.screenshot({ path: join(out, `live-${zip}.png`) });
await inDrawer('section.who').scrollIntoViewIfNeeded();
await page.screenshot({ path: join(out, `live-${zip}-who.png`) });
await browser.close();
server.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
