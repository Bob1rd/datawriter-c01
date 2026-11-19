#!/usr/bin/env node
// Checks the tracker adapter against a saved snapshot of the tracker's layer and a few hand cases.
//   node tools/test/tracker.test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const T = createRequire(import.meta.url)(join(root, 'extension', 'tracker.js'));

// Money.
const money = (s) => { const r = T.moneyRange(s); return [r.min, r.max]; };
assert.deepEqual(money('$500 million'), [5e8, null]);
assert.deepEqual(money('$14.5 billion'), [14.5e9, null]);
assert.deepEqual(money('$8-12M'), [8e6, 12e6]);
assert.deepEqual(money('$26-$44 billion'), [26e9, 44e9]);
assert.deepEqual(money('$80-200 million'), [8e7, 2e8]);
assert.deepEqual(money('192,000,000'), [192e6, null]);
assert.deepEqual(money('$1 billion +'), [1e9, null]);
assert.deepEqual(money('$471.8 million (Kati 2)'), [471.8e6, null]);
assert.deepEqual(money('$157 miillion'), [157e6, null]);
assert.deepEqual(money('$2.6 Billion'), [2.6e9, null]);
assert.deepEqual(money('150'), [null, null]);
assert.deepEqual(money(''), [null, null]);
// Counts.
assert.deepEqual(T.countRange('8-16'), { min: 8, max: 16 });
assert.deepEqual(T.countRange('4 - 20'), { min: 4, max: 20 });
assert.deepEqual(T.countRange('5+'), { min: 5, max: null });
assert.deepEqual(T.countRange('Multiple'), { min: null, max: null });
assert.deepEqual(T.countRange('3 large, 1 small'), { min: null, max: null });
// Dates.
assert.deepEqual(T.onlineDate('2028'), { date: '2028', max: '' });
assert.deepEqual(T.onlineDate('January 2027'), { date: '2027-1', max: '' });
assert.deepEqual(T.onlineDate('2027-28'), { date: '2027', max: '2028' });
assert.deepEqual(T.onlineDate('Late 2026-2028'), { date: '2026', max: '2028' });
assert.deepEqual(T.onlineDate('Full buildout by 2037'), { date: '2037', max: '' });
assert.deepEqual(T.onlineDate('20027'), { date: '', max: '' });
// Power, links, counties.
assert.deepEqual(T.powerList('Natural gas, Grid (unspecified mix)'), ['gas', 'grid']);
assert.deepEqual(T.powerList('Oil/Diesel, Grid (unspecified mix)'), ['diesel', 'grid']);
assert.equal(T.link('7/25/26'), '');
assert.equal(T.link('DRI Application Summary'), '');
assert.equal(T.link('chrome-extension://efaidnbmnnnibpcajpcglclefindmkaj/https://example.gov/a.pdf'), 'https://example.gov/a.pdf');
assert.equal(T.link('tps://nationaltoday.com/x'), 'https://nationaltoday.com/x');
assert.equal(T.countyLabel('Jefferson', 'AL', 'Bessemer'), 'Jefferson County');
assert.equal(T.countyLabel('Shleby', 'AL', ''), 'Shelby County');
assert.equal(T.countyLabel('Caddo', 'LA', ''), 'Caddo Parish');
assert.equal(T.countyLabel('North Slope', 'AK', ''), 'North Slope Borough');
assert.equal(T.countyLabel('Petersburg', 'VA', 'Petersburg'), 'City of Petersburg');
assert.equal(T.countyLabel('Roanoke', 'VA', 'Roanoke'), 'City of Roanoke');
assert.equal(T.countyLabel('Roanoke', 'VA', 'Salem'), 'Roanoke County');
assert.equal(T.countyLabel('Loudoun', 'VA', 'Sterling'), 'Loudoun County');

// The whole snapshot.
const dir = join(root, 'research', 'snapshot');
const file = readdirSync(dir).filter((f) => f.endsWith('.json')).sort().pop();
const rows = JSON.parse(readFileSync(join(dir, file), 'utf8'));
const recs = rows.map(T.normalise).filter(Boolean);
assert.equal(recs.length, rows.length, 'every row normalises');
assert.equal(new Set(recs.map((r) => r.id)).size, recs.length, 'ids are unique');
const phases = {};
for (const r of recs) phases[r.phase] = (phases[r.phase] || 0) + 1;
assert.deepEqual(Object.keys(phases).sort(), ['approved', 'cancelled', 'expansion', 'operational', 'preliminary', 'proposed', 'suspended']);
const costText = rows.filter((r) => r.project_cost).length;
const costParsed = recs.filter((r) => r.projectCost).length;
assert.ok(costParsed >= costText - 2, `cost parsed for ${costParsed} of ${costText}`);
const vineland = recs.find((r) => r.id === '364');
assert.equal(vineland.name, 'DataOne/ Nebius Data Center');
assert.equal(vineland.state, 'New Jersey');
assert.equal(vineland.phase, 'approved');
assert.deepEqual(vineland.municipality, { towns: ['Vineland'], counties: ['Cumberland County'] });
assert.equal(vineland.capacityMw, 300);
assert.equal(vineland.capacityMaxMw, 2000);
assert.ok(vineland.community.pushback && /change\.org/.test(vineland.community.petition));
assert.ok(/data_s=id%3AdataSource_11-19c90dd3a92-layer-35-19c90dccfa5-layer-32%3A\d+$/.test(T.mapLink(vineland)));
console.log(`ok: ${recs.length} records from ${file}`, phases, `cost ${costParsed}/${costText}`);
