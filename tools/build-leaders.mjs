#!/usr/bin/env node
// Validates the research files in research/state/ and research/local/ and merges them into
// extension/data/leaders/<xx>.js. The rules and file shapes are in research/README.md.
//   node tools/build-leaders.mjs            validate, then write
//   node tools/build-leaders.mjs --check    validate only
//
// A state's shipped file is the base. A research file replaces the STATE block, and replaces county and
// municipality records key by key, so running this twice changes nothing. Each person whose portrait is in
// extension/data/photos/<xx>.js (collected by tools/build-photos.py) is given its id. States without a
// research file are rewritten only when a portrait id changes.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { photoId } from './photo-id.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const checkOnly = process.argv.includes('--check');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const errors = [];
const review = [];

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isUrl = (v) => typeof v === 'string' && /^https?:\/\/[^\s/]+\.[^\s/]+/i.test(v);
const isEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v);
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const host = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
// The last two labels, or three for ".xx.us" style names: enough to tell whether two addresses share a site.
const site = (h) => { const p = h.split('.'); return p.slice(/\.(us|uk)$/.test(h) && p.length > 2 && p[p.length - 2].length <= 3 ? -3 : -2).join('.'); };
// Never a source for a name, whatever the page says.
const BANNED = /(^|\.)(wikipedia\.org|ballotpedia\.org|facebook\.com|linkedin\.com|x\.com|twitter\.com|instagram\.com|nextdoor\.com|govdelivery\.com|legistorm\.com|votesmart\.org|opensecrets\.org)$/;
const GOV = /\.(gov|mil)$|\.us$|(^|\.)state\.[a-z]{2}\.us$/;
const ROLES = new Set(['governing', 'planning', 'zoning', 'staff']);

// Empty strings, empty lists and nulls say nothing, so they are not shipped.
function prune(v) {
  if (Array.isArray(v)) return v.map(prune).filter((x) => x != null && !(isObj(x) && !Object.keys(x).length));
  if (!isObj(v)) return typeof v === 'string' ? v.trim() : v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    const p = prune(x);
    if (p == null || p === '' || (isObj(p) && !Object.keys(p).length)) continue;
    out[k] = p;
  }
  return out;
}

function checkPerson(p, where, ctx) {
  if (!isObj(p) || typeof p.name !== 'string' || !p.name.trim()) { errors.push(`${where}: a person needs a name`); return; }
  const at = `${where} / ${p.name}`;
  if (/not verified|unknown|vacant|tbd/i.test(p.name)) errors.push(`${at}: a placeholder is not a name; leave the seat out and say so in the note`);
  // A letter is addressed with the name and the title as written, so both must be the real thing.
  if (/^(supervisor|commissioner|council\s?(member|man|woman)?|mayor|judge|chair(man|woman)?|trustee|alder\w*|director)\s/i.test(p.name) || p.name.trim().split(/\s+/).length < 2) errors.push(`${at}: give the full name (a surname alone, or a title in the name, cannot address a letter); leave the person out if it was not read`);
  if (p.title != null && typeof p.title !== 'string') errors.push(`${at}: title must be text`);
  if (typeof p.title === 'string' && /not read|not verified|unknown/i.test(p.title)) errors.push(`${at}: the title holds a research remark; put remarks in the record's note`);
  if (p.email != null && !isEmail(p.email)) errors.push(`${at}: "${p.email}" is not a plain email address`);
  if (p.url != null && !isUrl(p.url)) errors.push(`${at}: url must be a web address`);
  for (const k of ['from', 'until']) if (p[k] != null && !isDate(p[k])) errors.push(`${at}: ${k} must be YYYY-MM-DD`);
  if (p.succeeds != null && (typeof p.succeeds !== 'string' || !p.from)) errors.push(`${at}: succeeds names the outgoing holder and needs a from date`);
  if (p.from && p.until && p.from >= p.until) errors.push(`${at}: from is not before until`);
  if (ctx.needUrl && !p.url) errors.push(`${at}: needs the url of the page that was read`);
  if (p.url) {
    const h = host(p.url);
    if (BANNED.test(h)) errors.push(`${at}: ${h} is not an official source`);
    else if (!GOV.test(h) && !ctx.sites.has(site(h))) review.push(`${at}: source ${h} is not a .gov or .us address and not the record's own site`);
  }
  if (p.email) {
    const h = p.email.split('@')[1].toLowerCase();
    if (!GOV.test(h) && !ctx.sites.has(site(h))) review.push(`${at}: email at ${h} is not on a government domain or the record's own site`);
  }
}

