// Ekspressen holder ikke igjen regiontogene (RE10, og i én variant også R60/R70) når den selv er forsinket (expYield, minutter).
// reNo: ekspressen har ikke forkjørsrett over RE10 i det hele tatt. Oppsett: to ordinære F6-dagavganger per retning og ett dobbelt ekspressett morgen og kveld. Ellers som scripts/explore_mix.js.
// Sum = netto nåverdi + passasjerdelen av ventekostnaden (legges tilbake, se model.js) + forsinkelse for de reisende (3 × tidsverdi)
// og for godstogene. F6-forsinkelsen vektes 1,5 ganger fordi de to gjenværende F6 får de reisende fra den nedlagte avgangen [A].
// Kjør: node scripts/explore_yield.js [gjentak]. Skriver data/experiments/explore_yield.json.
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure'), DM = require('./delay_metric');
const DAYS = 300, VOT = M.MARKET.vot, NDAYS = 500, REPS = +(process.argv[2] || 2), F = 3;
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const R0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/r_base.json')));
const base = Object.assign({}, R0.plan.opts); delete base.perturb; delete base.perturbSmall;
const NIGHT = ['F6 Oslo S 22:50', 'F6 Trondheim S 23:17'];
const KEEP2 = ['F6 Oslo S 08:02', 'F6 Oslo S 18:02', 'F6 Trondheim S 09:52', 'F6 Trondheim S 15:27'];
const ET = sl => { const s = M.preset('lean'); s.slack = sl; return Math.round(M.run(s).time.total * 10) / 10; };
const V = [{ id: 'base', slack: 3 }, { id: 're0', slack: 3, expYield: { re: 0 } }, { id: 're3', slack: 3, expYield: { re: 3 } }, { id: 're0r0', slack: 3, expYield: { re: 0, reg: 0 } }, { id: 'reNo', slack: 3, expYield: { re: -1 } }];
const spec = {}; V.forEach(v => { spec[v.id] = { opts: Object.assign({}, base, { keepF6: KEEP2, expTime: ET(v.slack) }, v.expYield ? { expYield: v.expYield } : {}), max: 1, sc: ['plan'] }; });
const specF = path.join(ROOT, 'data/experiments/spec_YLD.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
const ref = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }], { n: NDAYS }).ref;
const rows = [];
for (let rep = 0; rep < REPS; rep++) {
  const tag = 'YLD_' + rep; fs.rmSync(path.join(ROOT, 'data/conv_' + tag), { recursive: true, force: true });
  cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', tag, '--fast'], { stdio: 'ignore', env: Object.assign({}, process.env, { RAILSIM_WFREIGHT: '0.1', RSEED_OFF: String(rep * 151 + 8000) }) });
  const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag + '/best.json')));
  const R = RM.measure(V.map(v => ({ id: v.id, sc: 'plan', t: JSON.parse(fs.readFileSync(best[v.id + '|plan'])).plan })), { n: NDAYS });
  V.forEach(v => {
    const m = R[v.id], f6 = KEEP2.filter(id => m.sched[id] !== undefined && ref.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
    const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
    const s = M.preset('lean'); s.ordDeps = 2; s.doubleDeps = 1; s.slack = v.slack; s.ttOverride = expT; s.ordPenalty = f6d; const e = M.run(s).economics;
    const dHours = m.hours + 0.5 * m.lines.f6.d / NDAYS / 60 - ref.hours, dFreight = m.freight - ref.freight;
    const delayPV = -dHours * F * VOT * DAYS / 1e9 * pv(0.01), freightPV = -dFreight * 14 / 60 * 17000 * DAYS / 1e9 * pv(0.01);
    const l = m.lines.f6, le = m.lines.exp || { d: 0, w: 1, ok: 0 };
    const row = { rep, id: v.id, f6d, expT, npv: e.npv, waitPV: e.waitPaxPV, dHours, dFreight, dJ: DM.pairDiff(ref.F, m.F, 'j').mean, f6mean: l.d / l.w, f6punct: l.ok / l.w, expMean: le.d / le.w, expPunct: le.ok / le.w, delayPV, freightPV };
    row.sum = row.npv + row.waitPV + delayPV + freightPV; rows.push(row);
    console.log(rep, v.id.padEnd(5), 'rutetid', M.fmtTime(expT), 'eksp forsinket', row.expMean.toFixed(1), 'F6', row.f6mean.toFixed(1), 'Δt/dag', dHours.toFixed(0), 'NNV', e.npv.toFixed(2), 'sum', row.sum.toFixed(2));
  });
  fs.writeFileSync(path.join(ROOT, 'data/experiments/explore_yield.json'), JSON.stringify({ rows }, null, 1));
}
V.forEach(v => { const r = rows.filter(x => x.id === v.id), av = k => r.reduce((a, x) => a + x[k], 0) / r.length;
  console.log(v.id.padEnd(5), 'rutetid', M.fmtTime(av('expT')), 'eksp', av('expMean').toFixed(1), 'min', 'F6', av('f6mean').toFixed(1), 'min', 'Δt/dag', av('dHours').toFixed(0), 'NNV', av('npv').toFixed(2), 'sum', av('sum').toFixed(2)); });
console.log('FERDIG');
