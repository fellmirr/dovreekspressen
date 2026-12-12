/* Velger avgangstider for ekspressen og hvilke ordinære avganger som beholdes, slik at ruten går opp på enkeltsporet.
 * Mål: ingen forbikjøringer på enkeltsporet, ingen steder der tre eller flere tog møtes nesten samtidig,
 * togsettene går opp (fire sett i omløp), og avgangene spres over dagen.
 * Kjør: node scripts/optimize_timetable.js   Skriver data/timetable_plan.json
 */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const M = require(path.join(ROOT, 'site/model.js'));
const ROUTE = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/route.json'))).hamar;
const STK = Object.fromEntries(ROUTE.stations.map(s => [s.name, s.km]));
STK['Lillestrøm'] = 20;
const plan = M.preset('lean'), T = M.run(plan).time;
const nOrd = plan.ordDeps;

// Ekspressens stasjonstider (min etter avgang), 2 min opphold på Hamar, Lillehammer og Dombås
const TT_N = (() => { const r = [['Oslo S', 0, 0]]; let c = 0; T.segments.forEach((g, i) => { c += g.min; r.push(i < T.segments.length - 1 ? [g.to, c - 1, c + 1] : [g.to, c, c]); }); return r; })();
const TOTAL = TT_N[TT_N.length - 1][1];
const TT_S = TT_N.slice().reverse().map(r => [r[0], TOTAL - r[2], TOTAL - r[1]]);
// Ordinære tog i ruteplanen 2024/25 [K: SJ Norge]
const ORD_TT_N = [['Oslo S', 0, 0], ['Lillestrøm', 11, 11], ['Oslo lufthavn', 27, 27], ['Hamar', 68, 70], ['Lillehammer', 117, 119], ['Ringebu', 163, 163],
  ['Vinstra', 180, 180], ['Otta', 207, 207], ['Dombås', 236, 239], ['Hjerkinn', 267, 267], ['Oppdal', 304, 304], ['Berkåk', 329, 329], ['Støren', 354, 354], ['Heimdal', 386, 386], ['Trondheim S', 398, 398]];
const ORD_TT_S = [['Trondheim S', 0, 0], ['Heimdal', 13, 13], ['Støren', 50, 50], ['Berkåk', 83, 83], ['Oppdal', 109, 109], ['Hjerkinn', 142, 142], ['Dombås', 165, 172],
  ['Otta', 203, 203], ['Vinstra', 227, 227], ['Ringebu', 244, 244], ['Lillehammer', 289, 291], ['Hamar', 377, 379], ['Oslo lufthavn', 427, 427], ['Lillestrøm', 443, 443], ['Oslo S', 453, 453]];
const ORD_N = ['08:02', '10:02', '14:02', '16:02', '18:02'], ORD_S = ['05:55', '08:17', '09:52', '13:06', '15:27'];
const hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const clock = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.round(m) % 60).padStart(2, '0');