function checkContact(c, where) {
  if (c == null) return;
  if (!isObj(c)) { errors.push(`${where}: contact must be an object`); return; }
  if (c.email != null && c.email !== '' && !isEmail(c.email)) errors.push(`${where}: contact email "${c.email}" is not a plain address`);
  if (c.form != null && c.form !== '' && !isUrl(c.form)) errors.push(`${where}: contact form must be a web address`);
}

function sitesOf(rec) {
  const out = new Set();
  for (const u of [rec.website, rec.leadershipPage, ...(Array.isArray(rec.sources) ? rec.sources : [])]) if (isUrl(u)) out.add(site(host(u)));
  return out;
}

function checkSources(rec, where, named) {
  const sources = Array.isArray(rec.sources) ? rec.sources : [];
  for (const u of sources) {
    if (!isUrl(u)) { errors.push(`${where}: source "${String(u).slice(0, 60)}" is not a web address`); continue; }
    if (BANNED.test(host(u))) errors.push(`${where}: ${host(u)} is not an official source`);
  }
  if (named && !sources.length) errors.push(`${where}: names are given but no sources`);
}

function checkLocal(rec, where, isCounty) {
  if (!isObj(rec)) { errors.push(`${where}: must be an object`); return; }
  const sites = sitesOf(rec);
  const ctx = { sites, needUrl: false };
  let named = 0;
  for (const p of Array.isArray(rec.leaders) ? rec.leaders : []) { checkPerson(p, where, ctx); named++; }
  for (const p of Array.isArray(rec.staff) ? rec.staff : []) { checkPerson(p, `${where} / staff`, ctx); named++; }
  for (const b of Array.isArray(rec.bodies) ? rec.bodies : []) {
    if (!isObj(b) || !b.name) { errors.push(`${where}: a board needs a name`); continue; }
    if (!ROLES.has(b.role)) errors.push(`${where} / ${b.name}: role must be governing, planning, zoning or staff`);
    if (b.url != null && b.url !== '' && !isUrl(b.url)) errors.push(`${where} / ${b.name}: url must be a web address`);
    checkContact(b, `${where} / ${b.name}`);
    for (const p of Array.isArray(b.members) ? b.members : []) { checkPerson(p, `${where} / ${b.name}`, ctx); named++; }
  }
  checkContact(rec.contact, where);
  checkSources(rec, where, named > 0);
  if (rec.confidence != null && !['high', 'medium', 'low'].includes(rec.confidence)) errors.push(`${where}: confidence must be high, medium or low`);
  if (rec.website != null && rec.website !== '' && !isUrl(rec.website)) errors.push(`${where}: website must be a web address`);
  if (isCounty && named && !(Array.isArray(rec.leaders) && rec.leaders.length) && !(Array.isArray(rec.bodies) && rec.bodies.some((b) => b.role === 'governing'))) review.push(`${where}: no governing body listed`);
}

function readDir(dir) {
  const full = join(root, 'research', dir);
  if (!existsSync(full)) return [];
  return readdirSync(full).filter((f) => f.endsWith('.json')).sort().map((f) => {
    // The brief's template has empty fields ("email": ""); they mean "not published" and are dropped before checking.
    try { return { file: `research/${dir}/${f}`, data: prune(JSON.parse(readFileSync(join(full, f), 'utf8'))) }; } catch (err) { errors.push(`research/${dir}/${f}: not valid JSON (${err.message})`); return null; }
  }).filter(Boolean);
}

