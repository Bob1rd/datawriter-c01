#!/usr/bin/env node
// Writes research/worklists/<xx>.json: for each state, the counties and places that hold tracker
// records, and what the bundled officials files already cover. Input is a snapshot of the tracker's
// combined layer (research/snapshot/*.json, an array of attribute rows).
//   node tools/make-worklists.mjs research/snapshot/fractracker-2026-11-18.json
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rows = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const UNDECIDED = new Set(['Proposed', 'Pre-proposal', 'Approved/Permitted/Under construction', 'Expanding']);
const norm = (s) => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/\./g, '').replace(/\s+/g, ' ').trim();
const outDir = join(root, 'research', 'worklists');
mkdirSync(outDir, { recursive: true });

const byState = {};
for (const r of rows) (byState[String(r.state).trim()] ||= []).push(r);
for (const [abbr, list] of Object.entries(byState)) {
  const file = join(root, 'extension', 'data', 'leaders', `${abbr.toLowerCase()}.js`);
  const have = existsSync(file) ? await import(pathToFileURL(file).href) : {};
  const haveCounties = Object.keys(have.COUNTIES || {});
  const haveMunis = Object.keys(have.MUNIS || {});
  const counties = {};
  for (const r of list) {
    const c = String(r.county || '').trim() || '(none)';
    const e = (counties[c] ||= { county: c, records: 0, undecided: 0, places: {} });
    e.records++;
    if (UNDECIDED.has(r.status)) e.undecided++;
    const town = String(r.city || '').trim() || '(none)';
    const p = (e.places[town] ||= { place: town, records: 0, undecided: 0, example: '' });
    p.records++;
    if (UNDECIDED.has(r.status)) p.undecided++;
    if (!p.example) p.example = `${r.facility_name}: ${r.address || ''} (${r.lat}, ${r.long})`;
  }
  const out = Object.values(counties).sort((a, b) => b.undecided - a.undecided || b.records - a.records).map((e) => {
    const key = haveCounties.find((k) => [e.county, `${e.county} county`, `${e.county} parish`, `${e.county} borough`, `city of ${e.county}`].map(norm).includes(norm(k))) || '';
    return {
      county: e.county, records: e.records, undecided: e.undecided, bundledAs: key,
      places: Object.values(e.places).sort((a, b) => b.undecided - a.undecided).map((p) => ({ ...p, bundled: !!key && haveMunis.some((k) => norm(k) === norm(`${key}|${p.place}`)) })),
    };
  });
  writeFileSync(join(outDir, `${abbr.toLowerCase()}.json`), JSON.stringify({
    state: abbr, records: list.length, undecided: list.filter((r) => UNDECIDED.has(r.status)).length,
    stateOfficialsBundled: (have.STATE && have.STATE.leaders || []).map((p) => ({ name: p.name, title: p.title, url: p.url || '' })),
    bundledAsOf: have.AS_OF || '', counties: out,
  }, null, 1));
}
console.log(`wrote ${Object.keys(byState).length} worklists to ${outDir}`);
