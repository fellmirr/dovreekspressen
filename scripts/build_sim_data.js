// Bygger site/data/sim.json: infrastruktur, fart, høyder og togruter for trafikksimulatoren.
// Kilder: OpenStreetMap (trasé og fartsgrenser), Jernbanedirektoratets godsstrategi (kryssingsspor),
// Entur (ruteplan for persontog en hverdag), Wikipedia/Bane NOR (høyder), godsstrategien og Heggstadmoen-studien (gods).
// Kjør: node scripts/build_sim_data.js [dato]   (dato må finnes i data/entur/dovre_<dato>.json, se scripts/fetch_entur.py)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const M = require(path.join(ROOT, 'site/model.js'));
const ROUTE = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/route.json'))).hamar;   // med dobbeltspor til Hamar, som kommer uansett
const LOOPS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/loops.json')));
const TTP = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/timetable_plan.json')));
const DAY = process.argv[2] || '2026-11-24';
const ENTUR = JSON.parse(fs.readFileSync(path.join(ROOT, `data/entur/dovre_${DAY}.json`)));

// ---------------------------------------------------------------- projeksjon av stasjoner på traseen
const P = ROUTE.points, rad = Math.PI / 180;
function project(lat, lon) {
  let best = { d: 1e9, km: 0 };
  const kx = 111.32 * Math.cos(lat * rad), ky = 110.57;
  for (let i = 1; i < P.length; i++) {
    const ax = (P[i - 1][0] - lon) * kx, ay = (P[i - 1][1] - lat) * ky, bx = (P[i][0] - lon) * kx, by = (P[i][1] - lat) * ky;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const u = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
    const px = ax + u * dx, py = ay + u * dy, d = Math.sqrt(px * px + py * py);
    if (d < best.d) best = { d, km: P[i - 1][2] + u * (P[i][2] - P[i - 1][2]) };
  }
  return best;
}
const base = n => n.replace(/ (stasjon|station|skysstasjon)$/, '').replace(' lufthavn', ' lufthavn');

// ---------------------------------------------------------------- noder
// Kryssingsspor Hamar–Heimdal fra godsstrategien. Lengde er sporets brukbare lengde i meter.
const E14 = ['Otta', 'Oppdal', 'Hjerkinn', 'Dovre', 'Brennhaug', 'Søberg'];   // forlenges i vedtatt godspakke [K: kapasitetsnotatet]
const nodes = LOOPS.positions.filter(l => l.length > 0).map(l => ({ name: l.name, km: l.km, len: l.length, tracks: 2, kind: 'loop', e14: E14.includes(l.name) }));
// Stasjoner med flere enn to spor [K: Wikipedia, antall plattformspor; ellers A: to spor]
// Togspor i dag etter Bane NORs stasjonssider (orv.banenor.no): ekstra togspor, og hvor mange av dem som er korte (bare for persontog som får plass).
// Brukes med opt.realTracks. Otta og Dombås: lengden på de korte sporene er ikke funnet, 200 m antatt [A].
const REAL = { Oppdal: [4, 2, 214], Otta: [4, 2, 200], 'Støren': [4, 0, 0], 'Dombås': [4, 1, 200] };
const TRACKS = { Lillehammer: 3, 'Dombås': 3, 'Støren': 3, Heimdal: 3, Hamar: 5, Melhus: 3, Ler: 3, Lundamo: 3 };   // Melhus, Ler og Lundamo: vendespor for Trønderbanen antatt [A]
const stops = {};
ENTUR.journeys.forEach(j => j.passingTimes.forEach(p => { const s = p.quay.stopPlace; stops[s.name] = s; }));
const onRoute = {};
Object.values(stops).forEach(s => {
  const pr = project(s.latitude, s.longitude), nm = base(s.name);
  if (pr.d > 0.8) return;
  if (pr.km > ROUTE.totalKm - 0.3 && nm !== 'Trondheim S') return;
  onRoute[s.name] = { name: nm, km: pr.km };
});
// Hamar ligger i godsstrategiens liste; resten av stasjonene sør for Hamar og nord for Heimdal legges til
Object.values(onRoute).forEach(s => {
  const same = nodes.find(n => n.name === s.name) || nodes.find(n => Math.abs(n.km - s.km) < 0.6);
  if (same) { s.node = same.name; return; }
  nodes.push({ name: s.name, km: s.km, len: 0, tracks: 1, kind: 'halt' });
  s.node = s.name;
});
// Nye kryssingsspor fra godsstrategien [K: Godsstrategi – kapasitetsdimensjonering, oppsummering Oslo–Trondheim II]. Dokumentet sier bare
// «mellom» to stasjoner, så sporet legges midt mellom dem [A]. Nodene ligger i data som sovende holdeplasser uten stopp (ingen virkning),
// og blir kryssingsspor bare med opt.newLoops. «Drivstua–Oppdal» er i grunnalternativet; de andre er fra de større alternativene.
const NEW_LOOPS = [['Drivstua', 'Oppdal'], ['Fåberg', 'Øyer'], ['Øyer', 'Tretten'], ['Tretten', 'Losna'], ['Vinstra', 'Kvam'], ['Sjoa', 'Otta'], ['Sel', 'Brennhaug'],
  ['Dovre', 'Dombås'], ['Dombås', 'Fokstua'], ['Kongsvoll', 'Drivstua'], ['Fagerhaug', 'Ulsberg'], ['Soknedal', 'Støren']];
