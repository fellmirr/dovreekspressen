// Mer luft i ruteplanen for de ordinære F6-avgangene i planen: rutetillegg (sup) 5 % (standard), 8 %, 11 % og 14 %.
// Hovedoppsettet ellers (site/data/sim_tuned.json plan.opts: godsstrategien i begge, to ordinære F6 per retning (keepF6), ekspressen
// holder ikke igjen RE10 når den er forsinket (expYield re 0)). Referansen er den vanlige (site/data/sim_tuned.json).
// Hver variant optimeres to ganger; måles over 500 dager. Sum = netto nåverdi (F6-straffen = målt lengre ruteplan for de
// beholdte F6-avgangene) − forsinkelse for de reisende (3 × tidsverdi) − godstogenes forsinkelse (17 000 kr per togtime)
// − lengre planlagt kjøretid for regiontogene (persontimer, vanlig tidsverdi, select_main.js regPH)
// + passasjerdelen av ventekostnaden i netto nåverdi (legges tilbake, se model.js paxWaitPV). F6-endringen brukes med fortegn.
// Kjør: node scripts/explore_f6slack.js [gjentak]. Skriver data/experiments/explore_f6slack.json.
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure'), DM = require('./delay_metric'), { regPH } = require('./select_main.js');
const DAYS = 300, VOT = M.MARKET.vot, NDAYS = 500, REPS = +(process.argv[2] || 2), F = 3;
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const R0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim_tuned.json')));
const base = Object.assign({}, R0.plan.opts); delete base.perturb; delete base.perturbSmall;
const SUP = [5, 8, 11, 14];
const vid = p => 'f6sup' + p;
const spec = {}; SUP.forEach(p => { spec[vid(p)] = { opts: Object.assign({}, base, p === 5 ? {} : { sup: { f6: p / 100 } }), max: 1, sc: ['plan'] }; });
const specF = path.join(ROOT, 'data/experiments/spec_F6S.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
const ref = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }], { n: NDAYS }).ref;
const keptF6 = base.keepF6.filter(id => ref.sched[id] !== undefined);   // de beholdte F6-avgangene i planen (keepF6), samme id i begge
const rows = [];
for (let rep = 0; rep < REPS; rep++) {
  const tag = 'F6S_' + rep; fs.rmSync(path.join(ROOT, 'data/conv_' + tag), { recursive: true, force: true });
  cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', tag, '--fast'], { stdio: 'ignore', env: Object.assign({}, process.env, { RSEED_OFF: String(rep * 100 + 3000) }) });
  const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag + '/best.json')));
  const R = RM.measure(SUP.map(p => ({ id: vid(p), sc: 'plan', t: JSON.parse(fs.readFileSync(best[vid(p) + '|plan'])).plan })), { n: NDAYS });
  SUP.forEach(p => {
    const m = R[vid(p)], f6 = keptF6.filter(id => m.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
    const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
    const s = M.preset('lean'); s.ttOverride = expT; s.ordPenalty = f6d; const e = M.run(s).economics, npv = e.npv, waitPV = e.waitPaxPV;
    const dHours = m.hours - ref.hours, dFreight = m.freight - ref.freight;
    const delayPV = -dHours * F * VOT * DAYS / 1e9 * pv(0.01), freightPV = -dFreight * 14 / 60 * 17000 * DAYS / 1e9 * pv(0.01);
    const regHours = regPH(ref, m), regPV = -regHours * VOT * DAYS / 1e9 * pv(0.01);
    const l = m.lines.f6, row = { rep, sup: p, f6d, expT, npv, J: m.F.J, dJ: DM.pairDiff(ref.F, m.F, 'j').mean, dHours, dFreight, f6mean: l.d / l.w, f6punct: l.ok / l.w, waitPV, delayPV, freightPV, regHours, regPV, sum: npv + waitPV + delayPV + freightPV + regPV };
    rows.push(row);
    console.log(rep, 'F6-tillegg', p + ' %', 'F6 ruteplan +' + f6d.toFixed(1), 'min, F6 forsinket', row.f6mean.toFixed(1), 'min,', (100 * row.f6punct).toFixed(0) + ' % i rute, ΔJ alle', row.dJ.toFixed(2), 'Δt/dag', dHours.toFixed(0), 'region t/dag', regHours.toFixed(0), 'NNV', npv.toFixed(2), 'sum', row.sum.toFixed(2));
  });
  fs.writeFileSync(path.join(ROOT, 'data/experiments/explore_f6slack.json'), JSON.stringify({ ref: { f6mean: ref.lines.f6.d / ref.lines.f6.w, f6punct: ref.lines.f6.ok / ref.lines.f6.w }, rows }, null, 1));
}
console.log('\nreferansen: F6 forsinket', (ref.lines.f6.d / ref.lines.f6.w).toFixed(1), 'min,', (100 * ref.lines.f6.ok / ref.lines.f6.w).toFixed(0), '% i rute');
SUP.forEach(p => { const r = rows.filter(x => x.sup === p), av = k => r.reduce((a, x) => a + x[k], 0) / r.length;
  console.log('F6-tillegg', p + ' %', 'ruteplan +' + av('f6d').toFixed(1), 'min, F6', av('f6mean').toFixed(1), 'min', (100 * av('f6punct')).toFixed(0) + ' %', 'ΔJ', av('dJ').toFixed(2), 'Δt/dag', av('dHours').toFixed(0), 'region t/dag', av('regHours').toFixed(0), 'NNV', av('npv').toFixed(2), 'sum', av('sum').toFixed(2)); });
console.log('FERDIG');
