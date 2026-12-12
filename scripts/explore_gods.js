// Ekstra kryssingsspor for ekspressen utover godsstrategien. Både referansen og planen har grunnalternativet i godsstrategien
// (forlengede spor på Øyer, Vinstra, Fokstua, Kongsvoll, Ulsberg, Berkåk og Soknedal, og nytt spor mellom Drivstua og Oppdal).
// Planen får 0, 1 eller 2 ekstra spor: et kort spor forlenges, eller et nytt spor bygges (steder fra godsstrategiens større alternativer).
// Planen har hovedoppsettet ellers: to ordinære F6 per retning (keepF6) og ekspressen holder ikke igjen RE10 når den er forsinket
// (expYield re 0). Møtetid 0 i ekspressens ruteplan. Hver variant optimeres flere ganger med ulike startfrø (converge_timetables --fast,
// RSEED_OFF), måles over 500 dager parvis mot referansen (også godstogene), og får netto nåverdi med bare de ekstra sporene som kostnad.
// Kjør: node scripts/explore_gods.js <steg: 1|2> [gjentak] [par som JSON for steg 2, f.eks. '[["Dombås","Hovin"]]']
// Sum = netto nåverdi + passasjerdelen av ventekostnaden (legges tilbake, se model.js paxWaitPV) − forsinkelse for de reisende
// (3 × tidsverdi) − godstogenes forsinkelse (17 000 kr per togtime) − lengre planlagt kjøretid for regiontogene (persontimer,
// vanlig tidsverdi, select_main.js regPH). F6-endringen (bare de beholdte F6-avgangene) brukes med fortegn.
// Skriver data/experiments/explore_gods_<steg>.json. Et nytt spor er regnet å koste det samme som en forlengelse [A].
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js'), S = require(ROOT + '/site/railsim_wasm.js'), D = JSON.parse(fs.readFileSync(ROOT + '/site/data/sim.json'));
const RM = require('./rs_measure'), DM = require('./delay_metric'), PW = JSON.parse(fs.readFileSync(ROOT + '/data/pax_weights.json')), pw = DM.weightFn(PW);
const { regPH } = require('./select_main.js');
const DELAY_FACTOR = 3, DAYS = 300, VOT = M.MARKET.vot, NDAYS = 500, FREIGHT_HOUR = 17000, FREIGHT_TRAINS = 14;
const STEP = process.argv[2] || '1', REPS = +(process.argv[3] || 2);
const pv = g => { let f = 0, d = 1; for (let y = 1; y <= 75; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };
const base = M.preset('lean'), s0 = M.clone(base); s0.meetAllow = 0; const ET = Math.round(M.run(s0).time.total * 10) / 10;
const GODS = ['Øyer', 'Vinstra', 'Fokstua', 'Kongsvoll', 'Ulsberg', 'Berkåk', 'Soknedal'];
const GODS_NEW = ['Drivstua–Oppdal'];
const EXT = ['Dombås', 'Ringebu', 'Losna', 'Hovin', 'Lundamo', 'Nypan', 'Selsbakk'];   // korte spor som ikke forlenges i noen godsplan
const NEW = ['Fåberg–Øyer', 'Øyer–Tretten', 'Tretten–Losna', 'Vinstra–Kvam', 'Sjoa–Otta', 'Sel–Brennhaug', 'Dovre–Dombås', 'Dombås–Fokstua', 'Kongsvoll–Drivstua', 'Fagerhaug–Ulsberg', 'Soknedal–Støren'];
const CAND = EXT.concat(NEW);
const optsFor = L => ({ extend: GODS.concat(L.filter(x => EXT.includes(x))), newLoops: GODS_NEW.concat(L.filter(x => NEW.includes(x))), planLoops: false });
// hovedoppsettet for planen: beholdte F6-avganger og ingen venting på RE10 (data/r_base.json plan.opts)
const KEEP_F6 = ['F6 Oslo S 08:02', 'F6 Oslo S 18:02', 'F6 Trondheim S 09:52', 'F6 Trondheim S 15:27'], PLAN_X = { keepF6: KEEP_F6, expYield: { re: 0 } };
const sets = STEP === '1' ? [[]].concat(CAND.map(c => [c])) : [[]].concat(JSON.parse(process.argv[4]));
const vid = L => 'g_' + (L.join('_').replace(/–/g, '-') || 'ingen');
const spec = { g_ref: { opts: optsFor([]), max: 1, sc: ['ref'] } };
sets.forEach(L => { spec[vid(L)] = { opts: Object.assign(optsFor(L), PLAN_X, { expTime: ET }), max: 1, sc: ['plan'] }; });
const specF = path.join(ROOT, 'data/experiments/spec_G' + STEP + '.json'); fs.writeFileSync(specF, JSON.stringify(spec, null, 1));
function measure(sc, t) {   // i Rust-motoren (scripts/rs_measure.js), samme tall som JavaScript-målingen
  const r = RM.measure([{ id: 'm', sc, t }], { n: NDAYS }).m;
  return { sched: r.sched, F: r.F, mean: r.F.mean, J: r.F.J, hours: r.hours, freight: r.freight };
}
// netto nåverdi med n ekstra spor: modellen tar 1–6 spor, så 0 spor regnes lineært fra 1 og 2
function npvFor(n, expT, f6d) {
  const one = k => { const s = M.clone(base); s.meetAllow = 0; s.loops = true; s.loopCount = k; s.ttOverride = expT; s.ordPenalty = f6d; const e = M.run(s).economics; return { npv: e.npv, waitPV: e.waitPaxPV }; };
  if (n >= 1) return one(n); const a = one(1), b = one(2); return { npv: a.npv + (a.npv - b.npv), waitPV: a.waitPV + (a.waitPV - b.waitPV) };
}
const rows = [];
for (let rep = 0; rep < REPS; rep++) {
  const tag = 'G' + STEP + '_' + rep;
  cp.execFileSync('node', [path.join(__dirname, 'converge_timetables.js'), '--spec', specF, '--tag', tag, '--fast'], { stdio: 'ignore', env: Object.assign({}, process.env, { RSEED_OFF: String(rep * 100 + +(process.env.REP_OFF || 0)) }) });
  const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag + '/best.json')));
  const ref = measure('ref', JSON.parse(fs.readFileSync(best['g_ref|ref'])).ref);
  console.log(rep, 'referanse med godsstrategien', 'forsinkelse', ref.mean.toFixed(2), 'J', ref.J.toFixed(2), 'gods', ref.freight.toFixed(1), 'min');
  sets.forEach(L => {
    const t = JSON.parse(fs.readFileSync(best[vid(L) + '|plan'])).plan, m = measure('plan', t);
    const exps = Object.keys(m.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + m.sched[id], 0) / exps.length;
    const f6 = KEEP_F6.filter(id => m.sched[id] !== undefined && ref.sched[id] !== undefined),   // beholdte F6-avganger, samme id i begge
      f6d = f6.reduce((a, id) => a + m.sched[id] - ref.sched[id], 0) / f6.length;
    const { npv, waitPV } = npvFor(L.length, expT, f6d), delayPV = -(m.hours - ref.hours) * DELAY_FACTOR * VOT * DAYS / 1e9 * pv(0.01), dJ = DM.pairDiff(ref.F, m.F, 'j');
    const freightPV = -(m.freight - ref.freight) * FREIGHT_TRAINS / 60 * FREIGHT_HOUR * DAYS / 1e9 * pv(0.01), regHours = regPH(ref, m), regPV = -regHours * VOT * DAYS / 1e9 * pv(0.01);
    const row = { rep, id: vid(L), loops: L, expTime: expT, f6: f6d, npv, waitPV, mean: m.mean, J: m.J, dJ, dHours: m.hours - ref.hours, delayPV, freightPV, regHours, regPV, sum: npv + waitPV + delayPV + freightPV + regPV, freight: m.freight, dFreight: m.freight - ref.freight };
    rows.push(row);
    console.log(rep, (L.join(', ') || 'ingen ekstra').padEnd(22), 'rutetid', M.fmtTime(expT), 'F6', f6d.toFixed(1), 'NNV', npv.toFixed(2), 'ΔJ', dJ.mean.toFixed(2), '±', ((dJ.hi - dJ.lo) / 2).toFixed(2), 'Δt/dag', row.dHours.toFixed(0), 'kost', delayPV.toFixed(2), 'region t/dag', regHours.toFixed(0), 'sum', row.sum.toFixed(2), 'Δgods', row.dFreight.toFixed(1), 'min');
    fs.writeFileSync(path.join(ROOT, 'data/experiments/explore_gods_' + STEP + '.json'), JSON.stringify({ gods: GODS, godsNew: GODS_NEW, expTime: ET, rows }, null, 1));
  });
}
console.log('\nsnitt over gjentak');
sets.forEach(L => { const r = rows.filter(x => x.id === vid(L)), av = k => r.reduce((a, x) => a + x[k], 0) / r.length, sd = k => Math.sqrt(r.reduce((a, x) => a + (x[k] - av(k)) ** 2, 0) / Math.max(1, r.length - 1));
  console.log((L.join(', ') || 'ingen ekstra').padEnd(22), 'rutetid', M.fmtTime(av('expTime')), 'NNV', av('npv').toFixed(2), 'region t/dag', av('regHours').toFixed(0), 'Δt/dag', av('dHours').toFixed(0), '±', sd('dHours').toFixed(0), 'sum', av('sum').toFixed(2), '±', sd('sum').toFixed(2), 'Δgods', av('dFreight').toFixed(1), 'min'); });
console.log('FERDIG');
