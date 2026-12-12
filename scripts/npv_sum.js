// Hovedtallet: netto nåverdi med punktlighet. Én formel for valget av ruteplan (select_main.js, select_ref.js) og rapporten (make_report.js).
//
// Sum = modellens netto nåverdi (site/model.js)
//     + ventekostnaden i modellen, lagt tilbake i sin helhet: den er et grovt anslag på hva andre tog taper på ekspressens
//       forkjørsrett, og simuleringen måler det direkte (postene under)
//     − forsinkelse for de reisende (persontimer per dag × F × tidsverdi)
//     − lengre planlagt kjøretid for regiontogenes og nattogenes reisende (persontimer per dag × tidsverdi)
//     − godstogenes forsinkelse og lengre planlagte kjøretid (togtimer × 17 000 kr)
//     − driftskostnaden for persontogenes lengre planlagte kjøretid (togtimer × OP_HOUR).
// Dager i året: reisende på ekspressen, F6 og nattog er snitt per dag i året (365). Regiontogenes reisende og godstogene er
// tall for virkedøgn, så de regnes over 300 dager [A]. Analyseperioden og diskonteringen er modellens (horizon).
const path = require('path');
const M = require(path.join(__dirname, '../site/model.js'));
const VOT = M.MARKET.vot, FREIGHT_HOUR = 17000, FREIGHT_TRAINS = 14;
const OP_HOUR = 5000;   // kr per togtime for persontog: mannskap og den tidsavhengige delen av materiellet [A]; full kostnad for F6 er rundt 12 000
const DAYS = { exp: 365, f6: 365, night: 365, re: 300, R70: 300, R60: 300 };
const REG = ['RE10', 'R70', 'R60'], NIGHT = ['F6 Oslo S 22:50', 'F6 Trondheim S 23:17'];
// nåverdifaktor for H år, 4 % i 40 år og 3 % etter, med vekst g
const pvF = (g, H) => { let f = 0, d = 1; for (let y = 1; y <= H; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, y); } return f; };

// Planlagt kjøretid per tog, endring fra a til b: persontimer per dag (vektet med reisende, data/pax_weights.json) og togtimer per dag.
// Regiontogene vektes per kategori; nattogene med sine egne tall. F6-dagavgangene er i modellen (ordPenalty), ekspressen finnes bare i planen.
function plannedHours(a, b, PW) {
  const W = { RE10: PW.cat.re, R70: PW.cat.R70, R60: PW.cat.R60 };
  let pax = 0, reg = 0, night = 0, freight = 0, trainH = 0;
  // Regiontogene: ruteplanen flytter avgangene, så navnene (med avgangstid) er ulike. Sammenlign summen per linje når
  // antall avganger er likt; ellers bare avganger som finnes i begge.
  const sumL = (m, k) => Object.keys(m.sched).filter(id => id.split(' ')[0] === k);
  for (const k in W) {
    const ia = sumL(a, k), ib = sumL(b, k);
    const d = ia.length === ib.length ? ib.reduce((s, id) => s + b.sched[id], 0) - ia.reduce((s, id) => s + a.sched[id], 0)
      : ib.filter(id => a.sched[id] !== undefined).reduce((s, id) => s + b.sched[id] - a.sched[id], 0);
    pax += d * W[k]; reg += d * W[k]; trainH += d;
  }
  for (const id in b.sched) {
    if (a.sched[id] === undefined) continue;
    const d = b.sched[id] - a.sched[id], k = id.split(' ')[0];
    if (W[k]) continue;
    else if (NIGHT.includes(id)) { const w = (PW.ref && PW.ref[id]) || PW.cat.night; pax += d * w; night += d * w; trainH += d; }
    else if (k === 'Godstog') freight += d;
  }
  return { paxHours: pax / 60, regHours: reg / 60, nightHours: night / 60, freightTrainHours: freight / 60, paxTrainHours: trainH / 60 };
}

// e: modellens economics. d: { paxLines: {linje: endring i persontimer forsinkelse per dag}, freightDelay: min per godstog,
// planned: plannedHours(...) }. F: hvor mye forsinkelse veier mot vanlig reisetid.
function sum(e, d, F = 3) {
  const H = e.horizon, fv = pvF(M.GROWTH.value, H), f0 = pvF(0, H);
  let paxDelay = 0; for (const l in d.paxLines) paxDelay -= d.paxLines[l] * F * VOT * (DAYS[l] || 300) / 1e9 * fv;
  const p = d.planned;
  const planned = -(p.regHours * 300 + p.nightHours * 365) * VOT / 1e9 * fv;
  const freight = -(d.freightDelay * FREIGHT_TRAINS / 60 + p.freightTrainHours) * FREIGHT_HOUR * 300 / 1e9 * fv;
  const trainOps = -p.paxTrainHours * OP_HOUR * 300 / 1e9 * f0;
  const parts = { model: e.npv, wait: e.waitPV, paxDelay, planned, freight, trainOps };
  return { parts, total: Object.values(parts).reduce((a, x) => a + x, 0), F };
}
// Persontimer forsinkelse per dag per linje, plan minus referanse, fra lines i rs_measure (w, d) eller sim_weighted (pax, mean)
function paxLines(ref, plan, n) {
  const h = (L, k) => { const x = L[k]; if (!x) return 0; return x.pax !== undefined ? x.pax * x.mean / 60 : x.d / n / 60; };
  const o = {}; new Set([...Object.keys(ref), ...Object.keys(plan)]).forEach(k => { o[k] = h(plan, k) - h(ref, k); }); return o;
}
module.exports = { sum, plannedHours, paxLines, pvF, DAYS, OP_HOUR, FREIGHT_HOUR, FREIGHT_TRAINS };
