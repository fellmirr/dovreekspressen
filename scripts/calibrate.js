// Kalibrerer de tilfeldige forsinkelsene mot Bane NORs punktlighet for dagens ruteplan (scenario «today»).
// Mål [K: Bane NOR, punktlighet og regularitet oktober 2025, hittil i år]: F6 Oslo S–Trondheim 77,8 %, RE10 Asker–Lillehammer 81,7 %,
// R70 Støren–Steinkjer 84,8 %. Simulatoren ser bare Dovrebanen, så RE10 og R70 måles på strekningen her.
// Kjør: node scripts/calibrate.js
const path = require('path');
const S = require(path.join(__dirname, '../site/railsim_wasm.js'));
const D = require(path.join(__dirname, '../site/data/sim.json'));
const TARGET = { f6: 0.778, re: 0.817, reg: 0.848 };
const N = +(process.argv[2] || 30);

// Dagens ruteplan konstrueres som de andre scenariene (Entur-tidene er minstetider), så kalibreringen gjøres på samme grunnlag
// Godstogene flyttet som i referansen og planen (site/data/sim_tuned_today.json), ellers forsinker en dårlig godsruteplan persontogene
const TD = (() => { try { return require(path.join(__dirname, '../site/data/sim_tuned_today.json')).today; } catch (e) { return {}; } })();
const O = { scenario: 'today', freightPairs: 7, freightLen: 600, shift: TD.shift || {} }, TT = S.construct(D, O);
function evalR(R) {
  const agg = {};
  for (let s = 1; s <= N; s++) {
    const r = S.simulate(D, Object.assign({}, O, { timetable: TT, random: R, seed: 500 + s }));
    const m = S.summarize(r);
    for (const [k, c] of Object.entries(m)) { const a = agg[k] || (agg[k] = { n: 0, p: 0 }); a.n += c.n; a.p += c.punct; }
  }
  const p = {}; Object.keys(TARGET).forEach(k => { p[k] = agg[k] ? agg[k].p / agg[k].n : 0; });
  const err = Object.keys(TARGET).reduce((e, k) => e + (p[k] - TARGET[k]) ** 2, 0);
  return { p, err };
}
const B = S.DELAY;
let best = null;
for (const a of [0.75, 1, 1.25, 1.5, 2, 2.5]) for (const b of [0.75, 1, 1.25, 1.5, 2]) {
  const R = { pPax: Math.min(0.9, B.pPax * a), mPax: B.mPax * b, pOslo: Math.min(0.95, B.pOslo * a), mOslo: B.mOslo * b, pLinkKm: B.pLinkKm * a, mLink: B.mLink * b, pDwell: Math.min(0.9, B.pDwell * a), mDwell: B.mDwell * b, regF: B.regF, osloLink: B.osloLink };
  const e = evalR(R);
  if (!best || e.err < best.err) best = Object.assign({ a, b, R }, e);
  console.log('a', a, 'b', b, Object.entries(e.p).map(([k, v]) => k + ' ' + (v * 100).toFixed(0) + '%').join(' '), 'feil', e.err.toFixed(4));
}
console.log('BEST', JSON.stringify(best));
