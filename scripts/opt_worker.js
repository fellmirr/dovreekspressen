// Arbeidstråd for optimize_regional.js: regner kostnaden for én kandidat (ruteplan + 16 dager)
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'site/railsim_wasm.js'));
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim.json')));
const { W, ROBUST, STOPPEN } = workerData;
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


parentPort.on('message', m => parentPort.postMessage({ id: m.id, c: cost(m.o) }));
