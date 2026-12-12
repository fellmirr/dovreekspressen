// Kalibrerer de tilfeldige forsinkelsene på nytt mot Bane NORs punktlighet: F6 77,8 % og R70 84,8 % (R70 alene, ikke R60/R71).
// Dagens ruteplan med godstogene optimert (site/data/sim_tuned_today.json) simuleres med den konstruerte ruteplanen.
// Forsinkelsen måles mot publisert ankomst (Enturs planlagte ankomst, togets egen ankomst i sim-dataene), som Bane NOR gjør.
// Skalerer sannsynlighetene (a) og størrelsene (b) i dagens DELAY over et rutenett og skriver beste verdier inn i
// railsim-rs/src/lib.rs (bygg så motoren og site/railsim.wasm på nytt). RE10 er ikke med i målet (Asker–Oslo mangler i simuleringen).
// Simuleringen går i Rust (railsim calib): samme frø (501 og utover) i alle punkter i rutenettet, så sammenligningen er stabil.
// Bruk: node scripts/recalibrate.js [dager=80] [--a 0.6,0.7,...] [--b ...] [--dry]   (--dry: skriv ikke lib.rs)
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..'), RS = path.join(ROOT, 'railsim-rs'), BIN = process.env.RAILSIM_BIN || path.join(RS, 'target/release/railsim');
const argv = process.argv.slice(2), opt = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const N = +(argv.find((x, i) => /^\d+$/.test(x) && !/^--/.test(argv[i - 1] || '')) || 80), DRY = argv.includes('--dry');
// 0,4–1,6: kan gå både opp og ned. Mot publisert ankomst er dagens tog delvis sene allerede uten tilfeldige forsinkelser
// (konstruert ruteplan og konflikter), så beste verdi kan ligge under 1.
const GRID = Array.from({ length: 13 }, (_, k) => +(0.4 + k * 0.1).toFixed(2));
const A = opt('--a') ? opt('--a').split(',').map(Number) : GRID, B = opt('--b') ? opt('--b').split(',').map(Number) : GRID;
const TARGET = { f6: 0.778, R70: 0.848 };
const TD = JSON.parse(fs.readFileSync(ROOT + '/site/data/sim_tuned_today.json')).today;
const O = { scenario: 'today', freightPairs: 7, freightLen: 600, shift: TD.shift };
const outF = path.join(os.tmpdir(), 'calib_' + process.pid + '_' + Date.now() + '.json');
cp.execFileSync(BIN, ['calib', '--struct', 'inf', '--opts', JSON.stringify(O), '--out', outF, '--n', String(N), '--seed0', '500', '--a', A.join(','), '--b', B.join(',')], { cwd: RS, stdio: ['ignore', 'inherit', 'inherit'] });
const res = JSON.parse(fs.readFileSync(outF)); fs.unlinkSync(outF);
if (res.ttMissing) console.log('ADVARSEL:', res.ttMissing, 'tog mangler i den konstruerte ruteplanen (gap', res.gap + ')');
let best = null;
res.rows.forEach(r => {
  const p = { f6: r.lines.f6.p, R70: r.lines.R70.p, re: r.lines.re ? r.lines.re.p : NaN }, err = (p.f6 - TARGET.f6) ** 2 + (p.R70 - TARGET.R70) ** 2;
  console.log('a', r.a.toFixed(2), 'b', r.b.toFixed(2), 'F6', (p.f6 * 100).toFixed(1), 'R70', (p.R70 * 100).toFixed(1), 'RE10', (p.re * 100).toFixed(1), 'fast', r.stuck, 'feil', err.toFixed(5));
  if (!best || err < best.err) best = { a: r.a, b: r.b, p, err };
});
console.log('BEST a', best.a, 'b', best.b, 'F6', (best.p.f6 * 100).toFixed(1), 'R70', (best.p.R70 * 100).toFixed(1), '(mål', TARGET.f6 * 100, '/', TARGET.R70 * 100 + ')');
const edge = [];
if (best.a === Math.min(...A) || best.a === Math.max(...A)) edge.push('a = ' + best.a);
if (best.b === Math.min(...B) || best.b === Math.max(...B)) edge.push('b = ' + best.b);
if (edge.length) console.log('ADVARSEL: beste verdi ligger i kanten av rutenettet (' + edge.join(', ') + '); utvid rutenettet med --a/--b og kjør på nytt');
const D0 = res.base, r = Object.assign({}, D0, { pPax: D0.pPax * best.a, mPax: D0.mPax * best.b, pOslo: D0.pOslo * best.a, mOslo: D0.mOslo * best.b, pLinkKm: D0.pLinkKm * best.a, mLink: D0.mLink * best.b, pDwell: D0.pDwell * best.a, mDwell: D0.mDwell * best.b });
const f = x => +x.toPrecision(3), fl = x => { const v = String(f(x)); return v.includes('.') || v.includes('e') ? v : v + '.0'; };
const line = `    Delay { p_pax: ${fl(r.pPax)}, m_pax: ${fl(r.mPax)}, reg_f: ${fl(r.regF)}, p_oslo: ${fl(r.pOslo)}, m_oslo: ${fl(r.mOslo)}, p_fr: ${fl(r.pFr)}, m_fr: ${fl(r.mFr)}, p_dwell: ${fl(r.pDwell)}, m_dwell: ${fl(r.mDwell)}, p_link_km: ${fl(r.pLinkKm)}, m_link: ${fl(r.mLink)}, oslo_link: ${fl(r.osloLink)} }`;
if (DRY) { console.log('--dry: lib.rs er ikke endret. Ny DELAY ville vært:\n' + line); process.exit(0); }
const rsF = path.join(RS, 'src/lib.rs');
let t = fs.readFileSync(rsF, 'utf8');
if (!/    Delay \{ p_pax: [^}]*\}/.test(t)) throw new Error('fant ikke DELAY i railsim-rs/src/lib.rs');
t = t.replace(/    Delay \{ p_pax: [^}]*\}/, line).replace(/\/\/ kalibrert [^\n]*/, `// kalibrert ${new Date().toISOString().slice(0, 10)} mot Bane NORs punktlighet (F6 og R70 mot publisert ankomst, scripts/recalibrate.js)`);
fs.writeFileSync(rsF, t);
console.log('skrev DELAY i railsim-rs/src/lib.rs; bygg motoren (cargo build --release) og wasm (scripts/build_wasm.sh) på nytt');
