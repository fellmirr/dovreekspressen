// Robusthetssjekk av de viktigste funnene fra explore_loops.js: kjører hver variant flere ganger med ulike startfrø
// (converge_timetables --fast, RSEED_OFF), måler over 500 dager parvis mot referansen, også godstogenes forsinkelse,
// og regner netto nåverdi og forsinkelseskostnad som explore_loops.js. Skriver data/experiments/explore_robust.json.
// Kjør: node scripts/explore_robust.js [antall gjentak, standard 3]
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), S = require(ROOT + '/site/railsim_wasm.js'), D = JSON.parse(fs.readFileSync(ROOT + '/site/data/sim.json'));
const RM = require('./rs_measure'), DM = require('./delay_metric'), PW = JSON.parse(fs.readFileSync(ROOT + '/data/pax_weights.json')), pw = DM.weightFn(PW);
const DELAY_FACTOR = 3, DAYS = 300, VOT = M.MARKET.vot, NDAYS = 500, REPS = +(process.argv[2] || 3);
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const base = M.preset('lean'), Tm = m => { const s = M.clone(base); s.meetAllow = m; return M.run(s).time.total; };
const et = m => Math.round(Tm(m) * 10) / 10, L3 = ['Dombås', 'Fokstua', 'Berkåk'];
const V = [
  { id: 'base', label: 'Tre lange spor, møtetid 6,4', meet: 6.4, loops: L3, opts: { expTime: et(6.4) } },
  { id: 'noLoops', label: 'Ingen nye spor, møtetid 6,4', meet: 6.4, loops: [], opts: { expTime: et(6.4), planLoops: false } },
  { id: 'meet0', label: 'Tre lange spor, møtetid 0', meet: 0, loops: L3, opts: { expTime: et(0) } },
  { id: 'meet0_noLoops', label: 'Ingen nye spor, møtetid 0', meet: 0, loops: [], opts: { expTime: et(0), planLoops: false } },
  { id: 'meet3_noLoops', label: 'Ingen nye spor, møtetid 3,2', meet: 3.2, loops: [], opts: { expTime: et(3.2), planLoops: false } },
];
const spec = {}; V.forEach(v => { spec[v.id] = { opts: v.opts, max: 1, sc: ['plan'] }; });
const specF = path.join(ROOT, 'data/experiments/spec_EXR.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
const R0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/r_base.json')));
function measure(sc, t) {   // i Rust-motoren (scripts/rs_measure.js), samme tall som JavaScript-målingen
  const r = RM.measure([{ id: 'm', sc, t }], { n: NDAYS }).m;
  return { sched: r.sched, F: r.F, mean: r.F.mean, J: r.F.J, hours: r.hours, freight: r.freight };
}
const ref = measure('ref', R0.ref), keptF6 = Object.keys(ref.sched).filter(id => /^F6 /.test(id));
console.log('referanse', 'forsinkelse', ref.mean.toFixed(2), 'J', ref.J.toFixed(2), 'gods', ref.freight.toFixed(1), 'min');
const rows = [];
for (let rep = 0; rep < REPS; rep++) {
  const tag = 'EXR' + rep;
  cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', tag, '--fast'], { stdio: 'ignore', env: Object.assign({ RAILSIM_WFREIGHT: '0.1' }, process.env, { RSEED_OFF: String(rep * 100) }) });
  const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag + '/best.json')));
  V.forEach(v => {
    const t = JSON.parse(fs.readFileSync(best[v.id + '|plan'])).plan, m = measure('plan', t);
    const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
    const f6 = keptF6.filter(id => m.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
    const s = M.clone(base); s.loops = v.loops.length > 0; s.loopCount = Math.max(1, v.loops.length); s.ttOverride = expT; s.ordPenalty = Math.max(0, f6d);
    const r = M.run(s), npv = r.economics.npv, delayPV = -(m.hours - ref.hours) * DELAY_FACTOR * VOT * DAYS / 1e9 * pv(0.01);
    const dJ = DM.pairDiff(ref.F, m.F, 'j'), dF = m.freight - ref.freight;
    const row = { rep, id: v.id, label: v.label, expTime: expT, f6: f6d, inv: r.investment.total, npv, mean: m.mean, J: m.J, dJ, dHours: m.hours - ref.hours, delayPV, sum: npv + delayPV, freight: m.freight, dFreight: dF };
    rows.push(row);
    console.log(rep, v.label.padEnd(30), 'rutetid', M.fmtTime(expT), 'F6', f6d.toFixed(1), 'NNV', npv.toFixed(2), 'ΔJ', dJ.mean.toFixed(2), '±', ((dJ.hi - dJ.lo) / 2).toFixed(2), 'Δt/dag', row.dHours.toFixed(0), 'kost', delayPV.toFixed(2), 'sum', row.sum.toFixed(2), 'gods', m.freight.toFixed(1), 'min (Δ', dF.toFixed(1) + ')');
    fs.writeFileSync(path.join(ROOT, 'data/experiments/explore_robust.json'), JSON.stringify({ ref: { mean: ref.mean, J: ref.J, freight: ref.freight }, rows }, null, 1));
  });
}
console.log('\nsnitt over gjentak');
V.forEach(v => { const r = rows.filter(x => x.id === v.id), av = k => r.reduce((a, x) => a + x[k], 0) / r.length, sd = k => Math.sqrt(r.reduce((a, x) => a + (x[k] - av(k)) ** 2, 0) / Math.max(1, r.length - 1));
  console.log(v.label.padEnd(30), 'rutetid', M.fmtTime(av('expTime')), 'NNV', av('npv').toFixed(2), '±', sd('npv').toFixed(2), 'Δt/dag', av('dHours').toFixed(0), '±', sd('dHours').toFixed(0), 'sum', av('sum').toFixed(2), '±', sd('sum').toFixed(2), 'Δgods', av('dFreight').toFixed(1), 'min'); });
console.log('FERDIG');
