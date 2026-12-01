// The comparison decks: ranked, and silent when the number of people is too small to mean anything.
//   node tools/test/perspectives.test.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ext = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'extension');
const ctx = vm.createContext({ console, navigator: { language: 'en-US', languages: ['en-US'] }, Intl });
for (const f of ['i18n.js', 'states.js', 'finder.js', 'perspectives.js']) vm.runInContext(readFileSync(join(ext, f), 'utf8'), ctx, { filename: f });
const deck = (kind, value, state = 'Indiana') => vm.runInContext(`DCF_PERSPECTIVES.deck(${JSON.stringify(kind)}, ${value}, { state: ${JSON.stringify(state)} }).map((i) => ({ text: i.text, a: i.a, b: i.b }))`, ctx);

const fails = [];
const check = (what, cond) => { if (!cond) fails.push(what); };
const num = (s) => { const m = String(s).replace(/,/g, '').match(/^([\d.]+)\s*(thousand|million|billion)?/i); return m ? Number(m[1]) * ({ thousand: 1e3, million: 1e6, billion: 1e9 }[(m[2] || '').toLowerCase()] || 1) : NaN; };

// A small project says nothing rather than something trivial.
check('$20,000 gives no money comparison', deck('money', 20000).length === 0);
check('1 acre gives no land comparison', deck('land', 1).length === 0);
check('3,000 sq ft gives no floor comparison', deck('floor', 3000).length === 0);
check('1 MWh gives no electricity comparison', deck('power', 1).length === 0);
// No comparison of any size names fewer than ten of anything.
for (const [kind, values] of Object.entries({ power: [5e3, 1e5, 1e7], money: [1e6, 5e7, 1e10], land: [30, 300, 3000], floor: [1e5, 1e6, 5e6] })) {
  for (const v of values) for (const item of deck(kind, v)) check(`${kind} ${v}: "${item.text}" names ${item.b || item.a}`, num(item.b || item.a) >= 10);
}
// Order: homes first for electricity, the state's own teachers first for money, the state's farms for land.
check('electricity leads with homes', /homes of/.test(deck('power', 2e6)[0].text));
check('money leads with teachers', /teachers/.test(deck('money', 8e8)[0].text));
check('land leads with homes', /new homes/.test(deck('land', 550)[0].text));
check('two farms is too few to say', !deck('land', 550).some((i) => /Indiana farms/.test(i.text)));
check('the state\'s farms appear when there are enough', deck('land', 3000).some((i) => /Indiana farms/.test(i.text)));
// The same input always gives the same order: nothing is shuffled.
check('stable order', JSON.stringify(deck('money', 8e8)) === JSON.stringify(deck('money', 8e8)));
// Removed for needing a second leap.
const all = ['power', 'money', 'land', 'floor'].flatMap((k) => deck(k, 1e9)).map((i) => i.text).join(' | ');
check('no bed nets, trees, floodwater or electric cars', !/bed net|trees|floodwater|electric cars|opioid/i.test(all));

if (fails.length) { console.error(fails.join('\n')); process.exit(1); }
console.log('ok: comparison decks');