const pathOf = (dep, tt) => { const p = []; tt.forEach(r => { p.push([dep + r[1], STK[r[0]]]); if (r[2] > r[1]) p.push([dep + r[2], STK[r[0]]]); }); return p; };
const SINGLE = [STK['Hamar'] + 1, STK['Heimdal'] - 1];
// Kryssingsspor [K: Jernbanedirektoratets godsstrategi]. To ekspresser kan ikke vente på hverandre, så møtet må skje ved et spor.
const LOOPS_N = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/loops.json'))).positions;
const LOOPS = LOOPS_N.map(l => l.km);
const loopDist = km => Math.min(...LOOPS.map(k => Math.abs(k - km)));
// Møter mellom to ekspresser kan skje gratis på dobbeltsporet sør for Hamar og der begge står på Lillehammer eller Dombås.
// Ellers trengs en «flygende» kryssing: en bit dobbeltspor (ISL_LEN km) der togene passerer i fart.
const argv = k => { const a = process.argv.find(x => x.startsWith('--' + k + '=')); return a ? +a.split('=')[1] : null; };
const K_ISL = +(process.argv[2] || 0), WRITE = process.argv.includes('--write'), ISL_LEN = argv('len') ?? 6;
const NEXP = argv('exp') ?? 4, SETS = argv('sets') ?? 4;   // ekspressavganger per retning og antall togsett
const FIXLEN = process.argv.find(a => a.startsWith('--fixlen=')) ? +process.argv.find(a => a.startsWith('--fixlen=')).slice(9) : ISL_LEN;
const islLen = i => (i === 0 && process.argv.some(a => a.startsWith('--fix=')) ? FIXLEN : ISL_LEN);
const FREE = [{ name: 'Hamar–Oslo (dobbeltspor)', test: km => km <= STK['Hamar'] + 0.3 }, { name: 'Lillehammer', test: km => Math.abs(km - STK['Lillehammer']) <= 0.3 }, { name: 'Dombås', test: km => Math.abs(km - STK['Dombås']) <= 0.3 }];
function eePlace(km, isl) {
  for (const f of FREE) if (f.test(km)) return { name: f.name, d: 0 };
  for (let i = 0; i < isl.length; i++) if (Math.abs(km - isl[i]) <= islLen(i) / 2 - 0.5) return { name: 'øy' + i, d: 0 };
  const pts = [STK['Hamar'], STK['Lillehammer'], STK['Dombås'], ...isl];
  return { name: null, d: Math.min(...pts.map(p => Math.max(0, Math.abs(p - km) - (isl.includes(p) ? islLen(isl.indexOf(p)) / 2 - 0.5 : 0.3)))) };
}

// Alle kryssinger mellom to tog: tid og sted der banene krysser hverandre
function crossings(a, b) {
  const out = [];
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const t0 = Math.max(a[i - 1][0], b[j - 1][0]), t1 = Math.min(a[i][0], b[j][0]);
    if (t1 <= t0) continue;
    const pa = t => a[i - 1][1] + (a[i][1] - a[i - 1][1]) * (t - a[i - 1][0]) / Math.max(1e-9, a[i][0] - a[i - 1][0]);
    const pb = t => b[j - 1][1] + (b[j][1] - b[j - 1][1]) * (t - b[j - 1][0]) / Math.max(1e-9, b[j][0] - b[j - 1][0]);
    const d0 = pa(t0) - pb(t0), d1 = pa(t1) - pb(t1);
    if (d0 === 0 && d1 === 0) continue;
    if (d0 * d1 <= 0 && d0 !== d1) { const t = t0 + (t1 - t0) * d0 / (d0 - d1); out.push([t, pa(t)]); }
  }
  return out;
}

