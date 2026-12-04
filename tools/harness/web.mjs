#!/usr/bin/env node
// Builds the website, serves dist/web/ on a local port and drives it the way a visitor would: a link
// that carries a ZIP, the site view, details that survive a reload, the letter, a link to one project,
// and a phone-sized window. It uses the tracker's live service. Screenshots go to tools/harness/out/.
//   node tools/harness/web.mjs [zip]        default 47240 (Greensburg, Indiana)
//   DCF_PREFIX=/datawriter-c01 node tools/harness/web.mjs    serve under a sub-path, as GitHub Pages does
import { execFileSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const zip = /^\d{5}$/.test(process.argv[2] || '') ? process.argv[2] : '47240';
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const site = join(root, 'dist', 'web');
const out = join(here, 'out');
await mkdir(out, { recursive: true });
console.log(execFileSync('sh', [join(root, 'tools', 'build-web.sh')], { encoding: 'utf8' }).trim());

// A plain static server: what any host does with these files.
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const prefix = (process.env.DCF_PREFIX || '').replace(/\/+$/, '');
const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (prefix) { if (!path.startsWith(`${prefix}/`)) { res.writeHead(404); res.end('not found'); return; } path = path.slice(prefix.length); }
  const file = join(site, normalize(path === '/' ? '/index.html' : path));
  if (!file.startsWith(site) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const origin = `http://127.0.0.1:${server.address().port}`;
const base = `${origin}${prefix}`;

const problems = [];
const expect = (cond, what) => { if (!cond) problems.push(`missing: ${what}`); };
const browser = await chromium.launch();
const watch = (page, label) => {
  page.on('pageerror', (e) => problems.push(`${label} error: ${e.message}`));
  // A blocked request or script here means the page's content policy and the page disagree.
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to/i.test(m.text())) problems.push(`${label} policy: ${m.text().slice(0, 160)}`); });
};
// A first visit opens with a short tutorial card over the panel. A visitor presses its button; so does the test.
const closeTour = async (page) => { const b = page.locator('#dcf-root').locator('.tour button'); if (await b.count()) await b.click(); };
const settled = (page) => page.waitForFunction(() => {
  const z = document.querySelector('#dcf-root').shadowRoot.querySelector('.zm');
  return z && !z.classList.contains('flying') && Number(z.dataset.zoom) >= 11;
}, null, { timeout: 40000 });

