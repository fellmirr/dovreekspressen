// Lengre optimering med varmstart: alle varianter starter fra den beste ruteplanen funnet så langt (ekspressen slipper RE10
// når den er over 3 min forsinket, data/conv_YLD_0), og referansen fra hovedresultatet (data/r_base.json). Flere runder (FAST_MAX 8).
// Oppsett: to ordinære F6-dagavganger per retning, ett dobbelt ekspressett morgen og kveld (bare i økonomimodellen).
// Varianter: uten regel, og regelen ved 3 og 6 min. Sum som i scripts/explore_mix.js. Kjør: node scripts/explore_warm.js
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure'), DM = require('./delay_metric');
const DAYS = 300, VOT = M.MARKET.vot, NDAYS = 500, F = 3;
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const R0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/r_base.json')));
const base = Object.assign({}, R0.plan.opts); delete base.perturb; delete base.perturbSmall;
const KEEP2 = ['F6 Oslo S 08:02', 'F6 Oslo S 18:02', 'F6 Trondheim S 09:52', 'F6 Trondheim S 15:27'];
const EXD = path.join(ROOT, 'data/experiments'); const bY = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_YLD_0/best.json')));
const startPlan = path.join(EXD, 'warm_start_plan.json'); fs.writeFileSync(startPlan, JSON.stringify({ plan: JSON.parse(fs.readFileSync(bY['re3|plan'])).plan }));
const startRef = path.join(EXD, 'warm_start_ref.json'); fs.writeFileSync(startRef, JSON.stringify({ ref: R0.ref }));
const V = [{ id: 'none' }, { id: 're3', y: 3 }, { id: 're6', y: 6 }];
const spec = { ref: { opts: { extend: base.extend, newLoops: base.newLoops, planLoops: false }, max: 1, sc: ['ref'], start: startRef } };
V.forEach(v => { spec[v.id] = { opts: Object.assign({}, base, { keepF6: KEEP2 }, v.y !== undefined ? { expYield: { re: v.y } } : {}), max: 1, sc: ['plan'], start: startPlan }; });
const specF = path.join(EXD, 'spec_WARM.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
const tag = 'WARM'; fs.rmSync(path.join(ROOT, 'data/conv_' + tag), { recursive: true, force: true });
cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', tag, '--fast'], { stdio: 'ignore', env: Object.assign({}, process.env, { RAILSIM_WFREIGHT: '0.1', RSEED_OFF: '9100', FAST_MAX: '8', STALE: '3' }) });
const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag + '/best.json')));
const refNew = JSON.parse(fs.readFileSync(best['ref|ref'])).ref;
const cases = [{ id: 'ref0', sc: 'ref', t: R0.ref }, { id: 'ref', sc: 'ref', t: refNew }].concat(V.map(v => ({ id: v.id, sc: 'plan', t: JSON.parse(fs.readFileSync(best[v.id + '|plan'])).plan })));
const R = RM.measure(cases, { n: NDAYS }), rows = [];
console.log('referanse: før', R.ref0.hours.toFixed(0), 't/dag, etter lengre optimering', R.ref.hours.toFixed(0));
for (const refId of ['ref0', 'ref']) V.forEach(v => {
  const ref = R[refId], m = R[v.id], f6 = KEEP2.filter(id => m.sched[id] !== undefined && ref.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
  const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
  const s = M.preset('lean'); s.ordDeps = 2; s.doubleDeps = 1; s.ttOverride = expT; s.ordPenalty = f6d; const e = M.run(s).economics;
  const dHours = m.hours + 0.5 * m.lines.f6.d / NDAYS / 60 - ref.hours, dFreight = m.freight - ref.freight;
  const delayPV = -dHours * F * VOT * DAYS / 1e9 * pv(0.01), freightPV = -dFreight * 14 / 60 * 17000 * DAYS / 1e9 * pv(0.01);
  const row = { refId, id: v.id, f6d, expT, npv: e.npv, waitPV: e.waitPaxPV, dHours, dFreight, delayPV, freightPV, re: m.lines.re.d / NDAYS / 60 - ref.lines.re.d / NDAYS / 60 };
  row.sum = row.npv + row.waitPV + delayPV + freightPV; rows.push(row);
  console.log(refId.padEnd(4), v.id.padEnd(5), 'rutetid', M.fmtTime(expT), 'F6 +' + f6d.toFixed(1), 'Δt/dag', dHours.toFixed(0), 'RE', row.re.toFixed(0), 'gods', dFreight.toFixed(1), 'NNV', e.npv.toFixed(2), 'sum', row.sum.toFixed(2));
});
fs.writeFileSync(path.join(EXD, 'explore_warm.json'), JSON.stringify({ rows }, null, 1));
console.log('FERDIG');