// ---------- read and validate ----------

const byState = {}; // abbr -> { STATE, counties, munis, checked }
const slot = (abbr) => (byState[abbr] ||= { STATE: null, counties: {}, munis: {}, checked: '' });
for (const { file, data } of readDir('state')) {
  const abbr = String(data.state || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(abbr)) { errors.push(`${file}: "state" must be a postal code`); continue; }
  if (!isObj(data.STATE) || !Array.isArray(data.STATE.leaders)) { errors.push(`${file}: needs STATE.leaders`); continue; }
  const sites = new Set((Array.isArray(data.sources) ? data.sources : []).filter(isUrl).map((u) => site(host(u))));
  for (const p of data.STATE.leaders) checkPerson(p, `${file}`, { sites, needUrl: true });
  checkContact(data.STATE.contact, file);
  checkSources(data, file, data.STATE.leaders.length > 0);
  if (data.registry && data.registry.directory && !(Array.isArray(data.registry.directory) && isUrl(data.registry.directory[0]))) errors.push(`${file}: registry.directory must be [url, label]`);
  const s = slot(abbr);
  s.STATE = data.STATE;
  if (String(data.checked || '') > s.checked) s.checked = String(data.checked);
}
for (const { file, data } of readDir('local')) {
  const abbr = String(data.state || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(abbr)) { errors.push(`${file}: "state" must be a postal code`); continue; }
  const s = slot(abbr);
  for (const [key, rec] of Object.entries(isObj(data.counties) ? data.counties : {})) {
    if (!key.trim() || key.includes('|')) errors.push(`${file}: county key "${key}" is not a county name`);
    checkLocal(rec, `${file} / ${key}`, true);
    s.counties[key] = { ...rec, checked: rec.checked || data.checked || '' };
  }
  for (const [key, rec] of Object.entries(isObj(data.munis) ? data.munis : {})) {
    if (!/^[^|]+\|[^|]+$/.test(key)) errors.push(`${file}: municipality key "${key}" must be "County|Place"`);
    checkLocal(rec, `${file} / ${key}`, false);
    s.munis[key] = { ...rec, checked: rec.checked || data.checked || '' };
  }
  if (String(data.checked || '') > s.checked) s.checked = String(data.checked);
}

// One line per record and address, however many people share it.
if (review.length) {
  const groups = new Map();
  for (const line of review) {
    const m = line.match(/^(.*?)(?: \/ [^/]+)?: ((?:source|email at) \S+ .*)$/) || [null, line, ''];
    const where = line.replace(/ \/ [^/:]+: (source|email at) .*$/, '');
    const what = (line.match(/: ((?:source|email at) \S+)/) || [null, line])[1];
    const key = `${where}: ${what}`;
    groups.set(key, (groups.get(key) || 0) + 1);
  }
  console.log(`To review by hand: addresses that are not .gov or .us and not the record's own site (${groups.size}):\n  ${[...groups].map(([k, n]) => `${k}${n > 1 ? ` (${n} people)` : ''}`).join('\n  ')}\n`);
}
if (errors.length) { console.error(`Errors (${errors.length}):\n  ${errors.join('\n  ')}`); process.exit(1); }
if (checkOnly) { console.log(`ok: ${Object.keys(byState).length} states with research files`); process.exit(0); }

// ---------- merge and write ----------

const leadersDir = join(root, 'extension', 'data', 'leaders');
const photosDir = join(root, 'extension', 'data', 'photos');
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);