NEW_LOOPS.forEach(([a, b]) => { const A = nodes.find(n => n.name === a), B = nodes.find(n => n.name === b); if (!A || !B) throw new Error('mangler ' + a + '/' + b);
  let km = (A.km + B.km) / 2; const near = nodes.find(n => Math.abs(n.km - km) < 1); if (near) km = near.km < km ? near.km + 1.5 : near.km - 1.5;
  nodes.push({ name: a + '–' + b, km, len: 0, tracks: 1, kind: 'halt', newLoop: true }); });
if (!nodes.find(n => n.name === 'Oslo S')) nodes.push({ name: 'Oslo S', km: 0, len: 2000, tracks: 10, kind: 'end' });
nodes.sort((a, b) => a.km - b.km);
const HAMAR = nodes.find(n => n.name === 'Hamar').km, MARIENBORG = (nodes.find(n => n.name === 'Marienborg') || {}).km;
nodes.forEach(n => {
  if (TRACKS[n.name]) n.tracks = TRACKS[n.name];
  if (REAL[n.name]) Object.assign(n, { tracksReal: REAL[n.name][0], shortTracks: REAL[n.name][1], shortLen: REAL[n.name][2] });
  if (n.name === 'Oslo S') Object.assign(n, { kind: 'end', tracks: 10, len: 2000 });
  if (n.name === 'Trondheim S') Object.assign(n, { kind: 'end', tracks: 8, len: 2000 });
  if (n.km <= HAMAR + 0.1 || (MARIENBORG && n.km >= MARIENBORG - 0.1)) { n.dbl = true; if (n.kind === 'halt') { n.kind = 'station'; n.tracks = 2; n.len = 400; } }
  // Selsbakk og Marienborg: kryssingsmulighet antatt [A]; Heimdal–Marienborg er enkeltspor i dag [K: kapasitetsnotatet]
  // Melhus: ny stasjonsutforming og forlenget kryssingsspor i effektpakken E19 (Flere tog på Trønderbanen) [K: kapasitetsnotatet; lengde antatt 900 m]
  if (n.name === 'Melhus') Object.assign(n, { len: Math.max(n.len, 900), e19: true });
  if (n.name === 'Selsbakk') Object.assign(n, { kind: 'loop', tracks: 2, len: 400, assumed: true });
  if (n.name === 'Marienborg') Object.assign(n, { kind: 'loop', tracks: 3, len: 600, assumed: true });
});
nodes.forEach(n => { n.km = +n.km.toFixed(2); });
// Lenker: dobbeltspor Oslo S–Hamar og Marienborg–Trondheim S, ellers enkeltspor
const links = nodes.slice(1).map((n, i) => ({ a: i, b: i + 1, dbl: !!(nodes[i].dbl && n.dbl) }));

// ---------------------------------------------------------------- høyder (moh.) [K: Wikipedia, stasjonsartikler og tabellen i artikkelen om Dovrebanen]
const ELEV = { 'Oslo S': 3.7, Eidsvoll: 127.2, Hamar: 127, Lillehammer: 179.5, Ringebu: 197.1, Vinstra: 241.4, Otta: 287.7, Dovre: 485.3, 'Dombås': 659.3,
  Fokstua: 952, Hjerkinn: 1017, Kongsvoll: 886.5, Drivstua: 690.7, Oppdal: 544.9, 'Berkåk': 450.6, 'Støren': 66, Heimdal: 143.5, 'Trondheim S': 5.1 };
