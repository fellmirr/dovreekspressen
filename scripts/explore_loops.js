// Utforsker tid til møter i ekspressens ruteplan og valget av lange kryssingsspor, med hensyn på forsinkelse og samfunnsøkonomi.
// 1) lager varianter og optimerer planen for hver (converge_timetables --spec, én runde), 2) måler i simuleringen ekspressens
// planlagte kjøretid, F6-avgangenes lengre ruteplan og forsinkelse per reisende, 3) regner netto nåverdi i modellen med disse,
// 4) regner forsinkelsen om til kroner og summerer. Skriver data/experiments/explore.json. Kjør: node scripts/explore_loops.js [--skip-opt]
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), S = require(ROOT + '/site/railsim_wasm.js'), D = JSON.parse(fs.readFileSync(ROOT + '/site/data/sim.json'));
const RM = require('./rs_measure'), DM = require('./delay_metric'), PW = JSON.parse(fs.readFileSync(ROOT + '/data/pax_weights.json')), pw = DM.weightFn(PW);
const DELAY_FACTOR = 3, DAYS = 300, VOT = M.MARKET.vot;   // [A] forsinkelse veid tre ganger vanlig reisetid; 300 hverdagsekvivalenter per år
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const base = M.preset('lean'), Tm = m => { const s = M.clone(base); s.meetAllow = m; return M.run(s).time.total; };
const V = [];
// tid til møter: ekspressens rutetid i simuleringen
[0, 3.2, 6.4, 9.6, 12.8].forEach(m => V.push({ id: 'meet' + String(m).replace('.', '_'), kind: 'meet', label: `Tid til møter ${String(m).replace('.', ',')} min`, meet: m, loops: ['Dombås', 'Fokstua', 'Berkåk'], opts: { expTime: Math.round(Tm(m) * 10) / 10 } }));
// kryssingsspor
const LS = [[], ['Dombås'], ['Fokstua'], ['Berkåk'], ['Dombås', 'Fokstua'], ['Dombås', 'Berkåk'], ['Fokstua', 'Berkåk'],
  ['Dombås', 'Fokstua', 'Berkåk', 'Kongsvoll'], ['Dombås', 'Fokstua', 'Berkåk', 'Ulsberg'], ['Dombås', 'Fokstua', 'Berkåk', 'Kongsvoll', 'Ulsberg'], ['Dombås', 'Fokstua', 'Berkåk', 'Kongsvoll', 'Ulsberg', 'Vinstra'], ['Otta', 'Oppdal', 'Støren']];
LS.forEach(L => V.push({ id: 'loops_' + (L.join('_') || 'ingen'), kind: 'loops', label: L.length ? L.join(', ') : 'Ingen nye spor', meet: 6.4, loops: L, opts: L.length ? { planLoopsAt: L } : { planLoops: false } }));
const spec = {}; V.forEach(v => { spec[v.id] = { opts: v.opts, max: 1, sc: ['plan'] }; });
const specF = path.join(ROOT, 'data/experiments/spec_EX.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
if (!process.argv.includes('--skip-opt')) cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', 'EX', '--fast'], { stdio: 'inherit', env: Object.assign({ RAILSIM_WFREIGHT: '0.1' }, process.env) });
const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_EX/best.json')));
const R0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/r_base.json')));
// mål i simuleringen: planlagt kjøretid for ekspressen og F6, og forsinkelse per reisende (300 dager)
function measure(sc, t) {   // i Rust-motoren (scripts/rs_measure.js), samme tall som JavaScript-målingen
  const r = RM.measure([{ id: 'm', sc, t }], { n: 300 }).m;
  return { sched: r.sched, mean: r.F.mean, J: r.F.J, w: r.acc.w / 300, hours: r.hours };
}
const ref = measure('ref', R0.ref);
const keptF6 = Object.keys(ref.sched).filter(id => /^F6 /.test(id));
const out = V.map(v => {
  const t = JSON.parse(fs.readFileSync(best[v.id + '|plan'])).plan, m = measure('plan', t);
  const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
  const f6 = keptF6.filter(id => m.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
  const s = M.clone(base); s.loops = v.loops.length > 0; s.loopCount = Math.max(1, v.loops.length); s.ttOverride = expT; s.ordPenalty = Math.max(0, f6d);
  const r = M.run(s), npv = r.economics.npv;
  const delayPV = -(m.hours - ref.hours) * DELAY_FACTOR * VOT * DAYS / 1e9 * pv(0.01);   // mrd. kr, negativ = kostnad mot referansen
  const row = { id: v.id, kind: v.kind, label: v.label, loops: v.loops.length, expTime: expT, f6: f6d, inv: r.investment.total, npv, hours: m.hours, dHours: m.hours - ref.hours, mean: m.mean, J: m.J, delayPV, sum: npv + delayPV };
  console.log(v.label.padEnd(40), 'rutetid', M.fmtTime(expT), 'F6', f6d.toFixed(1), 'inv', row.inv.toFixed(2), 'NNV', npv.toFixed(2), 'forsinkelse', m.mean.toFixed(2), 'min', (m.hours - ref.hours).toFixed(0), 't/dag', 'kost', delayPV.toFixed(2), 'sum', row.sum.toFixed(2));
  return row;
});
fs.writeFileSync(path.join(ROOT, 'data/experiments/explore.json'), JSON.stringify({ note: 'scripts/explore_loops.js. delayPV: endring i forsinkelse mot referansen × ' + DELAY_FACTOR + ' × tidsverdi × ' + DAYS + ' dager, nåverdi 75 år.', ref: { mean: ref.mean, hours: ref.hours }, rows: out }, null, 1));
