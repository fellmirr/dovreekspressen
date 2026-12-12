// Fire ekspressavganger per retning (exp4: Oslo S 14:15 og Trondheim S 09:25 i tillegg), to ordinære F6-dagavganger per retning,
// ett dobbelt ekspressett morgen og kveld (bare i økonomimodellen). Regel for RE10: ingen, eller ekspressen slipper RE10 når den er
// mer enn 0 eller 3 min forsinket. Optimeres flere ganger; den beste ruteplanen velges blant alle kandidatene på egne frø
// (SELECT_SEED0, 300 dager) og måles på sluttfrøene (500 dager), som scripts/select_ord2.js.
// Kjør: node scripts/explore_exp4.js [gjentak]. Skriver data/experiments/explore_exp4.json.
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure');
const DAYS = 300, VOT = M.MARKET.vot, REPS = +(process.argv[2] || 3), F = 3;
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const R0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/r_base.json')));
const base = Object.assign({}, R0.plan.opts); delete base.perturb; delete base.perturbSmall;
const KEEP2 = ['F6 Oslo S 08:02', 'F6 Oslo S 18:02', 'F6 Trondheim S 09:52', 'F6 Trondheim S 15:27'];
const V = [{ id: 'e4' }, { id: 'e4re0', y: 0 }, { id: 'e4re3', y: 3 }];
const spec = {}; V.forEach(v => { spec[v.id] = { opts: Object.assign({}, base, { keepF6: KEEP2, exp4: true }, v.y !== undefined ? { expYield: { re: v.y } } : {}), max: 1, sc: ['plan'] }; });
const specF = path.join(ROOT, 'data/experiments/spec_E4.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
for (let rep = 0; rep < REPS; rep++) {
  const tag = 'E4_' + rep; fs.rmSync(path.join(ROOT, 'data/conv_' + tag), { recursive: true, force: true });
  cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', tag, '--fast'], { stdio: 'ignore', env: Object.assign({}, process.env, { RAILSIM_WFREIGHT: '0.1', RSEED_OFF: String(rep * 173 + 11000) }) });
  console.log('gjentak', rep, 'ferdig');
}
const cands = [];
fs.readdirSync(path.join(ROOT, 'data')).filter(d => /^conv_E4_/.test(d)).forEach(d => fs.readdirSync(path.join(ROOT, 'data', d)).filter(f => /_plan_\d+\.json$/.test(f)).forEach(f => {
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', d, f))).plan; if (t && t.opts && t.opts.exp4) cands.push({ id: d + '/' + f, t, rule: t.opts.expYield ? JSON.stringify(t.opts.expYield) : 'ingen' });
}));
function score(R, ref, c, n) {
  const m = R[c.id], f6 = KEEP2.filter(id => m.sched[id] !== undefined && ref.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
  const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
  const s = M.preset('lean'); s.perDir = 4; s.ordDeps = 2; s.doubleDeps = 1; s.ttOverride = expT; s.ordPenalty = f6d; const e = M.run(s).economics;
  const dHours = m.hours + 0.5 * m.lines.f6.d / n / 60 - ref.hours, dFreight = m.freight - ref.freight;
  const delayPV = -dHours * F * VOT * DAYS / 1e9 * pv(0.01), freightPV = -dFreight * 14 / 60 * 17000 * DAYS / 1e9 * pv(0.01);
  const le = m.lines.exp, lf = m.lines.f6;
  return { id: c.id, rule: c.rule, expT, f6d, npv: e.npv, dHours, dFreight, exp: le.d / le.w, f6: lf.d / lf.w, sum: e.npv + e.waitPaxPV + delayPV + freightPV };
}
console.log(cands.length, 'kandidater');
const sel = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }].concat(cands.map(c => ({ id: c.id, sc: 'plan', t: c.t }))), { n: 300, seed0: RM.SELECT_SEED0 });
const ranked = cands.map(c => score(sel, sel.ref, c, 300)).sort((a, b) => b.sum - a.sum), byId = {}; cands.forEach(c => { byId[c.id] = c; });
ranked.slice(0, 8).forEach(r => console.log('utvalg', r.id.padEnd(28), r.rule.padEnd(9), 'Δt/dag', r.dHours.toFixed(0), 'NNV', r.npv.toFixed(2), 'sum', r.sum.toFixed(2)));
const top = ranked.slice(0, 5);
const ev = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }].concat(top.map(r => ({ id: r.id, sc: 'plan', t: byId[r.id].t }))), { n: 500 });
const out = top.map(r => score(ev, ev.ref, byId[r.id], 500));
out.forEach(r => console.log('slutt ', r.id.padEnd(28), r.rule.padEnd(9), 'rutetid', M.fmtTime(r.expT), 'eksp', r.exp.toFixed(1), 'F6', r.f6.toFixed(1), 'F6 rute ' + r.f6d.toFixed(1), 'Δt/dag', r.dHours.toFixed(0), 'gods', r.dFreight.toFixed(1), 'NNV', r.npv.toFixed(2), 'sum', r.sum.toFixed(2)));
fs.writeFileSync(path.join(ROOT, 'data/experiments/explore_exp4.json'), JSON.stringify({ n: cands.length, ranked, final: out }, null, 1));
console.log('FERDIG');
