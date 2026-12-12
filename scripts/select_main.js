// Velger hovedruteplanen for planen blant kandidatene fra optimeringen (data/conv_R9 mainPlan, og data/conv_YLD_* med samme regel),
// etter samme sum som hovedtallet (scripts/npv_sum.js), målt på egne frø
// (SELECT_SEED0, 300 dager), så valget ikke bruker de samme dagene som sluttmålingene. Skriver planen i data/r_base.json
// og site/data/sim_tuned.json. Kjør etter scripts/assemble_R9.js: node scripts/select_main.js
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure');
const DAYS = 300, VOT = M.MARKET.vot, F = 3, N = 300;
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const RB = path.join(ROOT, 'data/r_base.json'), R0 = JSON.parse(fs.readFileSync(RB)), RULE = JSON.stringify(R0.plan.opts.expYield);
const cands = [];
const add = (dir, re) => { const D = path.join(ROOT, 'data', dir); if (!fs.existsSync(D)) return; fs.readdirSync(D).filter(f => re.test(f)).forEach(f => {
  const t = JSON.parse(fs.readFileSync(path.join(D, f))).plan; if (t && t.opts && t.opts.keepF6 && JSON.stringify(t.opts.expYield) === RULE && Math.abs(t.opts.expTime - 323.4) < 0.05 && !t.opts.exp4) cands.push({ id: dir + '/' + f, t }); }); };
add('conv_R9', /^mainPlan_plan_\d+\.json$/); add('conv_R10', /^mainPlan_plan_\d+\.json$/); fs.readdirSync(path.join(ROOT, 'data')).filter(d => /^conv_YLD_/.test(d)).forEach(d => add(d, /_plan_\d+\.json$/));
// Planlagt kjøretid for regiontogene (RE10, R70, R60): endringen i personminutter per dag, vektet med reisende per tog
// (data/pax_weights.json, kategori). Brukes av utforskningsskriptene. Hovedtallet bruker scripts/npv_sum.js (med nattogene).
const PW = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pax_weights.json'))), CATW = { RE10: PW.cat.re, R70: PW.cat.R70, R60: PW.cat.R60 };
const regPH = (a, b) => { let s = 0; const tot = m => { const o = {}; for (const id in m.sched) { const k = id.split(' ')[0]; if (CATW[k]) o[k] = (o[k] || 0) + m.sched[id]; } return o; }; const A = tot(a), B = tot(b); for (const k in CATW) s += ((B[k] || 0) - (A[k] || 0)) * CATW[k]; return s / 60; };
module.exports = { regPH };
if (require.main !== module) return;
const NS = require('./npv_sum');
const keep = R0.plan.opts.keepF6.filter(id => /^F6 /.test(id)), NIGHT = ['F6 Oslo S 22:50', 'F6 Trondheim S 23:17'];
const R = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }].concat(cands.map(c => ({ id: c.id, sc: 'plan', t: c.t }))), { n: N, seed0: RM.SELECT_SEED0 }), ref = R.ref;
// F6-dagavgangene i referansen: snitt planlagt kjøretid, som referansetid i økonomien (simRefAdj)
const refS = M.preset('today'); refS.icHamar = true;
// modellens rutetid ved simulatorens 3 % tillegg; forskjellen til ruteplanen kommer i tillegg til modellens eget tillegg (slack)
const T3 = M.run(Object.assign(M.preset('lean'), { slack: 3 })).time.total;
const refDay = Object.keys(ref.sched).filter(id => /^F6 /.test(id) && !NIGHT.includes(id)), refAdj = refDay.reduce((a, id) => a + ref.sched[id], 0) / refDay.length - M.travelTime(refS).total;
const rows = cands.map(c => {
  const m = R[c.id], f6 = keep.filter(id => m.sched[id] !== undefined && ref.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
  const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
  const s = M.preset('lean'); s.simExpAdj = expT - T3; s.ordPenalty = f6d; s.simRefAdj = refAdj; const e = M.run(s).economics;
  const planned = NS.plannedHours(ref, m, PW), r = NS.sum(e, { paxLines: NS.paxLines(ref.lines, m.lines, N), freightDelay: m.freight - ref.freight, planned }, F);
  return { c, rph: planned.regHours, sum: r.total, parts: r.parts, dHours: m.hours - ref.hours };
}).sort((a, b) => b.sum - a.sum);
rows.slice(0, 5).forEach(r => console.log(r.c.id.padEnd(34), 'Δt/dag', r.dHours.toFixed(0), 'region planlagt t/dag', r.rph.toFixed(0), 'sum', r.sum.toFixed(2), JSON.stringify(Object.fromEntries(Object.entries(r.parts).map(([k, v]) => [k, +v.toFixed(3)])))));
R0.plan = rows[0].c.t; R0.planSource = rows[0].c.id; R0.regPlannedHours = rows[0].rph;   // brukes i rapportens hovedtall
fs.writeFileSync(RB, JSON.stringify(R0, null, 1)); fs.copyFileSync(RB, path.join(ROOT, 'site/data/sim_tuned.json'));
console.log('valgt', rows[0].c.id, 'av', cands.length);