function evaluate(sol) {
  const trains = [];
  sol.eN.forEach(d => trains.push({ k: 'exp', dir: 'N', p: pathOf(d, TT_N) }));
  sol.eS.forEach(d => trains.push({ k: 'exp', dir: 'S', p: pathOf(d, TT_S) }));
  sol.oN.forEach(i => trains.push({ k: 'ord', dir: 'N', p: pathOf(hm(ORD_N[i]), ORD_TT_N) }));
  sol.oS.forEach(i => trains.push({ k: 'ord', dir: 'S', p: pathOf(hm(ORD_S[i]), ORD_TT_S) }));
  const events = [];
  for (let i = 0; i < trains.length; i++) for (let j = i + 1; j < trains.length; j++) {
    const a = trains[i], b = trains[j];
    crossings(a.p, b.p).forEach(([t, km]) => {
      if (km < SINGLE[0] || km > SINGLE[1]) return;
      events.push({ t, km, over: a.dir === b.dir, ee: a.k === 'exp' && b.k === 'exp', ids: [i, j] });
    });
  }
  let cost = 0;
  const overtakes = events.filter(e => e.over).length;
  cost += overtakes * 100;
  // Klynger: to hendelser innen 12 minutter og 20 km av hverandre betyr tre eller flere tog samme sted
  let clusters = 0;
  for (let i = 0; i < events.length; i++) for (let j = i + 1; j < events.length; j++)
    if (Math.abs(events[i].t - events[j].t) < 12 && Math.abs(events[i].km - events[j].km) < 20 && events[i].ids.join() !== events[j].ids.join()) clusters++;   // samme togpar to ganger er ett møte under et opphold
  cost += clusters * 40;
  // Møter mellom to ekspresser må ligge ved et kryssingsspor (innen 0,5 km)
  const isl = sol.isl || [];
  const places = new Set(); let bad = 0, offLoop = 0;
  events.filter(e => e.ee).forEach(e => { const pl = eePlace(e.km, isl); if (pl.name) places.add(pl.name); else { bad++; offLoop += pl.d; } });
  cost += bad * 400 + offLoop * 80 + places.size * 25;
  // Spredning: store hull mellom ekspressavgangene og for sene eller for tidlige avganger
  [sol.eN, sol.eS].forEach(ds => {
    const s = ds.slice().sort((x, y) => x - y);
    const maxGap = NEXP === 4 ? 330 : 1.15 * 720 / (NEXP - 1);
    for (let i = 1; i < s.length; i++) { const gap = s[i] - s[i - 1]; if (gap < 100) cost += (100 - gap) * 2; if (gap > maxGap) cost += (gap - maxGap); }
    if (s[0] > 7.5 * 60) cost += (s[0] - 450); if (s[s.length - 1] < 16.5 * 60) cost += (990 - s[s.length - 1]); if (s[s.length - 1] > 18.5 * 60) cost += (s[s.length - 1] - 1110) * 2;
  });
  // Ordinære tog: spredt over dagen
  [sol.oN.map(i => hm(ORD_N[i])), sol.oS.map(i => hm(ORD_S[i]))].forEach(ds => {
    const s = ds.slice().sort((x, y) => x - y);
    for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] < 150) cost += (150 - (s[i] - s[i - 1]));
    if (s[0] > 630) cost += 300;                 // en ordinær avgang før 10:30
    if (s[s.length - 1] < 900) cost += 300;      // og en etter 15:00
  });
  // Ekspress og ordinært tog i samme retning bør ikke gå nesten samtidig
  [[sol.eN, sol.oN.map(i => hm(ORD_N[i]))], [sol.eS, sol.oS.map(i => hm(ORD_S[i]))]].forEach(([e, o]) => {
    e.forEach(x => o.forEach(y => { const d = Math.abs(x - y); if (d < 45) cost += (45 - d) * 4; }));
  });
  return { cost, overtakes, clusters, events, offLoop, bad, places: [...places], meets: events.filter(e => !e.over).length, ee: events.filter(e => e.ee).length };
}

// Omløp: fire sett. To starter i Oslo (de to første nordover), to i Trondheim (de to første sørover).
const TURN = 25;
function feasible(sol) {
  const a = sol.eN.slice().sort((x, y) => x - y), b = sol.eS.slice().sort((x, y) => x - y);
  for (let i = 1; i < NEXP; i++) if (a[i] - a[i - 1] < 90 || b[i] - b[i - 1] < 90) return false;   // minst halvannen time mellom avgangene
  // Grådig omløp: hver avgang tar et ledig sett på avgangsstasjonen, ellers trengs et nytt sett
  const trips = [...a.map(t => ({ t, from: 'O', to: 'T' })), ...b.map(t => ({ t, from: 'T', to: 'O' }))].sort((x, y) => x.t - y.t);
  const ready = { O: [], T: [] }; let used = 0;
  for (const tr of trips) { const q = ready[tr.from], i = q.findIndex(r => r <= tr.t); if (i >= 0) q.splice(i, 1); else used++; ready[tr.to].push(tr.t + TOTAL + TURN); }
  return used <= SETS;
}