const elev = Object.entries(ELEV).map(([n, h]) => { const nd = nodes.find(x => x.name === n); return nd ? [nd.km, h] : null; }).filter(Boolean).sort((a, b) => a[0] - b[0]);
// Toppunktet 1024 m ved km 382,7 nord for Hjerkinn [K: Wikipedia]
elev.push([nodes.find(n => n.name === 'Hjerkinn').km + 3.5, 1024.4]); elev.sort((a, b) => a[0] - b[0]);

// ---------------------------------------------------------------- persontog fra Entur
const hm = s => { const [h, m, x] = s.split(':').map(Number); return h * 60 + m + (x || 0) / 60; };
function category(code, dep) {
  if (code === 'F6') return dep >= 21 * 60 || dep < 3 * 60 ? 'night' : 'f6';
  if (code === 'RE10' || code === 'RE11') return 're';
  if (code === 'R60' || code === 'R70' || code === 'R71') return 'reg';
  return null;
}
const trains = [];
ENTUR.journeys.forEach(j => {
  const code = j.line.publicCode;
  // lengste sammenhengende del av turen langs traseen
  let runs = [], cur = [];
  // Stopp litt utenfor den nye traseen (som Tangen på den gamle linjen til Hamar) hoppes over; stopp langt unna bryter turen
  j.passingTimes.forEach(p => { const sp = p.quay.stopPlace, s = onRoute[sp.name]; if (s) cur.push({ p, s }); else if (project(sp.latitude, sp.longitude).d > 4) { if (cur.length) runs.push(cur); cur = []; } });
  if (cur.length) runs.push(cur);
  const run = runs.sort((a, b) => b.length - a.length)[0];
  if (!run || run.length < 2) return;
  let last = -1, add = 0;
  const calls = run.map(({ p, s }) => {
    let arr = p.arrival.time ? hm(p.arrival.time) : null, dep = p.departure.time ? hm(p.departure.time) : null;
    if (arr === null) arr = dep; if (dep === null) dep = arr;
    if (arr + add < last - 600) add += 1440;
    arr += add; if (dep + add < arr) dep += 1440; dep += add; last = dep;
    return { node: s.node, arr: +arr.toFixed(2), dep: +dep.toFixed(2) };
  });
  const km = c => nodes.find(n => n.name === c.node).km;
  if (km(calls[0]) === km(calls[calls.length - 1])) return;
  const cat = category(code, calls[0].dep);
  if (!cat) return;
  if (cat === 'reg' && Math.max(...calls.map(km)) < HAMAR + 1 && Math.min(...calls.map(km)) < HAMAR + 1) return;   // Rørosbanen sør for Hamar
  trains.push({ id: code + ' ' + calls[0].node + ' ' + String(Math.floor(calls[0].dep / 60 % 24)).padStart(2, '0') + ':' + String(Math.round(calls[0].dep % 60)).padStart(2, '0'),
    line: code, cat, dir: km(calls[calls.length - 1]) > km(calls[0]) ? 'N' : 'S', calls, src: 'entur' });
});

// ---------------------------------------------------------------- ekspressen (planen)
const plan = M.run(M.preset('lean'));
const seg = plan.time.segments;   // Oslo S–Hamar–Lillehammer–Dombås–Trondheim S, min med opphold
const expCalls = (dep, dir) => {
  const st = ['Oslo S', 'Hamar', 'Lillehammer', 'Dombås', 'Trondheim S'], out = [];
  let t = 0; const cum = [0]; seg.forEach(g => { t += g.min; cum.push(t); });
  const tot = cum[cum.length - 1];
  const list = dir === 'N' ? st.map((n, i) => [n, cum[i]]) : st.slice().reverse().map((n, i) => [n, tot - cum[st.length - 1 - i]]);
  list.forEach(([n, c], i) => { const dw = i === 0 || i === list.length - 1 ? 0 : 1; out.push({ node: n, arr: +(dep + c - dw).toFixed(2), dep: +(dep + c + dw).toFixed(2) }); });
  return out;
};
const clk = m => String(Math.floor(m / 60 % 24)).padStart(2, '0') + ':' + String(Math.round(m % 60)).padStart(2, '0');
const doubles = M.nDouble(M.preset('lean'));
TTP.expN.forEach((d, i) => trains.push({ sets: i < doubles ? 2 : 1, id: 'Ekspress Oslo S ' + clk(d), line: 'F6X', cat: 'exp', dir: 'N', calls: expCalls(d, 'N'), src: 'plan', plan: true }));
TTP.expS.forEach((d, i) => trains.push({ sets: i >= TTP.expS.length - doubles ? 2 : 1, id: 'Ekspress Trondheim S ' + clk(d), line: 'F6X', cat: 'exp', dir: 'S', calls: expCalls(d, 'S'), src: 'plan', plan: true }));
// Ordinære F6 som beholdes i planen
const keep = new Set(require('../data/experiments/spec_R9.json').mainPlan.opts.keepF6);
trains.forEach(t => { if (t.cat === 'f6') t.keepInPlan = keep.has(t.id); });

