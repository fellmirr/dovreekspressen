// ERSTATTET av Rust-motoren: cd railsim-rs && cargo run --release -- optimize --scenario ref|plan --out ... (samme søk).
// Legger ruteplanen for regiontogene (to i timen) og flytter F6 og ekspressen litt, slik at systemet som helhet går best mulig.
// Målet er minst mulig venting og forsinkelse i simulatoren, vektet etter togslag. Koordinatvis søk over hvert minutt.
// Kjør: node scripts/optimize_regional.js   → skriver site/data/sim_tuned.json
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'site/railsim_wasm.js'));
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim.json')));
const OUTF = path.join(ROOT, process.argv.find(a => a.startsWith('--out=')) ? process.argv.find(a => a.startsWith('--out=')).slice(6) : 'site/data/sim_tuned.json');
const EXTRA = process.argv.find(a => a.startsWith('--opts=')) ? JSON.parse(process.argv.find(a => a.startsWith('--opts=')).slice(7)) : {};
const W = { exp: 3, f6: 3, night: 2, re: 2, reg: 2, freight: 0.3 };   // lik vekt for ekspress og F6, så planen ikke kjøper ekspresspunktlighet med regiontog
const ROBUST = process.argv.includes('--robust');   // mål forventet venting og forsinkelse over 8 dager med tilfeldige forsinkelser
const FREIGHT = process.argv.includes('--freight');
const STOPPEN = process.argv.includes('--stops');   // straff ekstra stopp for persontog  // flytt også godstogenes ruteleier

function cost(o) {
  // 16 tilfeldige dager; en ruteplan som ikke gjenskaper seg selv (tt.__gap), straffes
  if (ROBUST) { let c = 0; const tt = S.construct(D, o); for (let sd = 1; sd <= 16; sd++) c += cost1(Object.assign({}, o, { timetable: tt, random: {}, seed: 300 + sd })); return c / 16 + 50 * Math.max(0, tt.__gap - 1); }
  return cost1(o);
}
function cost1(o) {
  const r = S.simulate(D, o); S.summarize(r);
  let c = r.stuck.length * 1e5;
  r.trains.forEach(t => {
    if (t.state !== 'done') return;
    c += W[t.cat] * (t.waitMin + 2 * Math.max(0, t.arrDelay));
    // persontog som må stoppe i et kryssingsspor uten stopp i ruten: straff tilsvarende 4 min, så møter og forbikjøringer legges til stasjoner med stopp
    if (STOPPEN && t.cat !== 'freight') c += W[t.cat] * 4 * t.waits.filter(w => !t.stopAt[w.node]).length;
  });
  return c;
}

// Parallell vurdering: alle kandidatene i ett søk (f.eks. 60 minutter) regnes samtidig på flere kjerner.
// Søket velger beste kandidat per koordinat, så resultatet er det samme som i rekkefølge.
const THREADS = +((process.argv.find(a => a.startsWith('--threads=')) || '--threads=8').slice(10));
const { Worker } = require('worker_threads');
const pool = Array.from({ length: THREADS }, () => new Worker(path.join(__dirname, 'opt_worker.js'), { workerData: { W, ROBUST, STOPPEN } }));
let jobId = 0;
function evalMany(list) {
  return new Promise(res => {
    const out = new Array(list.length); let next = 0, done = 0;
    if (!list.length) return res(out);
    const feed = w => { if (next >= list.length) return; const k = next++, id = ++jobId; w.once('message', m => { out[k] = m.c; done++; if (done === list.length) res(out); else feed(w); }); w.postMessage({ id, o: list[k] }); };
    pool.forEach(feed);
  });
}
async function tune(scenario) {
  const base = Object.assign({ scenario, planLoops: scenario === 'plan', priority: true, freightPairs: 7, freightLen: 600 }, EXTRA);
  const p = { reg: { reN: 0, reS: 0, regN: 0, regS: 0 }, shift: {} };
  const movable = D.trains.filter(t => (t.cat === 'f6' && (scenario !== 'plan' || t.keepInPlan)) || t.cat === 'night' || (t.cat === 'exp' && scenario === 'plan' && !t.opt4) || (FREIGHT && t.cat === 'freight')).map(t => t.id);
  const START = process.argv.includes('--cold') ? null : JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim_tuned.json')))[scenario];
  if (START) { Object.assign(p.reg, START.reg); Object.assign(p.shift, START.shift); }
  const mk = (reg, shift) => Object.assign({}, base, { reg: Object.assign({}, reg), shift: Object.assign({}, shift) });
  let best = (await evalMany([mk(p.reg, p.shift)]))[0];
  for (let round = 0; round < 3; round++) {
    const before = best;
    for (const k of ['reN', 'reS', 'regN', 'regS']) {
      const vals = Array.from({ length: 60 }, (_, v) => v), cs = await evalMany(vals.map(v => mk(Object.assign({}, p.reg, { [k]: v }), p.shift)));
      cs.forEach((c, i) => { if (c < best - 1e-9) { best = c; p.reg[k] = vals[i]; } });
    }
    for (const id of movable) {
      const isExp = id.startsWith('Ekspress'), isFr = id.startsWith('Godstog'), steps = isExp ? [-6, -4, -2, 0, 2, 4, 6] : isFr ? [-60, -40, -20, -10, 0, 10, 20, 40, 60] : [-20, -15, -10, -5, 0, 5, 10, 15, 20];
      const cs = await evalMany(steps.map(d => mk(p.reg, Object.assign({}, p.shift, { [id]: d }))));
      let bv = p.shift[id] || 0; cs.forEach((c, i) => { if (c < best - 1e-9) { best = c; bv = steps[i]; } });
      p.shift[id] = bv; if (!bv) delete p.shift[id];
    }
    console.log(scenario, 'runde', round + 1, 'kostnad', Math.round(best), JSON.stringify(p));
    if (best >= before - 1) break;
  }
  return p;
}

// --only=ref|plan kjører bare ett scenario (så to prosesser kan gå samtidig); resultatet flettes inn i --out-fila
const ONLY = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
const prev = fs.existsSync(OUTF) ? JSON.parse(fs.readFileSync(OUTF)) : {};
const out = Object.assign({ note: 'Generert av scripts/optimize_regional.js. reg: minutt-forskyvning for regiontogene; shift: minutter F6/nattog/ekspress/godstog er flyttet.' }, prev);
(async () => {
for (const sc of ['ref', 'plan']) if (!ONLY || ONLY === sc) out[sc] = Object.assign(await tune(sc), { opts: EXTRA });   // infrastrukturen ruteplanen er optimert for, lagres sammen med den
if (ONLY) { const cur = fs.existsSync(OUTF) ? JSON.parse(fs.readFileSync(OUTF)) : {}; cur[ONLY] = out[ONLY]; cur.note = out.note; Object.assign(out, cur); }
fs.writeFileSync(OUTF, JSON.stringify(out, null, 1));
for (const sc of ['ref', 'plan'].filter(x => out[x])) {
  const r = S.simulate(D, Object.assign({ scenario: sc, planLoops: sc === 'plan' }, out[sc])), m = S.summarize(r);
  console.log(sc, 'stuck', r.stuck.length, Object.entries(m).map(([k, c]) => `${k} ${c.n} vent ${(c.wait / c.n).toFixed(1)} i rute ${(c.punct / c.n * 100).toFixed(0)} %`).join(' | '));
}
pool.forEach(w => w.terminate());
})();
