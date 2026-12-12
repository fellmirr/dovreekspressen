// Reisende om bord per avgang, til å vekte punktligheten etter reisende. Skriver site/data/pax_weights.json.
// F6 og nattog: snitt solgte seter på travleste strekning fra setekartene høsten 2026 [K]. Beholdte F6 i planen får flere reisende,
// samme regnestykke som i rapporten (ORD_FACTOR, BEL_K). Ekspressen: modellens snittbelegg [M].
// R60: rundt 134 000 reiser Røros–Trondheim (2015, Stortinget skriftlig spørsmål) over rundt 2 200 avganger, rundt 60 per avgang [K/A].
// RE10: rundt 5,5 mill. reiser i 2023 (Vy) over rundt 36 avganger i døgnet gir rundt 400 per avgang; noe går på Drammen–Oslo, utenfor simuleringen: 300 [K/A].
// R70 sør for Trondheim: Jernbanedirektoratets analyse av halvtimesintervall på Trønderbanen (NTP 2022–33, oppdrag 9), figur 6:
// rundt 780 reiser per virkedøgn bruker Heimdal–Trondheim i 2017 (påstigninger sør for Trondheim S, begge veier). SJs prognose for 2030
// gir +65 % (figur 8), to tog i timen rundt +30 % (figur 10, alternativ 1). Rundt 1 700 reiser fordelt på rundt 72 R70-avganger: 25 per avgang [K/A].
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const M = require(ROOT + '/site/model.js');
const plan = M.preset('lean'), E = M.run(plan).economics;
const BEL = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/belegg/f6_belegg_2026-09-30_2026-10-28.json')));
const DAY = BEL.per_tog.filter(t => !/^40[56]$/.test(t.tog));
const ORD_FACTOR = (() => {
  const nt = E.ntm, longRef = nt.ref.train, longPlan = nt.tot.train - nt.expTrips + (E.overflow - E.lostTrips);
  const sh = M.MARKET.shortTrips, aff = sh * (1 - M.MARKET.shortRegional), shortLost = aff * (1 - Math.pow(plan.ordDeps / 5, M.MARKET.freqElast));
  return (longPlan + sh - shortLost) / (longRef + sh);
})();
// beholdte F6-dagavganger: keepF6 i hovedplanen (site/data/sim_tuned.json)
const KEEP = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim_tuned.json'))).plan.opts.keepF6 || [], isKept = t => KEEP.includes('F6 ' + t.fra + ' ' + t.avgangstid);
if (KEEP.length !== 2 * plan.ordDeps) console.warn('ADVARSEL: keepF6 har', KEEP.length, 'avganger, modellen', 2 * plan.ordDeps);
const sum = DAY.reduce((a, t) => a + t.solgt_travleste_strekning.snitt, 0), kept = DAY.filter(isKept).reduce((a, t) => a + t.solgt_travleste_strekning.snitt, 0);
const BEL_K = ORD_FACTOR * sum / kept;
const ref = {}, pl = {};
BEL.per_tog.forEach(t => { const id = 'F6 ' + t.fra + ' ' + t.avgangstid, v = t.solgt_travleste_strekning.snitt; ref[id] = v; pl[id] = /^40[56]$/.test(t.tog) ? v : isKept(t) ? v * BEL_K : 0; });
for (const t of require('../site/data/sim.json').trains) {
  if (t.cat === 'exp' && !t.opt4) pl[t.id] = E.load * M.MARKET.seatsPerSet * t.sets;
}
const out = { note: 'Generert av scripts/pax_weights.js. Reisende om bord per avgang (travleste strekning). Kategorier brukes når toget ikke har eget tall.',
  cat: { exp: E.load * M.MARKET.seatsPerSet * M.setsPerTrain(plan), re: 300, R70: 25, R60: 60, f6: sum / DAY.length, night: 120 }, ref, plan: pl, BEL_K, ORD_FACTOR };
fs.writeFileSync(path.join(ROOT, 'site/data/pax_weights.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.cat), 'BEL_K', BEL_K.toFixed(2));