// ---------------------------------------------------------------- godstog [K/A]
// 6–7 togpar i døgnet forbi Heimdal (Heggstadmoen-studien 2020). 75 % av godset sendes fra Alnabru kl. 17–22 (godsstrategien).
// Kjøretid rundt 10 timer (CargoNet). Tidspunktene er anslått; godstogene starter i Oslo (for Alnabru) og ender på Heimdal (for Heggstadmoen).
const FREIGHT = { N: ['04:40', '11:10', '17:15', '18:25', '19:35', '20:45', '21:55'], S: ['06:20', '12:40', '16:35', '17:45', '18:55', '20:05', '21:15'] };
// Godstogene går Alnabru–Eidsvoll på Hovedbanen, ikke Gardermobanen; de kommer inn på Dovrebanen ved Eidsvoll rundt 50 min etter avgang [A]
const fr = (t, dir) => { const d = hm(t + ':00'); return dir === 'N' ? [{ node: 'Eidsvoll', arr: d + 50, dep: d + 50 }, { node: 'Heimdal', arr: null, dep: null }] : [{ node: 'Heimdal', arr: d, dep: d }, { node: 'Eidsvoll', arr: null, dep: null }]; };
['N', 'S'].forEach(dir => FREIGHT[dir].forEach((t, i) => trains.push({ id: 'Godstog ' + (dir === 'N' ? 'Alnabru ' : 'Heggstadmoen ') + t, line: 'Gods', cat: 'freight', dir, calls: fr(t, dir), src: 'antatt', rank: i })));

// ---------------------------------------------------------------- stoppmønstre for regiontog hver halvtime [A: to tog i timen er planlagt]
// Hamar–Lillehammer (RE10) og Trønderbanen sør for Trondheim (R70 til Støren). Stoppene hentes fra dagens tog; tidene regnes i simulatoren.
// relArr/relDep: tider etter avgang i dagens ruteplan, så tog hver halvtime får samme tempo og slakk som i dag
const pat = id => { const t = trains.find(x => x.id === id), t0 = t.calls[0].dep; return t.calls.map((c, i) => ({ node: c.node, dwell: i === 0 || i === t.calls.length - 1 ? 0 : c.node === 'Hamar' ? 2 : 1, relArr: +(c.arr - t0).toFixed(2), relDep: +(c.dep - t0).toFixed(2) })); };
// [K: Jernbanedirektoratet, gjennomføringsplan NTP 2025–2036 (juni 2026): to RE-tog i timen Oslo–Hamar (E08), to tog i timen Melhus–Trondheim S (E19, des. 2029);
//  Lokaltog i Trondheim (2024): Støren–Steinkjer én avgang i timen]. Hvert mønster går hver time; «extra» går en halvtime senere på den korte delen.
const cut = (p, last, first) => { let a = first ? p.findIndex(c => c.node === first) : 0, b = last ? p.findIndex(c => c.node === last) : p.length - 1; const q = p.slice(a, b + 1).map(c => Object.assign({}, c)); const z = q[0].relDep; q.forEach(c => { c.relArr = +(c.relArr - z).toFixed(2); c.relDep = +(c.relDep - z).toFixed(2); }); q[0].relArr = 0; q[0].dwell = 0; q[q.length - 1].dwell = 0; q[q.length - 1].relDep = q[q.length - 1].relArr; return q; };
const reN = pat('RE10 Oslo S 12:34'), reS = pat('RE10 Lillehammer 12:15'), rgN = pat('R70 Støren 06:06'), rgS = pat('R70 Trondheim S 06:32');
const patterns = {
  re: { line: 'RE10', cat: 're', N: reN, S: reS, first: { N: 5 * 60, S: 5 * 60 }, last: { N: 22 * 60 + 59, S: 22 * 60 + 29 },
    // det ekstra toget går en halvtime etter det gjennomgående fra fellesstasjonen (Hamar sørover, Melhus nordover)
    extra: { N: cut(reN, 'Hamar'), S: cut(reS, null, 'Hamar'), lag: { N: 30, S: 30 + reS.find(c => c.node === 'Hamar').relDep } } },
  reg: { line: 'R70', cat: 'reg', N: rgN, S: rgS, first: { N: 5 * 60, S: 5 * 60 + 30 }, last: { N: 22 * 60 + 59, S: 23 * 60 + 29 },
    extra: { N: cut(rgN, null, 'Melhus'), S: cut(rgS, 'Melhus'), lag: { N: 30 + rgN.find(c => c.node === 'Melhus').relDep, S: 30 } } }
};

