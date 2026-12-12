/* Signatur Ekspress 2.0 – liten NTM6 for korridoren Oslo–Trondheim.
 *
 * Valg av transportmiddel (bil, tog, buss, fly) som logit-modell med koeffisienter fra NTM6
 * (TØI-rapport 1414/2018, modeller for lange reiser over 200 km). Nye reiser totalt regnes fra
 * endringen i logsum. Konstantene tilpasses slik at modellen treffer dagens markedsandeler
 * Oslo–Trondheim, og volumet mellom de andre sonene tilpasses fjerntogets passasjertall.
 *
 * Enheter som i NTM6: tid i timer, kostnad i 100 kr (prisnivå rundt 2009), avstand til stasjon
 * og flyplass i 60 km, ventetid som kvadratroten av timer.
 * [K] = kildebelagt, [A] = eget anslag.
 */
(function (root) {
  'use strict';

  var CPI = 1.5;   // 2025-kr til prisnivået NTM6 er estimert på (rundt 2009) [K: SSB KPI, avrundet]

  // Koeffisienter fra NTM6, lange reiser. Buss og tog bruker kollektivkoeffisientene (BBT).
  // [K: TØI 1414, tabell 3.12 (L9103), 3.37 (L11923), 3.53 (L10001), 3.68 (L1301)]
  var COEF = {
    tje: { cost: -0.128, tCar: -0.704, tPt: -0.64, tAir: -0.576, wPt: -0.246, wAir: -0.425, aPt: -0.354, aAir: -0.517 },
    fri: { cost: -0.156, tCar: -0.363, tPt: -0.363, tAir: -0.363, wPt: -0.5445, wAir: -0.5445, aPt: -1.89, aAir: -0.363 },
    bes: { cost: -0.116, tCar: -0.341, tPt: -0.236, tAir: -0.236, wPt: -0.379, wAir: -0.379, aPt: -0.807, aAir: -0.298 },
    pri: { cost: -0.169, tCar: -0.464, tPt: -0.343, tAir: -0.343, wPt: -0.5145, wAir: -0.5145, aPt: -1.83, aAir: -0.661 }
  };
  var PURPOSES = ['tje', 'fri', 'bes', 'pri'];
  var MODES = ['car', 'train', 'bus', 'air'];

  // 31 % arbeid og tjeneste [K: 69 % fritid, Fjerntogstrategien]. Fordelingen av fritidsreisene er [A].
  var PURPOSE = { tje: 0.31, fri: 0.345, bes: 0.24, pri: 0.105 };

  // Markedsandeler Oslo–Trondheim i dag per hensikt. Fly 75 % for tjeneste fordi 41 % av flyreisene er
  // arbeidsreiser [K: RVU fly 2023]. Fordelingen mellom tog, buss og bil innen hver hensikt er [A].
  // Summert: tog 19 %, fly 57 %, bil 23 %, buss 1 % [K: Fjerntogstrategien, tabell 3].
  var SHARES = {
    tje: { car: 0.125, train: 0.12, bus: 0.005, air: 0.75 },
    fri: { car: 0.27, train: 0.22, bus: 0.015, air: 0.495 },
    bes: { car: 0.27, train: 0.22, bus: 0.015, air: 0.495 },
    pri: { car: 0.27, train: 0.22, bus: 0.015, air: 0.495 }
  };
  var OBSERVED = { car: 0.23, train: 0.19, bus: 0.01, air: 0.57 };   // [K: Fjerntogstrategien, tabell 3]

  // Soner. km = jernbaneavstand fra Oslo S. pop = folketall [A, SSB avrundet].
  // sub = delsoner med vekt og avstand (km) til stasjon og flyplass [A, ut fra kart].
  var ZONES = [
    { id: 'OSL', name: 'Oslo-regionen', km: 0, lon: 10.75, lat: 59.91, pop: 1550000, exp: 'always',
      sub: [{ name: 'Oslo indre by', w: 0.5, st: 4, ap: 47 }, { name: 'Bærum og Asker', w: 0.25, st: 15, ap: 60 }, { name: 'Romerike og Groruddalen', w: 0.25, st: 20, ap: 18 }] },
    { id: 'HAM', name: 'Hamar', km: 126, lon: 11.07, lat: 60.79, pop: 95000, exp: 'stopHamar', sub: [{ w: 1, st: 5 }] },
    { id: 'LHM', name: 'Lillehammer', km: 184, lon: 10.47, lat: 61.11, pop: 45000, exp: 'stopLillehammer', sub: [{ w: 1, st: 4 }] },
    { id: 'GUD', name: 'Nord-Gudbrandsdal', km: 298, lon: 9.54, lat: 61.77, pop: 27000, exp: null, sub: [{ w: 1, st: 10 }] },
    { id: 'DOM', name: 'Dombås og Romsdal', km: 343, lon: 9.12, lat: 62.07, pop: 12000, exp: 'stopDombas', sub: [{ w: 1, st: 10 }] },
    { id: 'OPP', name: 'Oppdal', km: 427, lon: 9.69, lat: 62.59, pop: 9000, exp: null, sub: [{ w: 1, st: 5 }] },
    { id: 'STO', name: 'Støren og Gauldal', km: 502, lon: 10.29, lat: 63.04, pop: 7000, exp: 'stopStoren', sub: [{ w: 1, st: 8 }] },
    { id: 'TRD', name: 'Trondheimsregionen', km: 553, lon: 10.40, lat: 63.43, pop: 310000, exp: 'always',
      sub: [{ name: 'Trondheim', w: 0.8, st: 4, ap: 33 }, { name: 'Stjørdal og Malvik', w: 0.2, st: 25, ap: 6 }] }
  ];
  var ZI = {}; ZONES.forEach(function (z, i) { ZI[z.id] = i; });

  // Sonepar med minst 200 km mellom seg (NTM6s modeller for lange reiser)
  var PAIRS = [];
  ZONES.forEach(function (a, i) { ZONES.forEach(function (b, j) {
    if (j > i && b.km - a.km >= 200) PAIRS.push({ a: i, b: j, km: b.km - a.km, end: a.id === 'OSL' && b.id === 'TRD' });
  }); });

  var BASE = {
    trips: 1800000,        // reiser per år Oslo–Trondheim, alle transportmidler [K: Fjerntogstrategien]
    gravity: 2,            // avstandsfølsomhet for volum mellom de andre sonene: (pop·pop)/km^2 [A]
    midTrain: 220000,      // togreiser per år mellom de andre soneparene i dag. Fjerntogene hadde 737 000 reisende i 2023 [K],
                           // rundt halvparten mellom endebyene; resten minus korte reiser Oslo–Hamar/Lillehammer er anslått [A]
    roadFactor: 0.9,       // veiavstand per km jernbane [A]
    carSpeed: 73,          // km/t i snitt på E6, gir 6 t 45 min Oslo–Trondheim [A]
    kmCost: 2.1,           // kr/km kjørekostnad i 2009-kr [K: NTM6]
    occ: { tje: 1.3, fri: 2.2, bes: 2.0, pri: 2.0 },  // personer per bil [A]
    bus: { slow: 1.12, extra: 0.25, fare: 450, deps: 3 },   // buss: 12 % tregere enn bil + 15 min, 450 kr, 3 avganger [A]
    day: 16                // timer med reiseaktivitet; ventetid = halve intervallet [A]
  };

  // Dagstur: toget blir et reelt alternativ for møter først når man rekker fram og tilbake samme dag.
  // Ulempe for tog som øker mykt rundt t0 timer (logistisk, bredde s). Vekt per hensikt [A].
  var DAYTRIP = { pen: 0, t0: 3.75, s: 0.35, w: { tje: 1, fri: 0.4, bes: 0.3, pri: 0.5 } };
  function dayPen(p, hours) { return DAYTRIP.pen * DAYTRIP.w[p] / (1 + Math.exp(-(hours - DAYTRIP.t0) / DAYTRIP.s)); }

  function wait(deps) { return BASE.day / Math.max(1, deps) / 2; }
  function distFare(full, km) { return full * Math.pow(km / 553, 0.7); }  // billettpris faller mindre enn avstanden [A]

  // Tilbudet i dag: 6 t 40 min, 5 dagtog, snittpris 600 kr; fly 55 min, 1 300 kr, 25 avganger [A der ikke annet står]
  function todaySupply() {
    return { ordTime: 400 / 60, ordFare: 600, ordDeps: 5, express: false, expTime: 0, expFare: 0, expDeps: 0, expStops: {},
      airTime: 0.92, airFare: 1300, airDeps: 25, comfort: 0, workGain: 0, carCost: BASE.kmCost, busOn: true };
  }

  // Tog mellom to soner: ekspress (hvis den stopper i begge) og ordinære tog, fordelt med logit der hver avgang teller [A].
  // Komfort gjør tid om bord mindre belastende. Uten ekspress gjelder komforten de ordinære togene.
  function hasExp(z, sup) { return z.exp === 'always' || (z.exp && sup.expStops[z.exp]); }
  function trainLos(c, p, sup, pair) {
    var f = pair.km / 553, cf = sup.comfort + (p === 'tje' ? sup.workGain : 0);
    var ot = sup.ordTime * f, of = distFare(sup.ordFare, pair.km);
    var expOk = sup.express && hasExp(ZONES[pair.a], sup) && hasExp(ZONES[pair.b], sup);
    if (!expOk) return { time: (sup.express ? 1 : 1 - cf) * ot, raw: ot, fare: of, deps: sup.ordDeps, expShare: 0 };
    var et = (1 - cf) * sup.expTime * f, ef = distFare(sup.expFare, pair.km);
    var ve = c.tPt * et + c.cost * ef / CPI / 100 - dayPen(p, sup.expTime * f), vo = c.tPt * ot + c.cost * of / CPI / 100 - dayPen(p, ot);
    var m = Math.max(ve, vo), ne = sup.expDeps * Math.exp(ve - m), no = sup.ordDeps * Math.exp(vo - m), sh = ne / (ne + no);
    return { time: sh * et + (1 - sh) * ot, raw: sh * sup.expTime * f + (1 - sh) * ot, pen: sh * dayPen(p, sup.expTime * f) + (1 - sh) * dayPen(p, ot), fare: sh * ef + (1 - sh) * of, deps: sup.expDeps + sup.ordDeps, expShare: sh, expFare: ef };
  }

  // Sannsynligheter og logsum for én hensikt på ett sonepar, summert over delsoner. k skalerer koeffisientene.
  function choose(p, sup, pair, asc, k) {
    var c = COEF[p], A = ZONES[pair.a], B = ZONES[pair.b], tl = trainLos(c, p, sup, pair);
    // Togets nytte er nytten av det beste togvalget (logsum over ekspress og ordinært tog, med avgangene som vekt),
    // med de samme skalerte koeffisientene som resten av modellen. Andelen som tar ekspressen følger av det samme.
    var inc;
    if (tl.expShare > 0) {
      var f = pair.km / 553, cf = sup.comfort + (p === 'tje' ? sup.workGain : 0), ot = sup.ordTime * f, of = distFare(sup.ordFare, pair.km);
      var et = (1 - cf) * sup.expTime * f, ef = distFare(sup.expFare, pair.km);
      var ue = k * (c.tPt * et + c.cost * ef / CPI / 100) - dayPen(p, sup.expTime * f), uo = k * (c.tPt * ot + c.cost * of / CPI / 100) - dayPen(p, ot);
      var mm = Math.max(ue, uo), se = sup.expDeps * Math.exp(ue - mm), so = sup.ordDeps * Math.exp(uo - mm);
      inc = mm + Math.log((se + so) / (sup.expDeps + sup.ordDeps));
      var sh = se / (se + so);
      tl = { time: sh * et + (1 - sh) * ot, raw: sh * sup.expTime * f + (1 - sh) * ot, fare: sh * ef + (1 - sh) * of, deps: tl.deps, expShare: sh, expFare: ef };
    } else inc = k * (c.tPt * tl.time + c.cost * tl.fare / CPI / 100) - (tl.pen !== undefined ? tl.pen : dayPen(p, tl.raw));
    var road = pair.km * BASE.roadFactor, carT = road / BASE.carSpeed, busT = carT * BASE.bus.slow + BASE.bus.extra;
    var res = { car: 0, train: 0, bus: 0, air: 0, ls: 0, expShare: tl.expShare, tl: tl };
    A.sub.forEach(function (a) { B.sub.forEach(function (b) {
      var w = a.w * b.w, v = {};
      v.car = asc.car + k * (c.tCar * carT + c.cost * road * sup.carCost / BASE.occ[p] / 100);
      v.train = asc.train + inc + k * (c.wPt * Math.sqrt(wait(tl.deps)) + c.aPt * (a.st + b.st) / 60);
      if (sup.busOn) v.bus = asc.bus + k * (c.tPt * busT + c.cost * distFare(BASE.bus.fare, pair.km) / CPI / 100 + c.wPt * Math.sqrt(wait(BASE.bus.deps)) + c.aPt * (a.st + b.st) / 60);
      if (pair.end) v.air = asc.air + k * (c.tAir * sup.airTime + c.cost * sup.airFare / CPI / 100 + c.wAir * Math.sqrt(wait(sup.airDeps)) + c.aAir * (a.ap + b.ap) / 60);
      var m = -Infinity, sum = 0, md;
      for (md in v) m = Math.max(m, v[md]);
      for (md in v) { v[md] = Math.exp(v[md] - m); sum += v[md]; }
      for (md in v) res[md] += w * v[md] / sum;
      res.ls += w * (m + Math.log(sum));
    }); });
    return res;
  }

  // Tilpasning for en gitt k: konstanter mot andelene Oslo–Trondheim, og volum for de andre soneparene
  // slik at de har BASE.midTrain togreiser i dag.
  var CAL = {};
  function calibrate(k) {
    var key = k.toFixed(3) + '|' + DAYTRIP.pen + '|' + DAYTRIP.t0;
    if (CAL[key]) return CAL[key];
    var sup = todaySupply(), end = PAIRS.filter(function (q) { return q.end; })[0], asc = {};
    PURPOSES.forEach(function (p) {
      var a = { car: 0, train: 0, bus: 0, air: 0 }, t = SHARES[p];
      for (var i = 0; i < 100; i++) {
        var r = choose(p, sup, end, a, k);
        ['train', 'bus', 'air'].forEach(function (md) { a[md] += Math.log(t[md] / r[md]) - Math.log(t.car / r.car); });
      }
      asc[p] = a;
    });
    var grav = function (q) { return ZONES[q.a].pop * ZONES[q.b].pop / Math.pow(q.km, BASE.gravity); };
    var gEnd = grav(end), midTrain = 0, vol = [];
    PAIRS.forEach(function (q, i) {
      vol[i] = BASE.trips * grav(q) / gEnd;
      if (q.end) return;
      PURPOSES.forEach(function (p) { midTrain += vol[i] * PURPOSE[p] * choose(p, sup, q, asc[p], k).train; });
    });
    var kMid = BASE.midTrain / midTrain;
    PAIRS.forEach(function (q, i) { if (!q.end) vol[i] *= kMid; });
    return (CAL[key] = { asc: asc, vol: vol, kMid: kMid });
  }

  // Hvor sterkt flere reiser totalt følger bedre tilbud (logsum). Satt slik at rundt en tredel av nye
  // togreiser i Jernbanedirektoratets komfortscenario er nyskapte, som i ADA [K/A]
  var THETA = 0.27;

  // Kjør modellen for et tilbud mot et referansetilbud. Reiser per år; nytte i mill. 2025-kr per år.
  // Flyselskapene tilpasser antall avganger til etterspørselen: avganger følger flyreisene opphøyd i AIR_RESP.
  // 0 = fast flytilbud. 0,8 betyr at 10 % færre flyreisende gir rundt 8 % færre avganger [A].
  var AIR_RESP = 0;
  function run(sup, ref, k) {
    ref = ref || todaySupply(); k = k || 1;
    var resp = sup.airResp === undefined ? AIR_RESP : sup.airResp;
    if (resp > 0 && !sup._fixed) {
      var s2 = JSON.parse(JSON.stringify(sup)); s2._fixed = true;
      var base = run(Object.assign({}, ref, { _fixed: true }), ref, k).endRef.air, r;
      for (var it = 0; it < 12; it++) {
        r = run(s2, ref, k);
        var target = sup.airDeps * Math.pow(Math.max(0.05, r.end.air / base), resp);
        s2.airDeps = Math.max(2, 0.5 * s2.airDeps + 0.5 * target);
      }
      r = run(s2, ref, k); r.airDeps = s2.airDeps; return r;
    }
    var cal = calibrate(k), segs = ZONES.slice(1).map(function () { return 0; });
    var out = { pairs: [], tot: {}, ref: {}, end: {}, endRef: {}, benefit: 0, expTrips: 0, expEnd: 0, expRevenue: 0, trainRevenue: 0, refTrainRevenue: 0 };
    MODES.forEach(function (m) { out.tot[m] = out.ref[m] = out.end[m] = out.endRef[m] = 0; });
    PAIRS.forEach(function (q, i) {
      // benefit, trainRev, refTrainRev, expRev per sonepar: brukes av model.js når ekspressen er full
      var pr = { pair: q, from: ZONES[q.a].id, to: ZONES[q.b].id, ref: {}, scen: {}, exp: 0, benefit: 0, trainRev: 0, refTrainRev: 0, expRev: 0 };
      MODES.forEach(function (m) { pr.ref[m] = pr.scen[m] = 0; });
      PURPOSES.forEach(function (p) {
        var n0 = cal.vol[i] * PURPOSE[p];
        var r0 = choose(p, ref, q, cal.asc[p], k), r1 = choose(p, sup, q, cal.asc[p], k);
        var n1 = n0 * Math.exp(THETA * (r1.ls - r0.ls));
        var cs = (r1.ls - r0.ls) / (-COEF[p].cost * k) * 100 * CPI;   // 2025-kr per reise
        pr.benefit += cs * (n0 + n1) / 2 / 1e6;                        // regel om halvparten for nye reiser
        MODES.forEach(function (m) { pr.ref[m] += n0 * r0[m]; pr.scen[m] += n1 * r1[m]; });
        var ex = n1 * r1.train * r1.expShare;
        pr.exp += ex;
        pr.expRev += ex * (r1.tl.expFare || 0);
        pr.trainRev += n1 * r1.train * r1.tl.fare;
        pr.refTrainRev += n0 * r0.train * r0.tl.fare;
      });
      out.benefit += pr.benefit; out.expRevenue += pr.expRev; out.trainRevenue += pr.trainRev; out.refTrainRevenue += pr.refTrainRev;
      MODES.forEach(function (m) {
        out.tot[m] += pr.scen[m]; out.ref[m] += pr.ref[m];
        if (q.end) { out.end[m] = pr.scen[m]; out.endRef[m] = pr.ref[m]; }
      });
      out.expTrips += pr.exp; if (q.end) out.expEnd = pr.exp;
      for (var s = q.a; s < q.b; s++) segs[s] += pr.exp / 2;                    // per retning
      out.pairs.push(pr);
    });
    out.maxSegment = Math.max.apply(null, segs);                                  // flest ekspressreisende på én strekning, per retning
    return out;
  }

  // Togets tidselastisitet Oslo–Trondheim ved et gitt tilbud: 1 % lengre reisetid
  function elasticity(sup, k) {
    var s2 = JSON.parse(JSON.stringify(sup));
    if (s2.express) s2.expTime *= 1.01; else s2.ordTime *= 1.01;
    var a = run(sup, sup, k), b = run(s2, sup, k);
    return Math.log(b.end.train / a.end.train) / Math.log(1.01);
  }

  var api = { COEF: COEF, PURPOSE: PURPOSE, SHARES: SHARES, OBSERVED: OBSERVED, ZONES: ZONES, ZI: ZI, PAIRS: PAIRS, BASE: BASE, MODES: MODES,
    DAYTRIP: DAYTRIP, calibrate: calibrate, THETA: THETA, AIR_RESP: AIR_RESP, CPI: CPI, run: run, todaySupply: todaySupply, wait: wait, elasticity: elasticity };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NTM = api;
})(typeof window !== 'undefined' ? window : this);