try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: Number(process.env.DCF_SCALE) || 1 });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });

  // The front page: nothing searched yet, a few places to try.
  const front = await ctx.newPage();
  watch(front, 'front page');
  await front.goto(`${base}/`);
  const inFront = (sel) => front.locator('#dcf-root').locator(sel);
  await inFront('.examples button').first().waitFor({ timeout: 20000 });
  expect(await inFront('.tour .tcard').count() === 1, 'the tutorial card on a first visit');
  await front.screenshot({ path: join(out, 'web-first-visit.png') });
  await closeTour(front);
  expect(await inFront('.examples button').count() >= 3, 'example places on the front page');
  await front.screenshot({ path: join(out, 'web-front.png') });
  await front.close();

  // A link that carries a ZIP opens on the nearest project.
  const page = await ctx.newPage();
  watch(page, 'site');
  await page.goto(`${base}/?zip=${zip}`);
  const inDrawer = (sel) => page.locator('#dcf-root').locator(sel);
  await inDrawer('.hero h2').waitFor({ timeout: 60000 });
  await closeTour(page);
  await inDrawer('section.who .leaders li').first().waitFor({ timeout: 30000 }).catch(() => problems.push('missing: officials'));
  await settled(page).catch(() => problems.push('missing: the site view zoomed in'));
  await page.waitForTimeout(2500);
  const title = await inDrawer('.hero h2').innerText();
  const tiles = await page.evaluate(() => document.querySelector('#dcf-root').shadowRoot.querySelectorAll('.zm-l img.in').length);
  const photos = await page.evaluate(() => document.querySelector('#dcf-root').shadowRoot.querySelectorAll('.av img').length);
  expect(tiles > 0, 'map tiles');
  expect(photos > 0, 'portraits');
  expect(new URL(page.url()).searchParams.get('zip') === zip, `the address keeps the ZIP (${page.url()})`);
  console.log(`?zip=${zip}: "${title}", ${tiles} tiles, ${photos} portraits`);
  await page.screenshot({ path: join(out, 'web-panel.png') });

  // Details typed beside the search are still there after a reload: they live in this site's storage.
  await inDrawer('.me summary').click();
  await inDrawer('.me [data-me="name"]').fill('Test Writer');
  await inDrawer('.me [data-me="street"]').fill('12 Elm Street');
  await page.reload();
  await inDrawer('.hero h2').waitFor({ timeout: 60000 });
  expect(/Test Writer/.test(await inDrawer('.me .me-name').innerText()), 'details survive a reload');

  // The letter opens signed, and the send link is a mail link the browser hands off, nothing more.
  await inDrawer('section.who .leaders li').first().waitFor({ timeout: 30000 });
  await inDrawer('[data-act="write-top"]').click();
  await inDrawer('textarea.letter').waitFor();
  const letter = await page.evaluate(() => document.querySelector('#dcf-root').shadowRoot.querySelector('textarea.letter').value);
  expect(/Test Writer/.test(letter) && /12 Elm Street/.test(letter), 'the letter is signed');
  const hrefs = await page.evaluate(() => [...document.querySelector('#dcf-root').shadowRoot.querySelectorAll('.composer a[href]')].map((a) => a.getAttribute('href').slice(0, 40)));
  expect(hrefs.some((h) => /^https:\/\/mail\.google\.com\/|^mailto:/.test(h)), 'mail hand-off links');
  await page.keyboard.press('Escape');

  // Another project from the list, then "Copy a link": the link opens on that same project.
  const second = inDrawer('ol.near button[data-pick="1"]');
  if (await second.count()) {
    await second.click();
    await page.waitForFunction((was) => document.querySelector('#dcf-root').shadowRoot.querySelector('.hero h2').textContent !== was, title, { timeout: 30000 });
    const picked = await inDrawer('.hero h2').innerText();
    await inDrawer('[data-act="copy-link"]').click();
    const link = await page.evaluate(() => navigator.clipboard.readText()).catch(() => page.url());
    expect(/[?&]project=/.test(link), `a link to one project (${link})`);
    const shared = await ctx.newPage();
    watch(shared, 'shared link');
    await shared.goto(link);
    await shared.locator('#dcf-root').locator('.hero h2').waitFor({ timeout: 60000 });
    const got = await shared.locator('#dcf-root').locator('.hero h2').innerText();
    expect(got === picked, `the shared link opens the same project ("${got}" for "${picked}")`);
    console.log(`shared link: ${link.replace(base, '')} opens "${got}"`);
    await shared.close();
  } else problems.push('missing: a second project in the list');

  // The about page: translated, with the version and the note for website visitors.
  const about = await ctx.newPage();
  watch(about, 'about page');
  await about.goto(`${base}/about.html`);
  await about.waitForTimeout(500);
  expect(/c\.01/.test(await about.innerText('#release')), 'version on the about page');
  expect(await about.isVisible('#web-note'), 'note for website visitors');
  await about.close();
  await ctx.close();

  // A phone: one column, nothing wider than the screen, the map still there.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const small = await phone.newPage();
  watch(small, 'phone');
  await small.goto(`${base}/?zip=${zip}`);
  const inSmall = (sel) => small.locator('#dcf-root').locator(sel);
  await inSmall('.hero h2').waitFor({ timeout: 60000 });
  await closeTour(small);
  await settled(small).catch(() => problems.push('missing: the site view on a phone'));
  await small.waitForTimeout(2000);
  const wide = await small.evaluate(() => { const r = document.querySelector('#dcf-root').shadowRoot; return Math.max(r.querySelector('.body').scrollWidth - r.querySelector('.body').clientWidth, document.documentElement.scrollWidth - window.innerWidth); });
  expect(wide <= 1, `nothing wider than a phone screen (${wide}px over)`);
  await small.screenshot({ path: join(out, 'web-phone.png') });
  await inSmall('[data-act="write-top"]').click();
  await inSmall('textarea.letter').waitFor();
  await small.screenshot({ path: join(out, 'web-phone-composer.png') });
  await phone.close();
} finally {
  await browser.close();
  server.close();
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`ok: screenshots in ${out}`);