// Gives each person the id of their portrait, if one is on file, and drops ids that point at nothing.
function attachPhotos(abbr, STATE, COUNTIES, MUNIS) {
  const file = join(photosDir, `${abbr.toLowerCase()}.js`);
  const ids = new Set(existsSync(file) ? [...readFileSync(file, 'utf8').matchAll(/^"([^"]+)":"data:image\//gm)].map((m) => m[1]) : []);
  let changed = 0;
  const set = (p, scope) => {
    if (!p || !p.name) return;
    const id = photoId(abbr, scope, p.name);
    const want = p.photo && ids.has(p.photo) ? p.photo : ids.has(id) ? id : '';
    if ((p.photo || '') === want) return;
    if (want) p.photo = want; else delete p.photo;
    changed += 1;
  };
  for (const p of list(STATE.leaders)) set(p, 'state');
  const walk = (rec, scope) => {
    for (const p of list(rec.leaders)) set(p, scope);
    for (const b of list(rec.bodies)) for (const p of list(b.members)) set(p, scope);
    for (const p of list(rec.staff)) set(p, scope);
  };
  for (const [k, rec] of Object.entries(COUNTIES)) walk(rec, k);
  for (const [k, rec] of Object.entries(MUNIS)) walk(rec, k.split('|').pop());
  return changed;
}

function writeLeaders(file, asOf, STATE, COUNTIES, MUNIS) {
  writeFileSync(file, [
    '// Officials who shape data center decisions in one state. Built by tools/build-leaders.mjs from the',
    '// research files in research/ (rules in research/README.md) over the file shipped before. Do not edit by',
    '// hand. People may carry from/until dates; confidence below high means a name or title could not be',
    '// confirmed. Photo values are ids into data/photos/<xx>.js.',
    `export const AS_OF = ${JSON.stringify(asOf)};`,
    `export const STATE = ${JSON.stringify(STATE)};`,
    `export const COUNTIES = ${JSON.stringify(COUNTIES)};`,
    `export const MUNIS = ${JSON.stringify(MUNIS)};`,
    '',
  ].join('\n'));
}

const summary = [];
for (const abbr of Object.keys(byState).sort()) {
  const r = byState[abbr];
  const file = join(leadersDir, `${abbr.toLowerCase()}.js`);
  // The query string makes Node read the file afresh rather than reuse an earlier import.
  const base = existsSync(file) ? await import(`${pathToFileURL(file).href}?t=${Date.now()}`) : {};
  let STATE = base.STATE || { leaders: [] };
  if (r.STATE) {
    const photos = new Map((STATE.leaders || []).filter((p) => p.photo).map((p) => [norm(p.name), p.photo]));
    STATE = prune(r.STATE);
    for (const p of STATE.leaders) { const id = photos.get(norm(p.name)); if (id && !p.photo) p.photo = id; }
    if (r.checked) STATE.checked = r.checked;
  }
  const COUNTIES = { ...(base.COUNTIES || {}) };
  for (const [k, v] of Object.entries(r.counties)) COUNTIES[k] = prune(v);
  const MUNIS = { ...(base.MUNIS || {}) };
  for (const [k, v] of Object.entries(r.munis)) MUNIS[k] = prune(v);
  const d = r.checked && isDate(r.checked) ? new Date(`${r.checked}T12:00:00Z`) : new Date();
  const asOf = `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  attachPhotos(abbr, STATE, COUNTIES, MUNIS);
  writeLeaders(file, asOf, STATE, COUNTIES, MUNIS);
  summary.push(`${abbr}: ${STATE.leaders.length} state, ${Object.keys(COUNTIES).length} counties (${Object.keys(r.counties).length} from research), ${Object.keys(MUNIS).length} municipalities (${Object.keys(r.munis).length} from research)`);
}
// States with no research file keep their shipped records; only portrait ids are brought up to date.
for (const f of readdirSync(leadersDir).filter((x) => /^[a-z]{2}\.js$/.test(x))) {
  const abbr = f.slice(0, 2).toUpperCase();
  if (byState[abbr]) continue;
  const file = join(leadersDir, f);
  const base = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
  const [STATE, COUNTIES, MUNIS] = [base.STATE || { leaders: [] }, base.COUNTIES || {}, base.MUNIS || {}].map((x) => JSON.parse(JSON.stringify(x)));
  if (attachPhotos(abbr, STATE, COUNTIES, MUNIS)) writeLeaders(file, base.AS_OF, STATE, COUNTIES, MUNIS);
}
console.log(`wrote ${summary.length} officials files:\n  ${summary.join('\n  ')}`);
