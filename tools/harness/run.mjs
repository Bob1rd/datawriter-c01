#!/usr/bin/env node
// Renders the panel in headless Chromium against a stand-in for the tracker's data service and writes
// screenshots to tools/harness/out/. Fails on any page error, console error or missing piece.
// Needs Playwright with Chromium installed.
//   node tools/harness/run.mjs
//   HARNESS_PRINT=1 node tools/harness/run.mjs    also prints the letters it checks
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
// Resolved with require() so a globally installed Playwright (NODE_PATH) works as well as a local one.
const { chromium } = createRequire(import.meta.url)('playwright');

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const out = join(here, 'out');
const fixture = JSON.parse(readFileSync(join(here, 'fixture.json'), 'utf8'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    const path = normalize(url.pathname === '/' ? '/tools/harness/index.html' : url.pathname);
    if (path.includes('..')) throw new Error('outside the repository');
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
await mkdir(out, { recursive: true });

const problems = [];
const expect = (cond, what) => { if (!cond) problems.push(`missing: ${what}`); };
const browser = await chromium.launch();

// The tracker's feature service, answered from fixture.json. Every request is counted, so the test can
// check that the panel asks for nothing else.
async function newPage(viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const asked = [];
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/arcgisonline|net::ERR|Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`); });
  // Esri imagery is not the point here; answer with an empty image so nothing waits on the network.
  await page.route(/server\.arcgisonline\.com/, (route) => route.fulfill({ status: 204 }));
  await page.route(/services\.arcgis\.com/, (route) => {
    const u = new URL(route.request().url());
    asked.push(u.pathname.replace(/^.*\/rest\/services\//, ''));
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (/DataCenterMoratoriums\/FeatureServer\/query$/.test(u.pathname)) {
      // The stand-in rules cover the Vineland site only; every other point has none.
      const [, lat] = (u.searchParams.get('geometry') || '').split(',').map(Number);
      return json(Math.abs(lat - 39.43) < 0.05 ? fixture.rules : { layers: [] });
    }
    if (/data_centers_wins_v2/.test(u.pathname)) return json({ features: fixture.wins.map((attributes) => ({ attributes })) });
    if (/data_centers_v4_agol_all/.test(u.pathname)) {
      const where = u.searchParams.get('where') || '';
      const m = where.match(/^facility_id='(.+)'$/);
      const rows = m ? fixture.rows.filter((r) => String(r.facility_id) === m[1]).map((r) => ({ OBJECTID: r.OBJECTID + 5000 })) : fixture.rows;
      return json({ features: rows.map((attributes) => ({ attributes })) });
    }
    return route.fulfill({ status: 404, body: 'not in the fixture' });
  });
  // Anything else that leaves the page is a bug: the panel may contact the tracker, Esri imagery and nothing more.
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !/services\.arcgis\.com|server\.arcgisonline\.com|^data:/.test(u)) problems.push(`unexpected request: ${u}`); });
  return { page, asked };
}

// ---------- 1. the panel as its own page ----------
{
  const { page, asked } = await newPage({ width: 1280, height: 900 });
  await page.goto(`${base}/tools/harness/solo.html`);
  await page.waitForFunction(() => typeof window.__dcfSearch === 'function');
  const inDrawer = (sel) => page.locator('#dcf-root').locator(sel);
  await inDrawer('.tour button').click(); // the first-open tutorial card
  await page.evaluate(() => window.__dcfSearch('08360')); // Vineland, NJ
  await inDrawer('.hero h2').waitFor({ timeout: 15000 });
  await inDrawer('.leaders li').first().waitFor({ timeout: 15000 });
  await inDrawer('ul.rules li').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200); // count-up animation and portraits
  const text = await inDrawer('.body').innerText();
  expect(text.includes('DataOne/ Nebius Data Center'), 'project title');
  expect(/Approved or under construction/i.test(text), 'stage label');
  expect(text.includes('Cumberland County'), 'county tier');
  expect(/Start here/.test(text), 'Start here box');
  // The redesign's fixtures: the headline strip, the zoom view with its ladder, and the three columns.
  const parts = await page.evaluate(() => {
    const r = document.querySelector('#dcf-root').shadowRoot;
    return { kpis: r.querySelectorAll('.kpis .kpi').length, stops: r.querySelectorAll('.zm-ladder button[data-stop]').length, cols: r.querySelectorAll('.bench .col').length, site: !!r.querySelector('.zm-over .zm-site') };
  });
  expect(parts.kpis >= 2, `headline figures (${parts.kpis})`);
  expect(parts.stops >= 3 && parts.site, `zoom view with its ladder (${parts.stops} stops)`);
  expect(parts.cols === 3, 'three workbench columns');
  expect(/could instead/.test(text), 'comparison decks');
  expect(/Sign the petition/.test(text), 'petition button');
  expect(/Community pushback reported/.test(text), 'pushback chip');
  expect(/In effect/.test(text) && /Moratorium/.test(text), 'rule in effect');
  expect(/Victories near you/i.test(text), 'victories list');
  expect(/FracTracker Alliance/.test(text), 'credit to the publisher');
  expect(!/trackdatacenters/i.test(text), 'no mention of the other tracker');
  const petition = await inDrawer('.action a.btn.primary').getAttribute('href');
  expect(/^https:\/\/www\.change\.org\//.test(petition || ''), 'petition link');
  const mapLink = await inDrawer('a[data-map-link]').getAttribute('href');
  expect(/experience\.arcgis\.com\/experience\/5a4d072ad01449bba5698a80103fb909#data_s=id%3AdataSource_11-/.test(mapLink || ''), 'link to the project on the tracker map');
  expect(new RegExp(`%3A${fixture.rows.find((r) => r.facility_id === '364').OBJECTID + 5000}$`).test(mapLink || ''), 'map link uses the fresh record number');
  await page.screenshot({ path: join(out, 'solo-en.png') });
  await inDrawer('.action').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(out, 'solo-action.png') });

  // The letter for an approved project: an objection, with the rule and the petition on record.
  await inDrawer('[data-act="write-top"]').click();
  await inDrawer('textarea.letter').waitFor();
  let letter = await inDrawer('textarea.letter').inputValue();
  if (process.env.HARNESS_PRINT) console.log(`---- letter (approved) ----\n${letter}\n`);
  expect(/^Dear /m.test(letter), 'salutation');
  expect(/to object to DataOne\/ Nebius Data Center/.test(letter), 'objection voice for an approved project');
  expect(/Cumberland County has a moratorium on data centers in effect since Sep 15, 2026\. I ask that it be upheld/.test(letter), 'rule cited in the letter');
  expect(/a public petition against it is circulating/.test(letter), 'petition named in the letter');
  expect(/I urge you to:/.test(letter), 'asks list');
  expect(/Sincerely,/.test(letter), 'sign-off');
  const toneText = await inDrawer('.composer').innerText();
  expect(/Object/.test(toneText), 'tone caption follows the stage');
  await page.screenshot({ path: join(out, 'composer-approved.png') });

  // Language switch: the shell, the result and the composer are redrawn in place.
  for (const lang of ['es', 'zh_CN']) {
    await inDrawer('select.lang').selectOption(lang);
    await page.waitForTimeout(600);
    const title = await inDrawer('.composer .ctop .t').innerText();
    expect(title && !/Write to/.test(title), `composer title translated to ${lang}`);
    expect((await inDrawer('.translated .tx').count()) === 1, `translated copy shown in ${lang}`);
    expect(/to object to/.test(await inDrawer('textarea.letter').inputValue()), `letter stays English in ${lang}`);
    await page.screenshot({ path: join(out, `composer-${lang}.png`) });
  }
  await inDrawer('.composer .x').click();
  await page.screenshot({ path: join(out, 'solo-zh_CN.png') });
  await inDrawer('select.lang').selectOption('en');

  // A suspended project, found by name: recorded as a victory, and the letter welcomes the pause.
  await page.evaluate(() => window.__dcfSearch('Starwood Digital Ventures'));
  await page.waitForFunction(() => /Starwood/.test(document.querySelector('#dcf-root').shadowRoot.querySelector('.hero h2')?.textContent || ''), null, { timeout: 15000 });
  await page.waitForTimeout(800);
  const won = await inDrawer('.body').innerText();
  expect(/Recorded as a victory/i.test(won) && /Community victory/.test(won), 'victory banner');
  expect(await page.evaluate(() => !!document.querySelector('#dcf-root').shadowRoot.querySelector('.victory .v-badge svg')), 'victory medal');
  expect(/Suspended/.test(won), 'suspended stage');
  await page.screenshot({ path: join(out, 'solo-victory.png') });
  const writeBtn = inDrawer('[data-act="write-top"]');
  if (await writeBtn.count()) {
    await writeBtn.click();
    await inDrawer('textarea.letter').waitFor();
    letter = await inDrawer('textarea.letter').inputValue();
    if (process.env.HARNESS_PRINT) console.log(`---- letter (suspended) ----\n${letter}\n`);
    expect(/to welcome the suspension of Starwood Digital Ventures/.test(letter), 'letter welcomes the pause');
    expect(/does not return on the same terms/.test(letter), 'asks that it not return');
    expect(!/moratorium on data centers in effect/.test(letter), 'no rule cited where the tracker records none');
    await page.screenshot({ path: join(out, 'composer-suspended.png') });
    await inDrawer('.composer .x').click();
  } else problems.push('missing: officials to write to for the suspended project');
  expect(asked.every((p) => /^(data_centers_v4_agol_all|data_centers_wins_v2|DataCenterMoratoriums)\//.test(p)), 'only the three tracker layers are read');
  await page.close();
}

// ---------- 2. the drawer on a host page ----------
{
  const { page } = await newPage({ width: 1280, height: 900 });
  await page.goto(`${base}/tools/harness/index.html`);
  await page.waitForFunction(() => typeof window.__dcfSearch === 'function');
  const inDrawer = (sel) => page.locator('#dcf-root').locator(sel);
  await page.evaluate(() => window.__dcfSearch('08360'));
  await inDrawer('.hero h2').waitFor({ timeout: 15000 });
  await page.screenshot({ path: join(out, 'drawer-tour.png') });
  await inDrawer('.tour button').click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(out, 'drawer-en.png') });
  // The page address names a record selected on the tracker's map: the drawer follows it.
  const quincy = fixture.rows.find((r) => /QTS/.test(r.facility_name));
  await page.evaluate((oid) => { location.hash = `data_s=${encodeURIComponent(`id:dataSource_11-x-layer-35-y-layer-34:${oid}`)}`; }, quincy.OBJECTID);
  await page.waitForFunction(() => /QTS/.test(document.querySelector('#dcf-root').shadowRoot.querySelector('.hero h2')?.textContent || ''), null, { timeout: 15000 }).catch(() => problems.push('missing: drawer follows the record selected on the page'));
  // Dark theme follows the page's data-theme attribute.
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, 'drawer-dark.png') });
  await page.close();
}

await browser.close();
server.close();
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`ok: screenshots in ${out}`);