// Simulert avkjøling
function combos(n, k) { const out = []; (function rec(s, c) { if (c.length === k) { out.push(c.slice()); return; } for (let i = s; i < n; i++) { c.push(i); rec(i + 1, c); c.pop(); } })(0, []); return out; }
const CN = combos(5, nOrd), CS = combos(5, nOrd);
let rnd = +(process.argv.find(a => a.startsWith('--seed=')) || '--seed=7').slice(7); const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
const ZONE = [STK['Hamar'] + 6, STK['Heimdal'] - 6];
const FIX = process.argv.find(a => a.startsWith('--fix=')) ? +process.argv.find(a => a.startsWith('--fix=')).slice(6) : null;   // én øy låst, f.eks. ved Vinstra
const START = NEXP === 4 ? [390, 540, 780, 1065] : Array.from({ length: NEXP }, (_, i) => 390 + Math.round(i * 660 / Math.max(1, NEXP - 1)));
let cur = { eN: START.slice(), eS: START.map(x => x + 20), oN: CN[0], oS: CS[0], isl: Array.from({ length: K_ISL }, (_, i) => i === 0 && FIX !== null ? FIX : ZONE[0] + (i + 1) * (ZONE[1] - ZONE[0]) / (K_ISL + 1)) };
if (!feasible(cur)) throw new Error('startløsningen går ikke opp');
let ce = evaluate(cur), best = cur, be = ce;
for (let it = 0; it < 250000; it++) {
  const temp = 80 * Math.pow(0.99997, it), n = JSON.parse(JSON.stringify(cur)), r = rand();
  if (r < 0.35) { const i = Math.floor(rand() * NEXP); n.eN[i] += [-15, -5, -1, 1, 5, 15][Math.floor(rand() * 6)]; }
  else if (r < 0.7) { const i = Math.floor(rand() * NEXP); n.eS[i] += [-15, -5, -1, 1, 5, 15][Math.floor(rand() * 6)]; }
  else if (r < 0.8) n.oN = CN[Math.floor(rand() * CN.length)];
  else if (r < 0.9 || !K_ISL) n.oS = CS[Math.floor(rand() * CS.length)];
  else { const i = FIX !== null && K_ISL > 1 ? 1 + Math.floor(rand() * (K_ISL - 1)) : Math.floor(rand() * K_ISL); if (FIX !== null && i === 0) continue; n.isl[i] = Math.max(ZONE[0], Math.min(ZONE[1], n.isl[i] + [-8, -3, -1, 1, 3, 8][Math.floor(rand() * 6)])); }
  if (![...n.eN, ...n.eS].every(d => d >= 360 && d <= 1140) || !feasible(n)) continue;
  const ne = evaluate(n);
  if (ne.cost < ce.cost || rand() < Math.exp((ce.cost - ne.cost) / temp)) { cur = n; ce = ne; if (ne.cost < be.cost) { best = n; be = ne; } }
}
const before = evaluate({ eN: [390, 540, 780, 1065], eS: [390, 540, 780, 1065], oN: [0, 2, 4], oS: [0, 2, 4] });
const out = {
  note: 'Avgangstider valgt av scripts/optimize_timetable.js. Minutter etter midnatt.',
  expN: best.eN.slice().sort((x, y) => x - y), expS: best.eS.slice().sort((x, y) => x - y),
  ordN: best.oN.map(i => ORD_N[i]), ordS: best.oS.map(i => ORD_S[i]),
  islands: (best.isl || []).map(k => ({ km: +k.toFixed(1), near: LOOPS_N.reduce((a, l) => Math.abs(l.km - k) < Math.abs(a.km - k) ? l : a).name })),
  stats: { overtakes: be.overtakes, clusters: be.clusters, meets: be.meets, expExpMeets: be.ee, expExpNotFree: be.bad, offKm: +be.offLoop.toFixed(2), places: be.places },
  before: { overtakes: before.overtakes, clusters: before.clusters, meets: before.meets }
};
if (WRITE) fs.writeFileSync(path.join(ROOT, 'data/timetable_plan.json'), JSON.stringify(out, null, 1));
console.log('øyer:', JSON.stringify(out.islands));
console.log('ekspress nord', out.expN.map(clock).join(' '), '| sør', out.expS.map(clock).join(' '));
console.log('ordinære nord', out.ordN.join(' '), '| sør', out.ordS.join(' '));
console.log('før:', JSON.stringify(out.before), 'etter:', JSON.stringify(out.stats));
