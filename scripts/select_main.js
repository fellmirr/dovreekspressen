// Velger planen fra de nye optimeringene med og uten en tidligere rute som utgangspunkt,
// etter samme sum som hovedtallet (scripts/npv_sum.js), målt på egne frø
// (SELECT_SEED0, 300 dager), så valget ikke bruker de samme dagene som sluttmålingene. Skriver planen i site/data/sim_tuned.json.
// Kjør etter scripts/select_ref.js.
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure');
const F = 3, N = 300;
const RB = path.join(ROOT, 'site/data/sim_tuned.json'), R0 = JSON.parse(fs.readFileSync(RB)), RULE = JSON.stringify(R0.plan.opts.expYield);
const cands = [];
const add = (dir, re) => { const D = path.join(ROOT, 'data', dir); if (!fs.existsSync(D)) return; fs.readdirSync(D).filter(f => re.test(f)).forEach(f => {
  const t = JSON.parse(fs.readFileSync(path.join(D, f))).plan; if (t && t.opts && t.opts.keepF6 && JSON.stringify(t.opts.expYield) === RULE && Math.abs(t.opts.expTime - M.run(M.preset('lean')).time.total) < 0.05 && !t.opts.exp4) cands.push({ id: dir + '/' + f, t }); }); };
for (const dir of ['conv_R11','conv_R11warm']) add(dir, /^mainPlan_plan_\d+\.json$/);
const PW = require('../site/data/pax_weights.json');
const NS = require('./npv_sum');
const keep = R0.plan.opts.keepF6.filter(id => /^F6 /.test(id)), NIGHT = ['F6 Oslo S 22:50', 'F6 Trondheim S 23:17'];
const R = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }].concat(cands.map(c => ({ id: c.id, sc: 'plan', t: c.t }))), { n: N, seed0: RM.SELECT_SEED0 }), ref = R.ref;
// F6-dagavgangene i referansen: snitt planlagt kjøretid, som referansetid i økonomien (simRefAdj)
const refS = M.preset('today'); refS.icHamar = true;
// modellens rutetid ved samme rutetillegg som i simulatoren; forskjellen til ruteplanen kommer i tillegg til modellens eget tillegg (slack)
const baseTime = M.run(M.preset('lean')).time.total;
const refDay = Object.keys(ref.sched).filter(id => /^F6 /.test(id) && !NIGHT.includes(id)), refAdj = refDay.reduce((a, id) => a + ref.sched[id], 0) / refDay.length - M.travelTime(refS).total;
const rows = cands.filter(c => !R[c.id].ttMissing.length && !R[c.id].shortTurns.length && !R[c.id].stuck).map(c => {
  const m = R[c.id], f6 = keep.filter(id => m.sched[id] !== undefined && ref.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
  const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
  const s = M.preset('lean'); s.simExpAdj = expT - baseTime; s.ordPenalty = f6d; s.simRefAdj = refAdj; const e = M.run(s).economics;
  const planned = NS.plannedHours(ref, m, PW), r = NS.sum(e, { paxLines: NS.paxLines(ref.lines, m.lines, N), freightDelay: m.freight - ref.freight, planned }, F);
  return { c, rph: planned.regHours, sum: r.total, parts: r.parts, dHours: m.hours - ref.hours };
}).sort((a, b) => b.sum - a.sum);
rows.slice(0, 5).forEach(r => console.log(r.c.id.padEnd(34), 'Δt/dag', r.dHours.toFixed(0), 'region planlagt t/dag', r.rph.toFixed(0), 'sum', r.sum.toFixed(2), JSON.stringify(Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, +v.toFixed(3)])))));
R0.plan = rows[0].c.t; R0.planSource = rows[0].c.id; R0.regPlannedHours = rows[0].rph;   // brukes i rapportens hovedtall
fs.writeFileSync(RB, JSON.stringify(R0, null, 1));
console.log('valgt', rows[0].c.id, 'av', cands.length);
