// Følsomhet: hva om forsinkelse koster mer enn i hovedscenariet (3 ganger vanlig reisetid)? For hver vekt F optimeres ruteplanene
// på nytt med tilsvarende høyere vekt på forsinkelse (OBJ_WDELAY = F og OBJ_WFREIGHT = 0,57 / F i optimeringens mål vektet etter
// reisende, SEL_W i valget av ruteplan), og planen prøves med ulik tid til møter og med eller uten ekstra kryssingsspor.
// Både referansen og planen har godsstrategiens grunnalternativ. Planen har hovedoppsettet ellers: to ordinære F6 per retning
// (keepF6) og ekspressen holder ikke igjen RE10 når den er forsinket (expYield re 0).
// Sum = netto nåverdi − forsinkelse for de reisende (F × tidsverdi) − godstogenes forsinkelse (17 000 kr per togtime)
// − lengre planlagt kjøretid for regiontogene (persontimer, vanlig tidsverdi, select_main.js regPH)
// + passasjerdelen av ventekostnaden i netto nåverdi (waitPV), som legges tilbake så de reisendes venting ikke telles to ganger.
// F6-endringen (bare de beholdte F6-avgangene) brukes med fortegn: blir F6 raskere, gir det en gevinst.
// Kjør: node scripts/explore_weight.js [gjentak]. Skriver data/experiments/explore_weight.json.
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), RM = require('./rs_measure'), DM = require('./delay_metric'), { regPH } = require('./select_main.js');
const DAYS = 300, VOT = M.MARKET.vot, NDAYS = 500, REPS = +(process.argv[2] || 2), FREIGHT_HOUR = 17000, FREIGHT_TRAINS = 14;
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const base = M.preset('lean'), ET = m => { const s = M.clone(base); s.meetAllow = m; return Math.round(M.run(s).time.total * 10) / 10; };
const GODS = ['Øyer', 'Vinstra', 'Fokstua', 'Kongsvoll', 'Ulsberg', 'Berkåk', 'Soknedal'], GODS_NEW = ['Drivstua–Oppdal'];
const FACTORS = [3, 5, 8];
const V = [];
[0, 3.2, 6.4, 9.6].forEach(m => V.push({ meet: m, loops: [] }));
[0, 6.4].forEach(m => { V.push({ meet: m, loops: ['Soknedal–Støren'] }); V.push({ meet: m, loops: ['Dovre–Dombås', 'Soknedal–Støren'] }); });
const vid = v => 'w_m' + String(v.meet).replace('.', '_') + '_' + (v.loops.join('_').replace(/–/g, '-') || 'ingen');
const label = v => `møtetid ${String(v.meet).replace('.', ',')}, ${v.loops.length ? v.loops.join(' + ') : 'ingen ekstra spor'}`;
const optsFor = v => ({ extend: GODS, newLoops: GODS_NEW.concat(v.loops), planLoops: false });
// hovedoppsettet for planen: beholdte F6-avganger og ingen venting på RE10 (site/data/sim_tuned.json plan.opts)
const KEEP_F6 = ['F6 Oslo S 08:02', 'F6 Oslo S 18:02', 'F6 Trondheim S 09:52', 'F6 Trondheim S 15:27'], PLAN_X = { keepF6: KEEP_F6, expYield: { re: 0 } };
// netto nåverdi og passasjerdelen av ventekostnaden (mrd. kr); modellen tar 1–6 spor, så 0 spor regnes lineært fra 1 og 2
function npvFor(n, expT, f6d, meet) {
  const one = k => { const s = M.clone(base); s.meetAllow = meet; s.loops = true; s.loopCount = k; s.ttOverride = expT; s.ordPenalty = f6d; const e = M.run(s).economics; return { npv: e.npv, waitPV: e.waitPaxPV }; };
  if (n >= 1) return one(n); const a = one(1), b = one(2); return { npv: a.npv + (a.npv - b.npv), waitPV: a.waitPV + (a.waitPV - b.waitPV) };
}
const rows = [];
for (const F of FACTORS) {
  const K = F / 3;
  const spec = { w_ref: { opts: optsFor({ loops: [] }), max: 1, sc: ['ref'] } };
  V.forEach(v => { spec[vid(v)] = { opts: Object.assign(optsFor(v), PLAN_X, { expTime: ET(v.meet) }), max: 1, sc: ['plan'] }; });
  const specF = path.join(ROOT, 'data/experiments/spec_W' + F + '.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
  const env = Object.assign({}, process.env, { OBJ_WDELAY: String(F), OBJ_WFREIGHT: String(0.57 / F), SEL_W: String(K) });
  for (let rep = 0; rep < REPS; rep++) {
    const tag = 'W' + F + '_' + rep;
    fs.rmSync(path.join(ROOT, 'data/conv_' + tag), { recursive: true, force: true });
    cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', tag, '--fast'], { stdio: 'ignore', env: Object.assign(env, { RSEED_OFF: String(rep * 100 + 2000) }) });
    const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag + '/best.json')));
    const cases = [{ id: 'ref', sc: 'ref', t: JSON.parse(fs.readFileSync(best['w_ref|ref'])).ref }].concat(V.map(v => ({ id: vid(v), sc: 'plan', t: JSON.parse(fs.readFileSync(best[vid(v) + '|plan'])).plan })));
    const R = RM.measure(cases, { n: NDAYS }), ref = R.ref;
    console.log(F, rep, 'referanse', 'forsinkelse', ref.F.mean.toFixed(2), 'J', ref.F.J.toFixed(2), 'gods', ref.freight.toFixed(1));
    V.forEach(v => {
      const m = R[vid(v)], exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
      const f6 = KEEP_F6.filter(id => m.sched[id] !== undefined && ref.sched[id] !== undefined), f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
      const { npv, waitPV } = npvFor(v.loops.length, expT, f6d, v.meet), dHours = m.hours - ref.hours, dFreight = m.freight - ref.freight;
      const delayPV = -dHours * F * VOT * DAYS / 1e9 * pv(0.01), freightPV = -dFreight * FREIGHT_TRAINS / 60 * FREIGHT_HOUR * DAYS / 1e9 * pv(0.01);
      const regHours = regPH(ref, m), regPV = -regHours * VOT * DAYS / 1e9 * pv(0.01);
      const row = { F, rep, id: vid(v), label: label(v), meet: v.meet, loops: v.loops, expTime: expT, f6: f6d, npv, waitPV, dHours, dJ: DM.pairDiff(ref.F, m.F, 'j').mean, dFreight, delayPV, freightPV, regHours, regPV, sum: npv + waitPV + delayPV + freightPV + regPV };
      rows.push(row);
      console.log(F, rep, label(v).padEnd(44), 'rutetid', M.fmtTime(expT), 'NNV', npv.toFixed(2), 'Δt/dag', dHours.toFixed(0), 'Δgods', dFreight.toFixed(1), 'region t/dag', regHours.toFixed(0), 'sum', row.sum.toFixed(2));
      fs.writeFileSync(path.join(ROOT, 'data/experiments/explore_weight.json'), JSON.stringify({ factors: FACTORS, rows }, null, 1));
    });
  }
}
console.log('\nsnitt over gjentak');
for (const F of FACTORS) V.forEach(v => { const r = rows.filter(x => x.F === F && x.id === vid(v)), av = k => r.reduce((a, x) => a + x[k], 0) / r.length;
  console.log('faktor', F, label(v).padEnd(44), 'rutetid', M.fmtTime(av('expTime')), 'NNV', av('npv').toFixed(2), 'Δt/dag', av('dHours').toFixed(0), 'Δgods', av('dFreight').toFixed(1), 'region t/dag', av('regHours').toFixed(0), 'sum', av('sum').toFixed(2)); });
console.log('FERDIG');