// ---------------------------------------------------------------- fjerde ekspresspar (sovende, kjører bare med opt.exp4)
// Oslo S 14:15 nord og Trondheim S 09:25 sør, midt i de lengste hullene mellom ekspressene (11:31–16:59 og 06:59–12:21).
// Omløpene går da opp med fire togsett: Trondheim S 09:25 kommer til Oslo S 14:55 og vender til 16:59, og 06:59 sørfra
// vender på Oslo S 12:29 til 14:15. Togene legges sist i lista, så indeksene til de andre togene er uendret. [A]
const EXP4 = { N: [14 * 60 + 15], S: [9 * 60 + 25] };
EXP4.N.forEach(d => trains.push({ id: 'Ekspress Oslo S ' + clk(d), line: 'F6X', cat: 'exp', dir: 'N', calls: expCalls(d, 'N'), src: 'plan', plan: true, opt4: true }));
EXP4.S.forEach(d => trains.push({ id: 'Ekspress Trondheim S ' + clk(d), line: 'F6X', cat: 'exp', dir: 'S', calls: expCalls(d, 'S'), src: 'plan', plan: true, opt4: true }));

// ---------------------------------------------------------------- fart
const speeds = ROUTE.speeds.map(q => [q[1], q[2]]);
const out = {
  note: 'Generert av scripts/build_sim_data.js. Km langs traseen med dobbeltspor til Hamar.',
  day: DAY, totalKm: ROUTE.totalKm, dx: 0.2, speeds, elev, nodes, links,
  line: ROUTE.points.map(p => [+p[0].toFixed(5), +p[1].toFixed(5), +p[2].toFixed(3)]),
  // Godstog som går gjennom Trondheim S: Nordlandsbanen. Godsstrategien til NTP 2029–2040 (Jernbanedirektoratet 2026, tabell 3-2) dimensjonerer
  // for 9 kombitogpar Oslo–Trondheim og 5 Oslo–Trondheim–Bodø, og Brattøra skal avvikles til fordel for Heggstadmoen (kap. 5.5.1). 5 av 14 ≈ 2,5 av 7:
  // tre av sju par går til og fra Trondheim S, resten til Heimdal (Heggstadmoen) [K/A].
  freightTrd: 3,
  planLoops: LOOPS.plan, simEntryToday: LOOPS.simEntryToday || [], planSimEntry: LOOPS.planSimEntry || [], trains, patterns,
  sources: {
    entur: 'Entur Journey Planner (NeTEx), ruteplan for ' + DAY,
    loops: 'Jernbanedirektoratet, godsstrategien s. 87–92',
    freight: 'Bane NOR/Jernbanedirektoratet, mulighetsstudie Heggstadmoen (2020): 6–7 togpar gods i døgnet; godsstrategien (2019): 75 % sendes fra Alnabru kl. 17–22, tog på 600–650 m',
    method: 'Jernbanedirektoratet, Standard for dimensjonering av jernbanekapasitet (2017): kryssingstid 3 min, tidstap ved lange godstog på korte kryssingsspor, flygende kryssinger',
    elev: 'Wikipedia (stasjonsartikler og Dovrebanen)'
  }
};
fs.writeFileSync(path.join(ROOT, 'site/data/sim.json'), JSON.stringify(out));
const by = {}; trains.forEach(t => { by[t.cat] = (by[t.cat] || 0) + 1; });
console.log('noder', nodes.length, 'lenker', links.length, 'tog', trains.length, JSON.stringify(by));
console.log(nodes.filter(n => n.kind !== 'loop').map(n => n.name + ' ' + n.km + (n.dbl ? ' D' : '')).join(' | '));
