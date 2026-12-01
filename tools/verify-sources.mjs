#!/usr/bin/env node
// Re-reads the page each researched official cites and checks that the person's surname is on it.
// A second pair of eyes on research/: it catches a wrong page, a typo and a name that has left the page.
// It proves nothing about a page it cannot read (many government sites refuse scripted requests).
//   node tools/verify-sources.mjs                 every file in research/state and research/local
//   node tools/verify-sources.mjs research/local/va-1.json
// Prints the names that were not found. A run over every file also writes research/verify-report.json.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const files = args.length ? args : ['state', 'local'].flatMap((d) => {
  const dir = join(root, 'research', d);
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => join(dir, f)) : [];
});

// Each person with the page to check: their own url, else the board's, else the record's leadership page.
const people = [];
// `others` are the record's remaining sources, tried when the name is not on the first page (a roster PDF, say).
const add = (file, where, p, fallback, others = []) => { if (p && p.name) people.push({ file: relative(root, file), where, name: p.name, title: p.title || '', url: p.url || fallback || '', others }); };
for (const file of files) {
  const d = JSON.parse(readFileSync(file, 'utf8'));
  for (const p of (d.STATE && d.STATE.leaders) || []) add(file, 'state', p, '', d.sources || []);
  for (const group of [d.counties || {}, d.munis || {}]) {
    for (const [key, rec] of Object.entries(group)) {
      const page = rec.leadershipPage || rec.website || '';
      const others = rec.sources || [];
      for (const p of rec.leaders || []) add(file, key, p, page, others);
      for (const p of rec.staff || []) add(file, `${key} / staff`, p, page, others);
      for (const b of rec.bodies || []) for (const p of b.members || []) add(file, `${key} / ${b.name}`, p, b.url || page, others);
    }
  }
}

const plain = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;|&apos;/g, "'").replace(/\s+/g, ' ');
// Accents are dropped and the curly apostrophe made straight, so "O’Connell" matches "O'Connell".
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘`]|&#0?39;|&rsquo;/g, "'").toLowerCase();
const SUFFIX = /^(jr|sr|ii|iii|iv|esq|aicp|cza|ctm|pe|phd|md|cpa|mpa)\.?$/i;
const surname = (name) => { const w = name.replace(/["“”(].*?["“”)]/g, ' ').replace(/,/g, ' ').split(/\s+/).filter((x) => x && !SUFFIX.test(x)); return w[w.length - 1] || name; };

// Node's fetch ignores HTTPS_PROXY. Behind a proxy the page is read with curl, which honours it.
const AGENT = 'Mozilla/5.0 (X11; Linux x86_64) officials-research-check';
async function getText(url) {
  // A PDF is read with pdftotext (from poppler) when it is installed; without it the PDF counts as unread.
  // Not every PDF link ends in .pdf, so the file itself is checked: one that starts with "%PDF" is read
  // with pdftotext.
  const PDF = 'f=$(mktemp); trap "rm -f $f" EXIT; curl -sSL --compressed --fail -m 60 -A "$0" -o "$f" "$1" || exit 1; if head -c 5 "$f" | grep -q "%PDF"; then pdftotext "$f" -; else cat "$f"; fi';
  if (/\.pdf($|\?)/i.test(url) || process.env.HTTPS_PROXY || process.env.https_proxy) {
    const { stdout } = await run('sh', ['-c', PDF, AGENT, url], { maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  }
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30000), headers: { 'user-agent': AGENT, accept: 'text/html,*/*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const pages = new Map();
async function read(url) {
  if (pages.has(url)) return pages.get(url);
  const job = (async () => {
    try {
      const text = fold(plain(await getText(url)));
      // A bot check answers with a short page of its own. That is a refusal, not a roster without the name.
      if (text.length < 3000 && /captcha|think that you are a bot|access denied|request blocked|just a moment|verify you are human/.test(text)) return { ok: false, why: 'the site answered with a bot check' };
      return text.length < 400 ? { ok: false, why: 'page has no readable text (built by script?)' } : { ok: true, text };
    } catch (err) { return { ok: false, why: String(err && err.name === 'TimeoutError' ? 'timed out' : (err && err.cause && err.cause.code) || (err && err.stderr && String(err.stderr).trim()) || (err && err.message) || err).replace(/^curl: \(\d+\) /, '').slice(0, 80) }; }
  })();
  pages.set(url, job);
  return job;
}

const out = { checked: new Date().toISOString().slice(0, 10), found: 0, notFound: [], unread: {}, noUrl: 0 };
let next = 0;
async function worker() {
  while (next < people.length) {
    const p = people[next++];
    if (!p.url) { out.noUrl++; continue; }
    const page = await read(p.url);
    if (!page.ok) { (out.unread[p.url] ||= { why: page.why, people: 0 }).people++; continue; }
    const want = fold(surname(p.name));
    let found = page.text.includes(want);
    for (const u of found ? [] : p.others.filter((x) => x !== p.url)) {
      const other = await read(u);
      if (other.ok && other.text.includes(want)) { found = true; break; }
    }
    if (found) out.found++;
    else out.notFound.push({ file: p.file, where: p.where, name: p.name, title: p.title, url: p.url });
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
// The report on disk is the full check. A run on chosen files only prints.
if (!args.length) writeFileSync(join(root, 'research', 'verify-report.json'), `${JSON.stringify(out, null, 1)}\n`);
const unreadPeople = Object.values(out.unread).reduce((n, v) => n + v.people, 0);
console.log(`${people.length} people in ${files.length} files: ${out.found} found on the page they cite, ${out.notFound.length} not found, ${unreadPeople} on ${Object.keys(out.unread).length} pages that could not be read, ${out.noUrl} with no page given.`);
for (const p of out.notFound) console.log(`  not found: ${p.name} (${p.title}) [${p.file} / ${p.where}] ${p.url}`);
