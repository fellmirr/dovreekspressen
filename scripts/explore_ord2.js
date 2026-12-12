// To ordinære F6-dagavganger per retning (morgen og kveld) i stedet for tre, mot planen. Hovedoppsettet ellers.
// Hver variant optimeres flere ganger, måles over 500 dager mot referansen. Kjør: node scripts/explore_ord2.js [gjentak]
// De gjenværende F6 får de reisende fra den nedlagte avgangen: forsinkelsen for F6 vektes 1,5 ganger i variant 2 [A].
// Sum = netto nåverdi + passasjerdelen av ventekostnaden (legges tilbake, se model.js paxWaitPV) + forsinkelse for de reisende
// og for godstogene. F6-endringen brukes med fortegn.





const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure'), DM = require('./delay_metric');
const DAYS = 300, VOT = M.MARKET.vot, NDAYS = 500, REPS = +(process.argv[2] || 2), F = 3;
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const R0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim_tuned.json')));
const base = Object.assign({}, R0.plan.opts); delete base.perturb; delete base.perturbSmall;
const SUP = [0, 1], NIGHT = ['F6 Oslo S 22:50', 'F6 Trondheim S 23:17'];
const KEEP2 = ['F6 Oslo S 08:02', 'F6 Oslo S 18:02', 'F6 Trondheim S 09:52', 'F6 Trondheim S 15:27'];
const vid = p => p ? 'ord2' : 'ord3';
const spec = {}; SUP.forEach(p => { spec[vid(p)] = { opts: Object.assign({}, base, p ? { keepF6: KEEP2 } : {}), max: 1, sc: ['plan'] }; });
const specF = path.join(ROOT, 'data/experiments/spec_ORD2.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
const ref = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }], { n: NDAYS }).ref;
const keptF6 = Object.keys(ref.sched).filter(id => /^F6 /.test(id) && !NIGHT.includes(id));
const rows = [];
for (let rep = 0; rep < REPS; rep++) {
  const tag = 'ORD2_' + rep; fs.rmSync(path.join(ROOT, 'data/conv_' + tag), { recursive: true, force: true });
  cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', tag, '--fast'], { stdio: 'ignore', env: Object.assign({}, process.env, { RAILSIM_WFREIGHT: '0.1', RSEED_OFF: String(rep * 100 + 5000) }) });
  const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag + '/best.json')));
  const R = RM.measure(SUP.map(p => ({ id: vid(p), sc: 'plan', t: JSON.parse(fs.readFileSync(best[vid(p) + '|plan'])).plan })), { n: NDAYS });
  SUP.forEach(p => {
    const m = R[vid(p)], f6 = keptF6.filter(id => KEEP2.includes(id) && m.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
    const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
    const s = M.preset('lean'); s.ordDeps = p ? 2 : 3; s.ttOverride = expT; s.ordPenalty = f6d; const e = M.run(s).economics, npv = e.npv, waitPV = e.waitPaxPV;
    const dHours = m.hours + (p ? 0.5 * m.lines.f6.d / NDAYS / 60 : 0) - ref.hours, dFreight = m.freight - ref.freight;
    const delayPV = -dHours * F * VOT * DAYS / 1e9 * pv(0.01), freightPV = -dFreight * 14 / 60 * 17000 * DAYS / 1e9 * pv(0.01);
    const l = m.lines.f6, row = { rep, sup: p, f6d, expT, npv, J: m.F.J, dJ: DM.pairDiff(ref.F, m.F, 'j').mean, dHours, dFreight, f6mean: l.d / l.w, f6punct: l.ok / l.w, waitPV, delayPV, freightPV, sum: npv + waitPV + delayPV + freightPV };
    rows.push(row);
    console.log(rep, (p ? 'to ordinære' : 'tre ordinære'), 'F6 ruteplan +' + f6d.toFixed(1), 'min, F6 forsinket', row.f6mean.toFixed(1), 'min,', (100 * row.f6punct).toFixed(0) + ' % i rute, ΔJ alle', row.dJ.toFixed(2), 'Δt/dag', dHours.toFixed(0), 'NNV', npv.toFixed(2), 'sum', row.sum.toFixed(2));
  });
  fs.writeFileSync(path.join(ROOT, 'data/experiments/explore_ord2.json'), JSON.stringify({ ref: { f6mean: ref.lines.f6.d / ref.lines.f6.w, f6punct: ref.lines.f6.ok / ref.lines.f6.w }, rows }, null, 1));
}
console.log('\nreferansen: F6 forsinket', (ref.lines.f6.d / ref.lines.f6.w).toFixed(1), 'min,', (100 * ref.lines.f6.ok / ref.lines.f6.w).toFixed(0), '% i rute');
SUP.forEach(p => { const r = rows.filter(x => x.sup === p), av = k => r.reduce((a, x) => a + x[k], 0) / r.length;
  console.log((p ? 'to ordinære' : 'tre ordinære'), 'ruteplan +' + av('f6d').toFixed(1), 'min, F6', av('f6mean').toFixed(1), 'min', (100 * av('f6punct')).toFixed(0) + ' %', 'ΔJ', av('dJ').toFixed(2), 'Δt/dag', av('dHours').toFixed(0), 'NNV', av('npv').toFixed(2), 'sum', av('sum').toFixed(2)); });
console.log('FERDIG');
