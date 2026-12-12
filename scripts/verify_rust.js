// Regresjonstest for simuleringsmotoren (railsim-rs). Sjekker to ting på tilfellene i scripts/verify_cases.js:
//  1) Rust-motoren gir samme ankomsttider som fasiten i data/verify_golden.json (laget med den tidligere JavaScript-motoren).
//  2) WebAssembly-utgaven (site/railsim.wasm, brukt av simulatoren i nettleseren) gir det samme som Rust-motoren.
// Endres motoren med vilje, oppdateres fasiten med: node scripts/verify_rust.js --update (sjekk avvikene først).
// Avslutter med kode 1 ved avvik. Med --update skrives fasiten fra Rust-motoren; da gir bare avvik mellom Rust og wasm kode 1.
// Kjør: node scripts/verify_rust.js
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.join(__dirname, '..'), GOLD = path.join(ROOT, 'data/verify_golden.json');
const W = require(path.join(ROOT, 'site/railsim_wasm.js'));
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim.json')));
const cases = require('./verify_cases.js'), update = process.argv.includes('--update');
const tmp = path.join(ROOT, 'railsim-rs/target/cases.json');
fs.writeFileSync(tmp, JSON.stringify(cases.map(c => ({ opt: c[1], construct: c[2] }))));
let t0 = Date.now();
const rs = JSON.parse(cp.execFileSync(path.join(ROOT, 'railsim-rs/target/release/railsim'), ['check', tmp], { cwd: path.join(ROOT, 'railsim-rs'), maxBuffer: 1 << 28 }).toString());
const tRust = Date.now() - t0;
const gold = fs.existsSync(GOLD) ? JSON.parse(fs.readFileSync(GOLD)) : { cases: [] }, gmap = {}; gold.cases.forEach(g => { gmap[g.name] = g; });
function cmp(a, b) {   // a, b: { arr: {id: t|null}, stuck }
  const ids = new Set([...Object.keys(a.arr), ...Object.keys(b.arr)]); let mx = 0, miss = 0, worst = '';
  ids.forEach(id => { const x = a.arr[id], y = b.arr[id]; if (x === undefined || y === undefined || (x === null) !== (y === null)) { miss++; return; } if (x !== null) { const d = Math.abs(x - y); if (d > mx) { mx = d; worst = id; } } });
  return { ok: miss === 0 && mx < 1e-6 && a.stuck === b.stuck, mx, miss, worst, n: ids.size };
}
t0 = Date.now(); let allOk = true, wasmOk = true, nGold = 0;
cases.forEach((c, i) => {
  const o = Object.assign({}, c[1]); if (c[2]) o.timetable = W.construct(D, Object.assign({}, c[1]));
  const r = W.simulate(D, o); W.summarize(r);
  const wa = { arr: {}, stuck: r.stuck.length }; r.trains.forEach(t => { wa.arr[t.id] = t.arr === undefined ? null : t.arr; });
  const vw = cmp(rs[i], wa), g = gmap[c[0]], vg = g ? cmp(g, rs[i]) : null;
  if (g) nGold++;
  const ok = vw.ok && (!vg || vg.ok); if (!ok) allOk = false; if (!vw.ok) wasmOk = false;
  console.log((ok ? 'OK   ' : 'AVVIK') + ' ' + c[0].padEnd(44), 'tog', vw.n, 'fasit', vg ? (vg.ok ? 'lik' : `AVVIK ${vg.mx.toExponential(1)} ${vg.worst} ${vg.miss ? 'mangler ' + vg.miss : ''}`) : 'ingen', 'wasm', vw.ok ? 'lik' : `AVVIK ${vw.mx.toExponential(1)} ${vw.worst}`, 'fast', rs[i].stuck);
});
if (update) {
  fs.writeFileSync(GOLD, JSON.stringify({ note: gold.note || 'Fasit for scripts/verify_rust.js.', updated: new Date().toISOString(), cases: cases.map((c, i) => ({ name: c[0], arr: rs[i].arr, stuck: rs[i].stuck })) }));
  console.log('fasiten er oppdatert fra Rust-motoren');
}
console.log('Rust', tRust, 'ms, wasm', Date.now() - t0, 'ms,', nGold, 'av', cases.length, 'tilfeller har fasit', allOk ? '— alle like' : update ? (wasmOk ? '— avvik fra den gamle fasiten (nå oppdatert)' : '— AVVIK mellom Rust og wasm') : '— AVVIK');
if (update ? !wasmOk : (!allOk || nGold < cases.length)) process.exitCode = 1;
