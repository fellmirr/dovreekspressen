// Velger den beste ruteplanen for oppsettet med to ordinære F6-dagavganger og ett dobbelt ekspressett morgen og kveld,
// blant alle kandidatene fra optimeringsrundene (data/conv_ORD2_*, MIX_*, YLD_*, WARM; bare ekspressens standard rutetid).
// Valget gjøres på egne frø (SELECT_SEED0, 300 dager) etter samme sum som sluttmålingen; vinnerne måles så på sluttfrøene
// (EVAL_SEED0, 500 dager). Slik blir ikke tilfeldig flaks i optimeringen med i sluttallet. Kjør: node scripts/select_ord2.js
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure');
const DAYS = 300, VOT = M.MARKET.vot, F = 3;
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const R0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim_tuned.json')));
const KEEP2 = ['F6 Oslo S 08:02', 'F6 Oslo S 18:02', 'F6 Trondheim S 09:52', 'F6 Trondheim S 15:27'];
const cands = [];
fs.readdirSync(path.join(ROOT, 'data')).filter(d => /^conv_(ORD2|MIX|YLD|WARM)/.test(d)).forEach(d => {
  fs.readdirSync(path.join(ROOT, 'data', d)).filter(f => /_plan_\d+\.json$/.test(f)).forEach(f => {
    const file = path.join(ROOT, 'data', d, f), t = JSON.parse(fs.readFileSync(file)).plan;
    if (!t || !t.opts || !t.opts.keepF6 || Math.abs((t.opts.expTime || 0) - 323.4) > 0.05) return;
    cands.push({ id: d + '/' + f, t, rule: t.opts.expYield ? JSON.stringify(t.opts.expYield) : 'ingen' });
  });
});
function score(R, ref, c, n) {
  const m = R[c.id], f6 = KEEP2.filter(id => m.sched[id] !== undefined && ref.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
  const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
  const s = M.preset('lean'); s.ordDeps = 2; s.doubleDeps = 1; s.ttOverride = expT; s.ordPenalty = f6d; const e = M.run(s).economics;
  const dHours = m.hours + 0.5 * m.lines.f6.d / n / 60 - ref.hours, dFreight = m.freight - ref.freight;
  const delayPV = -dHours * F * VOT * DAYS / 1e9 * pv(0.01), freightPV = -dFreight * 14 / 60 * 17000 * DAYS / 1e9 * pv(0.01);
  return { id: c.id, rule: c.rule, expT, f6d, npv: e.npv, dHours, dFreight, sum: e.npv + e.waitPaxPV + delayPV + freightPV };
}
console.log(cands.length, 'kandidater');
const sel = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }].concat(cands.map(c => ({ id: c.id, sc: 'plan', t: c.t }))), { n: 300, seed0: RM.SELECT_SEED0 });
const ranked = cands.map(c => score(sel, sel.ref, c, 300)).sort((a, b) => b.sum - a.sum);
ranked.slice(0, 8).forEach(r => console.log('utvalg', r.id.padEnd(34), r.rule.padEnd(10), 'Δt/dag', r.dHours.toFixed(0), 'NNV', r.npv.toFixed(2), 'sum', r.sum.toFixed(2)));
const top = ranked.slice(0, 5), byId = {}; cands.forEach(c => { byId[c.id] = c; });
const ev = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }].concat(top.map(r => ({ id: r.id, sc: 'plan', t: byId[r.id].t }))), { n: 500 });
const out = top.map(r => score(ev, ev.ref, byId[r.id], 500));
out.forEach(r => console.log('slutt ', r.id.padEnd(34), r.rule.padEnd(10), 'rutetid', M.fmtTime(r.expT), 'F6 ' + r.f6d.toFixed(1), 'Δt/dag', r.dHours.toFixed(0), 'gods', r.dFreight.toFixed(1), 'NNV', r.npv.toFixed(2), 'sum', r.sum.toFixed(2)));
fs.writeFileSync(path.join(ROOT, 'data/experiments/select_ord2.json'), JSON.stringify({ n: cands.length, ranked, final: out }, null, 1));
console.log('FERDIG');
