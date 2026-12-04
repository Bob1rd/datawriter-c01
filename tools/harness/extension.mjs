#!/usr/bin/env node
// Loads the unpacked extension itself in Chromium and drives it the way a person would: the toolbar
// popup takes a ZIP code, the background worker opens the panel page, the panel reads the tracker.
// It uses the tracker's live service. Screenshots go to tools/harness/out/.
//   node tools/harness/extension.mjs [zip]        default 08360 (Vineland, New Jersey)
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const zip = /^\d{5}$/.test(process.argv[2] || '') ? process.argv[2] : '08360';
const here = dirname(fileURLToPath(import.meta.url));
// DCF_EXT points the run at another copy of the extension, such as the unzipped demo.
const ext = process.env.DCF_EXT || join(here, '..', '..', 'extension');
const out = join(here, 'out');
await mkdir(out, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), 'dcf-ext-'));
const problems = [];
const expect = (cond, what) => { if (!cond) problems.push(`missing: ${what}`); };

// Extensions need a persistent profile, and the new headless mode.
const context = await chromium.launchPersistentContext(profile, {
  headless: false,
  args: ['--headless=new', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: Number(process.env.DCF_SCALE) || 1, // DCF_SCALE=2 for screenshots a person will look at
});
try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 20000 });
  const id = new URL(worker.url()).host;
  console.log(`extension loaded: ${id}`);

  // The popup: type a ZIP, press Find. The background worker opens the panel page.
  const popup = await context.newPage();
  popup.on('pageerror', (e) => problems.push(`popup error: ${e.message}`));
  await popup.goto(`chrome-extension://${id}/popup.html`);
  await popup.waitForSelector('#zip');
  await popup.screenshot({ path: join(out, 'ext-popup.png') });
  expect(/Datawriter c\.01/.test(await popup.innerText('header')), 'popup brand');
  // Personal details can be entered here, before the first search. They are kept for the letters.
  await popup.click('#me summary');
  await popup.fill('#me [data-me="name"]', 'Test Writer');
  const opened = context.waitForEvent('page', { timeout: 20000 });
  await popup.fill('#zip', zip);
  await popup.press('#zip', 'Enter');
  const panel = await opened;
  panel.on('pageerror', (e) => problems.push(`panel error: ${e.message}`));
  await panel.waitForLoadState('domcontentloaded');
  expect(panel.url() === `chrome-extension://${id}/app.html`, `panel page opened (${panel.url()})`);

  const inDrawer = (sel) => panel.locator('#dcf-root').locator(sel);
  await inDrawer('.hero h2').waitFor({ timeout: 60000 });
  const tour = inDrawer('.tour button');
  if (await tour.count()) await tour.click();
  await inDrawer('section.who .leaders li').first().waitFor({ timeout: 30000 }).catch(() => problems.push('missing: officials'));
  // The site view flies in from the ZIP to the project and ends on satellite imagery.
  const zoomed = await panel.waitForFunction(() => {
    const z = document.querySelector('#dcf-root').shadowRoot.querySelector('.zm');
    return z && !z.classList.contains('flying') && Number(z.dataset.zoom) >= 12 ? `${z.dataset.zoom} ${z.dataset.layer}` : false;
  }, null, { timeout: 30000 }).then((h) => h.jsonValue(), () => '');
  expect(zoomed, 'the site view zoomed in on the project');
  await panel.waitForTimeout(2500);
  const tiles = await panel.evaluate(() => document.querySelector('#dcf-root').shadowRoot.querySelectorAll('.zm-l img.in').length);
  expect(tiles > 0, 'map tiles loaded');
  console.log(`site view: zoom ${zoomed}, ${tiles} tiles`);
  const title = await inDrawer('.hero h2').innerText();
  const text = await inDrawer('.body').innerText();
  const stage = await inDrawer('.hero [class*="chip ph-"]').first().innerText().catch(() => '');
  const petition = await inDrawer('.actions a.btn.primary').count();
  console.log(`ZIP ${zip}: nearest is "${title}"${stage ? ` (${stage})` : ''}${petition ? ', petition on file' : ''}`);
  expect(/FracTracker Alliance/.test(text), 'credit to the publisher');
  expect(/Local rules on data centers/i.test(text), 'local rules block');
  // Portraits and officials come from modules inside the extension.
  const photos = await panel.evaluate(() => [...document.querySelector('#dcf-root').shadowRoot.querySelectorAll('.av')].filter((a) => a.style.backgroundImage || a.querySelector('img')).length);
  console.log(`portraits shown: ${photos}`);
  await panel.screenshot({ path: join(out, 'ext-panel.png') });

  // "Your details" beside the search shows the name typed in the popup, and takes the rest.
  expect(/Test Writer/.test(await inDrawer('.me .me-name').innerText()), 'name from the popup beside the search');
  await inDrawer('.me summary').click();
  await inDrawer('.me [data-me="street"]').fill('12 Elm Street');
  await inDrawer('.me summary').click();
  const facts = await inDrawer('section.dyk p').innerText();
  console.log(`did you know: ${facts.slice(0, 110)}…`);
  const deck = await panel.evaluate(() => [...document.querySelector('#dcf-root').shadowRoot.querySelectorAll('.alt li')].map((li) => li.textContent.trim()));
  console.log(`comparisons: ${deck.slice(0, 4).join(' | ')}`);

  // The blocks worth celebrating: local action and the victories nearby.
  for (const [sel, file] of [['section.wins', 'ext-wins.png'], ['section.action', 'ext-action.png']]) {
    const block = inDrawer(sel);
    if (await block.count()) await block.first().screenshot({ path: join(out, file) });
  }
  expect(Number((await inDrawer('.w-score .w-n').innerText().catch(() => '0')).replace(/\D/g, '')) > 0, 'count of victories');

  // The composer opens and the send link is a mail link the browser hands off, nothing more.
  const write = inDrawer('[data-act="write-top"]');
  if (await write.count()) {
    await write.click();
    await inDrawer('textarea.letter').waitFor();
    const signed = await panel.evaluate(() => { const r = document.querySelector('#dcf-root').shadowRoot; return { name: r.querySelector('.composer [data-you="name"]').value, street: r.querySelector('.composer [data-you="street"]').value, letter: r.querySelector('textarea.letter').value }; });
    expect(signed.name === 'Test Writer' && signed.street === '12 Elm Street', `details entered while searching reach the composer (${signed.name}, ${signed.street})`);
    expect(/Test Writer/.test(signed.letter) && /12 Elm Street/.test(signed.letter), 'the letter is signed with them');
    const hrefs = await panel.evaluate(() => [...document.querySelector('#dcf-root').shadowRoot.querySelectorAll('.composer a[href]')].map((a) => a.getAttribute('href').slice(0, 40)));
    expect(hrefs.some((h) => /^https:\/\/mail\.google\.com\/|^mailto:/.test(h)), 'mail hand-off links');
    // The composer docks beside the results; the site view must still fill its frame after the reflow.
    await panel.waitForTimeout(1500);
    const fit = await panel.evaluate(() => { const r = document.querySelector('#dcf-root').shadowRoot; return Math.abs(r.querySelector('.zm-view').clientWidth - r.querySelector('.pic .frame').clientWidth); });
    expect(fit <= 1, `site view fills its frame beside the composer (off by ${fit}px)`);
    await panel.screenshot({ path: join(out, 'ext-composer.png') });
  } else problems.push('missing: write button');

  // The about page.
  const about = await context.newPage();
  await about.goto(`chrome-extension://${id}/about.html`);
  await about.waitForTimeout(500);
  expect(/FracTracker Alliance/.test(await about.innerText('main')), 'about page credits the publisher');
  expect(/c\.01/.test(await about.innerText('#release')), 'about page shows the version from the manifest');
  expect(!(await about.isVisible('#web-note')), 'no website note inside the extension');
  await about.screenshot({ path: join(out, 'ext-about.png'), fullPage: true });
} finally {
  await context.close();
  await rm(profile, { recursive: true, force: true });
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`ok: screenshots in ${out}`);
