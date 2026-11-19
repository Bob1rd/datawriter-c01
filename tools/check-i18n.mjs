#!/usr/bin/env node
// Finds catalog keys the code names that en.json does not have, and lists keys no source file names.
// Keys built at run time (`finder.stage_${key}_label`) cannot be seen here, so the second list is a hint only.
//   node tools/check-i18n.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const en = JSON.parse(readFileSync(join(root, 'tools', 'i18n', 'en.json'), 'utf8'));
const ext = join(root, 'extension');
const files = readdirSync(ext).filter((f) => /\.(js|html|json)$/.test(f) && f !== 'i18n.js' && f !== 'states.js');
const text = files.map((f) => readFileSync(join(ext, f), 'utf8')).join('\n');
// Only quoted names count: `letter.subject` in code is a property, 'letter.subject_oppose' is a key.
const named = new Set((text.match(/['"`](?:manifest|popup_html|popup|panel|finder|letter|perspectives|about)\.[a-z0-9_]+['"`]/g) || []).map((s) => s.slice(1, -1)));
const prefixes = (text.match(/[`'"](?:panel|finder|letter|perspectives)\.[a-z0-9_]*\$\{/g) || []).map((s) => s.slice(1, -2));
// A quoted name that is the stem of real keys ('letter.tone_oppose' + '_label') is a prefix, not a key.
const keys = Object.keys(en);
const missing = [...named].filter((k) => !(k in en) && !keys.some((e) => e.startsWith(`${k}_`)) && !/\.(js|json|html|css|png)$/.test(k));
const unused = keys.filter((k) => !named.has(k) && !prefixes.some((p) => k.startsWith(p)) && ![...named].some((n) => k.startsWith(`${n}_`)) && !k.startsWith('manifest.'));
if (missing.length) { console.error(`named in code, missing from en.json:\n  ${missing.join('\n  ')}`); process.exitCode = 1; }
console.log(`${Object.keys(en).length} keys; ${unused.length} not named literally in any source file${unused.length ? `:\n  ${unused.join('\n  ')}` : ''}`);
