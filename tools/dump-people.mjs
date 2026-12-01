// Prints every person in extension/data/leaders/*.js as JSON, with the portrait id they would carry and the
// pages their portrait may be read from. Used by tools/build-photos.py.
//
//   node tools/dump-people.mjs > people.json
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { photoId } from './photo-id.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'extension', 'data', 'leaders');
const out = [];
for (const f of readdirSync(dir).filter((x) => /^[a-z]{2}\.js$/.test(x)).sort()) {
  const st = f.slice(0, 2);
  const m = await import(pathToFileURL(join(dir, f)).href);
  const add = (p, scope, record, body, pages) => {
    if (!p || !p.name) return;
    out.push({
      state: st, scope, record, body: body || '', name: p.name, title: p.title || '',
      id: photoId(st, scope, p.name), photo: p.photo || '', from: p.from || '', until: p.until || '',
      pages: [...new Set(pages.filter((u) => /^https?:\/\//.test(u || '')))],
    });
  };
  // After a person's own page come the other official pages read for the same record. A portrait is taken
  // only from an image the page ties to the person's name, so a page about someone else yields nothing.
  const stateFile = join(root, 'research', 'state', `${st}.json`);
  const stateSources = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')).sources || [] : [];
  for (const p of (m.STATE && m.STATE.leaders) || []) add(p, 'state', 'STATE', '', [p.url, ...stateSources]);
  const walk = (key, rec, scope) => {
    const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);
    const more = list(rec.sources).slice(0, 12);
    for (const p of list(rec.leaders)) add(p, scope, key, rec.governmentType || '', [p.url, rec.leadershipPage, ...more]);
    for (const b of list(rec.bodies)) for (const p of list(b.members)) add(p, scope, key, b.name || '', [p.url, b.url, b.role === 'governing' ? rec.leadershipPage : '', ...more]);
    for (const p of list(rec.staff)) add(p, scope, key, 'staff', [p.url, ...more]);
  };
  for (const [k, rec] of Object.entries(m.COUNTIES || {})) walk(k, rec, k);
  for (const [k, rec] of Object.entries(m.MUNIS || {})) walk(k, rec, k.split('|').pop());
}
process.stdout.write(JSON.stringify(out));
