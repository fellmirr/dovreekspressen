/* Dovreekspressen – regnemodell.
 * Ren JavaScript uten avhengigheter. Brukes av nettsiden (window.Model) og av Node (module.exports).
 * Alle beløp i 2025-kroner. Tall merket [K] er kildebelagt, [A] er egne anslag.
 */
(function (root) {
  'use strict';
  var NTM = typeof module !== 'undefined' && module.exports ? require('./ntm.js') : root.NTM;   // etterspørselsmodellen (ntm.js)

  // --- Etapper -------------------------------------------------------------
  // tech  = teknisk kjøretid uten stopp, dagens bane, krengehastighet fullt utnyttet [A]
  //         kalibrert mot (a) 5 t 46 min i januar 2000 [K, en.wikipedia NSB Class 73]
  //         og (b) kjøretid ved skiltet hastighet i OpenStreetMap (302 min uten akselerasjon).
  // tilt  = tillegg når ruteplanen ikke utnytter krengehastighet (som i dag) [A]
  // stops = antall stopp underveis i dagens raskeste tog, uten endepunktet på etappen [A]
  var SEGMENTS = [
    { id: 'oh', from: 'Oslo S', to: 'Hamar', km: 126.3, tech: 52, tilt: 2, stops: 1, cross: 0.0 },
    { id: 'hl', from: 'Hamar', to: 'Lillehammer', km: 57.9, tech: 34, tilt: 3, stops: 2, cross: 0.15 },
    { id: 'lo', from: 'Lillehammer', to: 'Dombås', km: 158.8, tech: 93, tilt: 7, stops: 3, cross: 0.35 },
    { id: 'ot', from: 'Dombås', to: 'Trondheim S', km: 209.8, tech: 131, tilt: 10, stops: 4, cross: 0.50 }
  ];

  var REF = {
    today: 400,        // 6 t 40 min; kilder oppgir 6:34–6:46 [K, Jernbanedirektoratet 2026]
    year2000: 346,     // 5 t 46 min [K]
    jdirLevel2: 356,   // 5 t 56 min for 43,5 mrd. kr [K, Fjerntogstrategi 2026]
    stopPenalty: 3,    // min per stopp: 2 min opphold + brems/akselerasjon [A]
    crossToday: 12,    // min venting på kryssing i dagens rute [A]
    slackToday: 4.5    // % rutetillegg i dag [A], gir sum 400 min
  };

  // --- Tiltak --------------------------------------------------------------
  // save: {etappe: minutter}; cost i mrd. kr, grunnanslag før påslag [A]
  var CURVES = [
    { id: 'brumunddal', name: 'Brumunddal–Moelv', what: 'to linjeomlegginger langs Mjøsa', seg: 'hl', save: 2.5, cost: 1.0 },
    { id: 'rosten', name: 'Rosten', what: 'ny tunnel 5–6 km', seg: 'lo', save: 3.5, cost: 2.6 },
    { id: 'drivdalen', name: 'Drivdalen', what: 'to korte tunneler, 3–4 kurver', seg: 'ot', save: 2.0, cost: 0.9 },
    { id: 'storen', name: 'Støren', what: 'rett gjennomkjøring', seg: 'ot', save: 2.0, cost: 0.8 },
    { id: 'gauldalen', name: 'Gauldalen', what: 'to nye bruer over Gaula', seg: 'ot', save: 1.5, cost: 0.7 }
  ];

  var DEFAULTS = {
    fewStops: true,       // ekspressmønster: bare stoppene under
    stopHamar: true, stopLillehammer: true, stopDombas: true, stopStoren: false,
    tilt: true,           // krengehastighet utnyttes fullt
    business: true,       // «rullende kontor»
    v250: false,          // 240–250 km/t Oslo–Hamar
    icHamar: true,        // dobbeltspor ferdig til Hamar (vedtatt, ikke kostnadsført her)
    priority: true,       // absolutt forkjørsrett for ekspressen. Godsstrategiens kryssingsspor (grunnalternativet) er bygget i både referansen og planen
    loops: false,         // ekstra lange kryssingsspor for ekspressen utover godsstrategien, à 0,35 mrd. kr før påslag
    loopCount: 1,         // antall ekstra lange kryssingsspor (1–6)
    curves: {},           // kurveutrettinger inngår ikke; kan slås på enkeltvis
    level2: false,        // Jernbanedirektoratets nivå 2: 66 km dobbeltspor
    l2v250: false,        // dobbeltsporet bygget og brukt for 250 km/t Hamar–Lillehammer [A]
    airPrice: false,      // flyprisvirkemiddel +500 kr
    workTime: true,       // reisetid i kontorvogn teller som arbeidstid, og nettdekning garanteres [A]
    statePolicy: true,    // staten og store arbeidsgivere velger tog når det ikke kreves dagsretur [A]
    perDir: 3,            // ekspressavganger per retning per dag. Med tre møtes ekspressene bare på Dombås
    simEntry: false,      // samtidig innkjør på de 35 kryssingssporene Hamar–Heimdal som mangler det i dag [K: Bane NOR, strekningsbeskrivelsen 2.12]
    islands: false,       // to korte dobbeltspor for flyvende kryssinger (Kvam–Sjoa og Oppdal–Ulsberg); trengs ved fire avganger
    ordDeps: 2,           // ordinære dagavganger per retning med planen (5 i dag): morgen og ettermiddag/kveld [M, scripts/select_ord2.js 30.11.2026]
    double: false,         // to togsett koblet sammen (408 seter); ellers ett sett (204 seter)
    doubleDeps: 1,         // antall avganger per retning med doble sett (morgen og kveld), når double er av
    slack: 4,             // % rutetillegg: Bane NORs ruteplankontor bruker minst 4 % grunntillegg [K: Jernbanedirektoratet 2017, standard for kapasitetsplanlegging, s. 176]; 8 % er følsomhet
    meetAllow: 0,         // min til møter med andre tog lagt inn i ruteplanen. 0 gir høyest sum også når forsinkelse veier tungt [M, simulering 25.11.2026, scripts/explore_weight.js]
    ordPenalty: -1.5,    // min endring i ruteplanen for ordinære F6 med planen, negativ = raskere [M, scripts/f6_penalty.js 9.12.2026, data/r_base.json: snitt −1,5 for de 4 beholdte dagavgangene, −6,1 til 0,0 min]
    simExpAdj: 3.15,     // min: ekspressens planlagte kjøretid i den simulerte ruteplanen (326,6) minus modellens rutetid [M, scripts/f6_penalty.js 9.12.2026]
    refTime: 394,         // min: F6 i referansen, Jernbanedirektoratets referanse for fjerntogstrategien (6 t 34 min) [K]; erstatter simRefAdj når satt
    simRefAdj: 11.83,    // min: snittet av planlagt kjøretid for de 10 F6-dagavgangene i den simulerte referansen (404,7) minus modellens referansetid [M, scripts/f6_penalty.js 9.12.2026]
    horizon: 20,          // analyseperiode i år fra oppstart: så lenge de oppgraderte krengetogene varer. Lenger fram er dobbeltspor, nye tog og elfly for usikre til å si noe fornuftig om [A]; 75 år er følsomhet
    invLead: 2,           // år fra investeringen i snitt betales til oppstart (ombygging 2029–2031, oppstart desember 2033) [A]
    realization: 70,      // % av anslått kurvegevinst som realiseres
    uplift: 40,           // % påslag på tidligfaseanslag
    fare: 800,            // kr snittinntekt per endepunktsreise; forutsetter at kontorkonseptet treffer og gir flere forretningsreisende [A]
    ntmScale: 1.25,       // følsomhet: koeffisientene i NTM6 × 1,25. Mellom NTM6 som estimert (1) og det som treffer ADA og europeiske strekninger (1,5); ADA kan overdrive [K/A]
    opex: 'mid',          // lav / middels / høy
    freight: 8,           // mill. kr/år godsnytte per langt kryssingsspor [A]
    comfort: 10,          // % lavere verdsatt reisetid om bord, alle reisende i ekspressen. Hele toget gjøres arbeidsvennlig: nett hele veien, rolig miljø og seter med strøm og bord, ikke bare kontorvogna [A; nivået som i Jernbanedirektoratets komfortscenario, K]
    rationing: 'price', // full ekspress: plassene fordeles med pris (prising etter etterspørsel, som Vy og SJ); 'random' er følsomhet [A]
    workGain: 0,          // % ekstra lavere verdsatt reisetid for tjenestereisende. 0: TØIs tidsverdi for tjenestereiser tar allerede hensyn til arbeid om bord [K: TØI 1762/2020]
  };

  var PRESETS = {
    today: {
      label: 'I dag', note: 'Dagens raskeste tog, 13 stopp.',
      set: { fewStops: false, tilt: false, business: false, v250: false, icHamar: false, priority: false, loops: false, simEntry: false, workTime: false, statePolicy: false,
        curves: {}, level2: false, airPrice: false, slack: 4.5, meetAllow: 0, ordPenalty: 0 }
    },
    lean: {
      label: 'Planen', note: 'Oppgraderte krengetog, tre stopp, forkjørsrett og reisepolicy. Godsstrategiens kryssingsspor er bygget uansett.',
      set: {}
    },
    max: {
      label: 'Med dobbeltspor', note: 'Planen pluss Jernbanedirektoratets dobbeltspor Hamar–Lillehammer.',
      set: { level2: true }
    }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function preset(name) {
    var s = clone(DEFAULTS), p = PRESETS[name].set, k;
    for (k in p) s[k] = clone(p[k]);
    return s;
  }

  // Hvor mye av forkjørsretten som kan gjennomføres: krever lange kryssingsspor, full effekt med tre [A]
  function priorityEff(s) { return s.priority ? 1 : 0; }
  function nLoops(s) { return s.loops ? Math.max(1, Math.min(6, Math.round(s.loopCount))) : 0; }
  // Ekspressavganger per retning (2–6). Et dobbelt tog går ut om morgenen og tilbake om kvelden. Avganger midt på dagen
  // bruker et eget par doble tog. Togsett: to per dobbelt tog, pluss to i reserve og vedlikehold [A]
  function nDeps(s) { return Math.max(1, Math.min(6, Math.round(s.perDir || 2))); }
  // Doble tog: alle avganger (double), eller bare de første og siste på dagen (doubleDeps per retning) [A].
  // Et ekstra sett kjører dobbelt én vei om morgenen og tilbake dobbelt om kvelden.
  function nDouble(s) { return s.double ? nDeps(s) : Math.max(0, Math.min(nDeps(s), Math.round(s.doubleDeps || 0))); }
  // Et sett kjører én tur hver vei per dag, så det trengs like mange sett i drift som avganger per retning
  function fleetSets(s) { return nDeps(s) + nDouble(s) + (s.reserve === undefined ? 2 : s.reserve); }
  function setsPerTrain(s) { return 1 + nDouble(s) / nDeps(s); }   // gjennomsnitt per avgang

  // --- Kjøretid ------------------------------------------------------------
  function travelTime(s) {
    var real = s.realization / 100, slack = 1 + s.slack / 100;
    // Absolutt forkjørsrett: møtende tog står i kryssingsspor før ekspressen kommer. Det krever spor som er
    // lange nok for godstogene, så effekten bygges opp med de lange kryssingssporene: full effekt med tre [A].
    // Rest: fartsreduksjon gjennom sporveksler og møter som ikke lar seg legge perfekt: to minutter med tre spor, ett med seks [A].
    // godsstrategiens lange kryssingsspor (i begge scenarioene) gjør ekspressens møter ett kryss raskere når den har forkjørsrett; ekstra spor litt til [A]
    var crossTotal = REF.crossToday - (REF.crossToday - 3) * priorityEff(s) - priorityEff(s) - (s.loops ? 2 * nLoops(s) / 6 : 0);
    var segs = SEGMENTS.map(function (g) {
      var run = g.tech + (s.tilt ? 0 : g.tilt);
      var saved = 0;
      if (g.id === 'oh') {
        if (s.icHamar) saved += 7;
        if (s.v250) saved += 2.5;
      }
      if (s.level2) {
        if (g.id === 'hl') saved += 13 + (s.l2v250 ? 2 : 0);   // 250 km/t på deler av strekningen: rundt to minutter [A]
        if (g.id === 'ot') saved += 1.5;
      }
      CURVES.forEach(function (c) {
        if (c.seg !== g.id || !s.curves[c.id]) return;
        if (c.id === 'brumunddal' && s.level2) return; // erstattes av dobbeltsporet
        saved += c.save * real;
      });
      var nStops = s.fewStops ? 0 : g.stops;
      // stoppet ved etappens endestasjon (Hamar, Lillehammer, Otta), og eventuelt Støren underveis på siste etappe
      var endStop = !s.fewStops ? (g.to === 'Trondheim S' ? 0 : 1)
        : (g.to === 'Hamar' ? s.stopHamar : g.to === 'Lillehammer' ? s.stopLillehammer : g.to === 'Dombås' ? s.stopDombas : s.stopStoren) ? 1 : 0;
      var stopMin = (nStops + endStop) * REF.stopPenalty;
      var cross = crossTotal * g.cross;
      var total = (run - saved + stopMin + cross + (s.meetAllow || 0) * g.cross) * slack;
      return { id: g.id, from: g.from, to: g.to, km: g.km, min: total, kmh: g.km / (total / 60), run: run - saved, stopMin: stopMin, cross: cross };
    });
    var total = segs.reduce(function (a, g) { return a + g.min; }, 0);
    return { segments: segs, total: total, low: total - 8, high: total + 12 };
  }

  var STOPKEYS = ['stopHamar', 'stopLillehammer', 'stopDombas', 'stopStoren'];
  // andel reisende til/fra hvert stopp, målt mot endepunktsreisende [A]
  var STOPSHARE = { stopHamar: 0.10, stopLillehammer: 0.09, stopDombas: 0.05, stopStoren: 0.03 };
  function nStopsOn(s) { return STOPKEYS.filter(function (k) { return s[k]; }).length; }
  function midShare(s) { return STOPKEYS.reduce(function (a, k) { return a + (s[k] ? STOPSHARE[k] : 0); }, 0); }

  // Hvor minuttene kommer fra: slår på tiltakene ett for ett fra dagens situasjon.
  function waterfall(s) {
    var cur = preset('today');
    var steps = [{ label: 'I dag', total: travelTime(cur).total, delta: 0 }];
    function step(label, fn) {
      var before = travelTime(cur).total;
      fn(cur);
      var after = travelTime(cur).total;
      if (Math.abs(after - before) > 0.05) steps.push({ label: label, total: after, delta: after - before });
    }
    if (s.fewStops) step(['Ingen', 'Ett', 'To', 'Tre', 'Fire'][nStopsOn(s)] + ' stopp i stedet for 13', function (c) { c.fewStops = true; STOPKEYS.forEach(function (k) { c[k] = s[k]; }); });
    if (s.tilt) step('Krengehastighet utnyttes fullt', function (c) { c.tilt = true; });
    if (s.priority) step('Forkjørsrett', function (c) { c.priority = true; });
    if (s.loops) step('Ekstra kryssingsspor', function (c) { c.loops = true; c.loopCount = s.loopCount; });
    if (s.icHamar) step('Dobbeltspor ferdig til Hamar', function (c) { c.icHamar = true; });
    var anyCurve = CURVES.some(function (c) { return s.curves[c.id]; });
    if (anyCurve) step('Kurveutrettinger', function (c) { c.curves = clone(s.curves); c.realization = s.realization; });
    if (s.level2) step('Dobbeltspor Hamar–Lillehammer m.m.', function (c) { c.level2 = true; });
    if (s.v250) step('250 km/t Oslo–Hamar', function (c) { c.v250 = true; });
    if (s.level2 && s.l2v250) step('250 km/t Hamar–Lillehammer', function (c) { c.l2v250 = true; });
    if (s.meetAllow) step('Tid til møter i ruteplanen', function (c) { c.meetAllow = s.meetAllow; });
    // dagens rute har 4,5 % tillegg; planen går ned til s.slack, forsvart av forkjørsretten
    step('Mindre rutetillegg, 4,5 → ' + String(s.slack).replace('.', ',') + ' %', function (c) { c.slack = s.slack; });
    return steps;
  }

  // --- Kostnad -------------------------------------------------------------
  var TALL = ['Ingen', 'Ett', 'To', 'Tre', 'Fire', 'Fem', 'Seks'];
  var LOOP_COST = 0.35;    // mrd. kr per forlenget kryssingsspor før påslag [A]; Kvam kostet nesten 0,2 mrd. kr i 2019 [K], ca. 0,26 i 2025-kroner
  var NEW_SET = 0.326;     // mrd. kr per nytt fjerntogsett på 220 m: 163 mill. kr per 110 m [K: Jernbanedirektoratet, fjerntogstrategien, 2025-kr]
  var ISLANDS = [{ name: 'Kvam–Sjoa', km: 10 }, { name: 'Oppdal–Ulsberg', km: 6 }];
  var ISLAND_COST = 0.15;  // mrd. kr per km dobbeltspor langs eksisterende spor i lett terreng, før påslag. Bane NORs byggeklosser (2022) gir 0,07–0,12 for spor, signal og strøm; bruer, kryssinger og sporveksler kommer i tillegg [K/A]
  // Samtidig innkjør: 10 av 45 kryssingsspor Hamar–Heimdal har det i dag. De nye lange sporene på Fokstua og Berkåk bygges med det.
  var SI_MISSING = 35;
  var SI_COST = 0.065;     // mrd. kr per stasjon før påslag: byggeklossen «samtidig innkjør, ikke spesifisert omfang» er 50 mill. 2019-kr [K: KVU Kongsvingerbanen, kostnadsestimater], prisjustert [A]
  function nSimEntry(s) { return s.simEntry ? SI_MISSING - (s.loops ? 2 : 0) : 0; }
  var FLEET_LIFE = 20;     // år de oppgraderte togene varer [A]
  var NEW_LIFE = 30;       // år et nytt togsett varer [A]
  function investment(s) {
    var up = 1 + s.uplift / 100, items = [];
    var curveBase = CURVES.reduce(function (a, c) { return a + (s.curves[c.id] && !(c.id === 'brumunddal' && s.level2) ? c.cost : 0); }, 0);
    if (curveBase) items.push({ id: 'curves', label: 'Kurveutrettinger og tunneler', base: curveBase, value: curveBase * up });
    var nl = nLoops(s), sets = fleetSets(s);
    if (nl) items.push({ id: 'loops', label: TALL[nl] + (nl === 1 ? ' langt' : ' lange') + ' kryssingsspor', base: LOOP_COST * nl, value: LOOP_COST * nl * up });
    var nsi = nSimEntry(s);
    if (nsi) items.push({ id: 'simentry', label: 'Samtidig innkjør på ' + nsi + ' kryssingsspor', base: SI_COST * nsi, value: SI_COST * nsi * up });
    if (s.islands) { var ikm = ISLANDS.reduce(function (a, i) { return a + i.km; }, 0); items.push({ id: 'islands', label: 'Dobbeltspor ' + ISLANDS.map(function (i) { return i.name; }).join(' og ') + ' (' + ikm + ' km)', base: ikm * (s.islandCost || ISLAND_COST), value: ikm * (s.islandCost || ISLAND_COST) * up }); }
    if (s.tilt || s.business) {
      // per sett: 80 mill. kr til ETCS om bord, elektronikk (deler av den elektriske utrustningen fra 1999), vintertiltak og levetidsforlengelse,
      // 30 mill. kr til full fornyelse av krengesystemet (aktuatorer, sensorer, styring og dempere, med delelager), 18 mill. kr til kontorvogner.
      // I tillegg 0,3 mrd. kr til utvikling, prosjektering, godkjenning og prøvekjøring, som koster omtrent det samme for fem som for mange sett [A].
      // Til sammenligning: X2000, 3,5 mrd. SEK for 36 sett i 2014 med nytt elektrisk utstyr, rundt 140 mill. kr per sett i dagens kroner [K: SJ]
      var fleet = 0.30 + sets * ((s.tilt ? 0.080 + MARKET.tiltOverhaul : 0) + (s.business ? 0.018 : 0));
      items.push({ id: 'fleet', label: 'Oppgradering av ' + sets + ' togsett', base: fleet, value: fleet * up });
    }
    if (s.v250 || (s.level2 && s.l2v250)) items.push({ id: 'v250', label: '250 km/t: ombygging av tog, signal og godkjenning', base: 0.65, value: 0.65 * up });
    if (s.workTime) items.push({ id: 'net', label: 'Nettdekning i tunneler og om bord', base: 0.15, value: 0.15 * up });
    if (s.level2) items.push({ id: 'level2', label: 'Dobbeltspor 66 km (Jernbanedirektoratets anslag)', base: 43.5, value: 43.5 });
    var total = items.reduce(function (a, i) { return a + i.value; }, 0);
    var infra = items.filter(function (i) { return i.id !== 'fleet'; }).reduce(function (a, i) { return a + i.value; }, 0);
    return { items: items, total: total, infra: infra };
  }

  // --- Marked og økonomi ---------------------------------------------------
  var MARKET = {
    endpoint: 1800000,     // reiser/år Oslo–Trondheim, alle transportmidler [K]
    trainShare: 0.19, airShare: 0.57, carShare: 0.23, // [K]
    airRoute: 1900000,     // flypassasjerer OSL–TRD 2023 inkl. transfer [K]
    seatsPerSet: 204,      // seter per sett av type 73 [K]
    departures: 4 * 365,
    maxLoad: 0.75,         // høyeste årsbelegg vi regner med [A]; dagens belegg oppgitt til 77 % [K]
    // Nye fjerntog fra Norske tog (Stadler FLIRT Nordic Express, åtte vogner, 220 m) på F6. 542 seter i ren dagversjon,
    // 439 sitteplasser om dagen i versjonen med sovekupeer [K: Global Railway Review 2023,
    // https://www.globalrailwayreview.com/article/143023/the-state-of-the-art-long-distance-train-soon-be-running-in-norway/].
    // Dovrebanen har nattog, så settene antas å være kombinert dag/natt: 439 [A]. Ett sett per avgang [A].
    ordSeatsPerSet: 439,
    ordSetsPerDep: 1,
    divertShare: 0.40,     // andel av dagens togreisende som velger ekspressen [A]
    fromAirShare: 0.35,    // andel av nye togreiser som kommer fra fly [A]
    intermediate: 0.25,    // reisende til/fra Hamar, Lillehammer, Otta, som andel av endepunktsreisende [A]
    vot: 300,              // kr/time, veid 30 % tjeneste / 70 % fritid, TØI 2020 oppjustert [K/A]
    businessShare: 0.30,   // andel tjenestereiser blant endepunktsreisende [A]
    votBusiness: 545,      // kr/time for tjenestereiser med tog over 200 km: 419 kr i 2018 [K, TØI 1762/2020], oppjustert 30 %
    policyTrips: 25000,    // tjenestereiser per år som flyttes fra fly av statens reisepolicy [A]; ca. 6 % av tjenestereisene med fly mellom byene
    meetsPerRun: 8.5,      // møter og forbikjøringer per ekspressavgang på enkeltsporet [A]
    waitPerMeet: 6,        // min ekstra venting for det andre toget per møte [A]
    waitWeight: 0.25,      // vekt på skjult ventetid mot ombordtid for lange reiser [A]
    freqElast: 0.3,        // frekvenselastisitet, norske studier 0,2–0,43 [K: Oslo Economics for Jernbanedirektoratet]
    ordPairCost: 60,       // mill. kr/år for én ordinær dagavgang i hver retning, 404 000 togkm [A]
    overflowToTrain: 0.5,  // andel av nye ekspressreisende som tar ordinært tog når ekspressen er full [A]
    shortTrips: 156000,    // reiser under 200 km med fjerntogene per år: 737 000 [K] minus reiser over 200 km i modellen [A]
    shortRegional: 0.5,    // andel av dem som har regiontog som alternativ (Oslo–Hamar/Lillehammer) [A]
    shortFare: 300,        // snittpris for kortere reiser, kr [A]
    votMarginal: 150,      // kr/time for de som bytter til ordinært tog når ekspressen er full: under snittet for fritidsreiser [A]
    trainHour: 17000,      // kr per togtime for tog som venter, snitt av godstog og persontog [A]
    // Passasjerdelen av satsen: om lag halvparten av møtene er med persontog (F6, regiontog og nattog), og for et persontog er
    // satsen tidsverdien til rundt 60 reisende. Resten er operatørens og vareeiernes kostnad (mannskap, materiell, last) [A].
    // Passasjerdelen tas ut når passasjerenes forsinkelse verdsettes i tillegg (paxWaitPV), så den ikke telles to ganger.
    waitPaxShare: 0.5,     // andel av ventende togtimer som er persontog [A]
    paxPerTrain: 60,       // reisende per persontog som venter [A]
    votOther: 195,         // kr/time fritid [K/A]
    co2PerPax: 0.043,      // tonn spart per reise flyttet fra fly til tog [K, Avinor/Asplan Viak 2020]
    co2Price: 2400,        // kr/tonn, karbonprisbane for luftfart 2030 [K, sekundært lest]
    opex: { low: 120, mid: 193, high: 286 },  // mill. kr/år [A, bygget opp post for post]
    tiltOverhaul: 0.030,   // mrd. kr per sett: full fornyelse av krengesystemet [A]
    tiltMaint: 6           // mill. kr/år per sett: tettere vedlikehold av krengesystem og hjul, reservedeler, smøring av skinnene i kurvene [A]
  };

  // Vekst [A]. Verdien per reise (tidsverdi, CO₂-pris) vokser med 1 % i året også når toget er fullt.
  // Trafikken, og dermed billettinntekten, vokser med 1 % i året bare så lenge det er ledige seter. Når ekspressen er full,
  // står antall reisende og billettinntekten stille. Billettprisene følger prisindeksen (ingen realprisvekst).
  // Kildene for renten og analyseperioden er Jernbanedirektoratets veileder [K]; vekstratene er egne anslag [A].
  var GROWTH = { value: 0.01, traffic: 0.01 };
  function pvFactor(g, stop, H) { // H år (standard 75), 4 % i 40 år, deretter 3 % [K for renten]; g: årlig realvekst [A]; stop: året veksten stopper (standard: ingen stopp)
    if (g === undefined) g = 0.01;
    if (H === undefined) H = 75;
    if (stop === undefined) stop = H;
    var f = 0, d = 1, y;
    for (y = 1; y <= H; y++) { d /= (y <= 40 ? 1.04 : 1.03); f += d * Math.pow(1 + g, Math.min(y, Math.max(0, stop))); }
    return f;
  }

  function disc(y) { return y <= 40 ? Math.pow(1.04, -y) : Math.pow(1.04, -40) * Math.pow(1.03, -(y - 40)); }
  // Nåverdi av nye togsett når de oppgraderte er utslitt, og igjen når de nye er utslitt. Restverdi trekkes fra ved periodens slutt (år H).
  // Varer de oppgraderte togene hele perioden, trengs ingen nye.
  function renewalPV(sets, life, H) {
    life = life || FLEET_LIFE; H = H || 75;
    var cost = sets * NEW_SET * 1000, pv = 0, y, last = 0;
    if (life >= H) return { cost: 0, year: life, pv: 0 };
    for (y = life; y < H; y += NEW_LIFE) { pv += cost * disc(y); last = y; }
    pv -= cost * (1 - (H - last) / NEW_LIFE) * disc(H);
    return { cost: cost / 1000, year: life, pv: pv };
  }
  // Nåverdi (mill. kr) av en investering på c mill. kr betalt i år t0 (negativ = før oppstart), med levetid L: fornyes når den er
  // utslitt innenfor perioden, og verdien som er igjen i år H trekkes fra (lineær avskrivning) [K: R-109/2021, restverdi].
  function lifePV(c, t0, L, H) {
    var pv = 0, y = t0, last = t0;
    for (; y < H; y += L) { pv += c * (y < 0 ? Math.pow(1.04, -y) : disc(y)); last = y; }
    return pv - c * Math.max(0, 1 - (H - last) / L) * disc(H);
  }
  // Levetid for investeringene (år) [A]. Togombyggingen varer like lenge som togene (FLEET_LIFE); etter det gjelder renewalPV.
  var ITEM_LIFE = { loops: 40, simentry: 40, islands: 40, level2: 40, net: 15, v250: 20 };

  // Passasjerdelen av satsen for ventende tog, kr per togtime
  function trainHourPax() { return Math.min(MARKET.trainHour, MARKET.waitPaxShare * MARKET.paxPerTrain * MARKET.vot); }
  // Nåverdi (mrd. kr, positiv = kostnad) av passasjerdelen av ventekostnaden i netto nåverdi. Når passasjerenes forsinkelse
  // fra simuleringen legges til netto nåverdi, legges dette tilbake, så de reisendes venting ikke telles to ganger.
  function paxWaitPV(s) { return run(s).economics.waitPaxPV; }

  function economics(s, tt, inv) {
    tt = tt || travelTime(s); inv = inv || investment(s);
    var M = MARKET, T = s.ttOverride ? s.ttOverride : tt.total + (s.simExpAdj || 0), T0 = REF.today, H = s.horizon || 75;   // ttOverride: reisetid satt for hånd (min)
    // Referansen er trafikken uten ekspressen: dobbeltspor til Hamar, nye fjerntog og godsstrategiens kryssingsspor. Dobbeltsporet til Hamar kommer uansett,
    // så de sju minuttene derfra regnes ikke som nytte av planen.
    var ref = preset('today'); ref.icHamar = s.icHamar;
    var Tref = s.refTime ? s.refTime : travelTime(ref).total + (s.simRefAdj || 0);   // med F6-dagavgangenes planlagte kjøretid i den simulerte referansen
    var existing = M.endpoint * M.trainShare;
    var none = Math.max(0, T0 - tt.total) / 60 < 0.02 && !s.business && !s.ttOverride;   // ingen ekspress: dagens tilbud (beregnet tid, ikke overstyrt)
    var depRatio = nDeps(s) / 2;

    // Etterspørsel fra den lille NTM6-modellen (ntm.js), for alle sonepar over 200 km i korridoren.
    // Tog er ekspress pluss dagens ordinære tog. Referansen er dagens tilbud med dobbeltspor til Hamar.
    var refSup = NTM.todaySupply(); refSup.ordTime = Tref / 60;
    var sup = NTM.todaySupply(); sup.ordTime = (Tref + (none ? 0 : (s.ordPenalty || 0))) / 60;
    if (!none) {
      sup.express = true; sup.expTime = T / 60; sup.expFare = s.fare; sup.expDeps = nDeps(s);
      sup.expStops = { stopHamar: s.fewStops ? s.stopHamar : true, stopLillehammer: s.fewStops ? s.stopLillehammer : true,
        stopDombas: s.fewStops ? s.stopDombas : true, stopStoren: s.fewStops ? s.stopStoren : true };
      sup.comfort = s.business ? s.comfort / 100 : 0;                              // kontorvogner og nett i ekspressen
      sup.workGain = s.business && s.workTime ? s.workGain / 100 : 0;              // ekstra for tjenestereiser, 0 som standard
    }
    // Forutsetninger om resten av transporttilbudet (fly, bil, buss, ordinære tog) gjelder både referansen og planen
    var cx = s.ctx || {};
    ['ordTime', 'ordDeps', 'ordFare', 'airFare', 'airDeps', 'airTime', 'carCost', 'busOn', 'airResp'].forEach(function (k) {
      if (cx[k] !== undefined && cx[k] !== null) { sup[k] = cx[k]; refSup[k] = cx[k]; }
    });
    if (s.airPrice) { sup.airFare += 500; refSup.airFare += 500; }                 // flyprisvirkemiddel: del av referansen, ikke nytte av planen
    if (!none && !(s.ctx && s.ctx.ordDeps)) sup.ordDeps = s.ordDeps === undefined ? 5 : s.ordDeps;
    var nt = NTM.run(sup, refSup, s.ntmScale);
    var policy = !none && s.statePolicy ? M.policyTrips : 0;                       // reisepolicy kommer i tillegg [A]
    var fresh = Math.max(0, nt.tot.train - nt.ref.train) + policy;                // nye togreiser i korridoren
    var expAll = nt.expTrips + policy;                                             // alle ekspressreiser
    var e2e = none ? 0 : nt.expEnd + policy;                                       // ekspressreiser mellom endebyene
    var mid = none ? 0 : nt.expTrips - nt.expEnd;                                  // ekspressreiser til og fra stopp underveis
    var diverted = Math.max(0, expAll - fresh);                                    // fra dagens ordinære tog
    var fromAir = Math.max(0, nt.ref.air - nt.tot.air) + policy;
    var fromCar = Math.max(0, nt.ref.car - nt.tot.car);
    var userBenefit = nt.benefit;                                                  // trafikantnytte, mill. kr per år
    var deps = M.departures * depRatio;
    var seats = s.seatsPerTrain || M.seatsPerSet * setsPerTrain(s);   // seatsPerTrain: annet materiell (nye fjerntog: 439)
    var peak = (nt.maxSegment + policy / 2) / 365;                                 // flest reisende per dag og retning på én strekning
    var cap = seats * nDeps(s) * M.maxLoad, capped = false;
    // Når ekspressen er full, får ikke alle plass. De som ikke får plass, reiser som om ekspressen ikke fantes for dem:
    // med ordinært tog, med fly eller bil, eller blir hjemme, slik NTM gir det for planens ordinære tilbud uten ekspress.
    // Teknisk: på soneparene som bruker den travleste strekningen, regnes en andel phi av de reisende i en verden uten
    // ekspress (nt0), resten i verden med ekspress (nt). Andelen er satt slik at ekspressen akkurat fylles. Da følger
    // trafikantnytte, billettinntekt og overganger samme fordeling, så et prisgrep ved full ekspress i hovedsak blir en
    // overføring mellom reisende og operatør. Pris og komfort gir ingen gevinst til dem som ikke kommer med.
    // Med tilfeldig fordeling (følsomhet) er det tilfeldig hvem som ikke får plass. [A] Bare den travleste strekningen er bindende.
    // Standard (s.rationing = 'price'): plassene fordeles med pris (skyggepris), se nedenfor. 'random' (tilfeldig fordeling) er en følsomhet.
    // Reisepolicyen er avtalt og får alltid plass.
    var transferM = 0, overflow = 0, lostTrips = 0, toOrd = 0, newToOrd = 0, nt0 = null, phi = 0, peakSeg = -1, totB = nt.tot;
    var expServed = nt.expTrips, expEndServed = nt.expEnd, freshShare1 = Math.min(1, Math.max(0, fresh - policy) / Math.max(1, nt.expTrips));
    var trainRev = nt.trainRevenue, expRevServed = nt.expRevenue;
    var ordPair = nt.pairs.map(function (pr) { return pr.scen.train - pr.exp; });   // ordinære togreiser per sonepar, per år
    if (!none && peak > cap && s.rationing === 'price') {
      // Følsomhet: plassene fordeles med pris. Skyggeprisen p* er ekspressprisen der etterspørselen akkurat fyller
      // toget; de som ikke får plass, er de som ikke ville reist med ekspressen til p*. De som reiser, betaler fortsatt
      // s.fare, så forskjellen er en overføring fra operatøren til dem. Et prisgrep under p* er da bare en overføring.
      var supP = JSON.parse(JSON.stringify(sup)), lo = s.fare, hi = s.fare * 6, ntP;
      var fits = function (p) { supP.expFare = p; ntP = NTM.run(supP, refSup, s.ntmScale); return (ntP.maxSegment + policy / 2) / 365 <= cap; };
      for (var it = 0; it < 30; it++) { var mp = (lo + hi) / 2; if (fits(mp)) hi = mp; else lo = mp; }
      fits(hi); nt0 = ntP; totB = ntP.tot;
      var transfer = 0;                                                            // (p* − pris) for de som reiser, per sonepar
      ntP.pairs.forEach(function (pr, i) {
        var r = Math.pow(pr.pair.km / 553, 0.7);
        transfer += pr.exp * (hi - s.fare) * r;
        var o = pr.scen.train - pr.exp; toOrd += o - ordPair[i]; ordPair[i] = o;
      });
      overflow = Math.max(0, nt.expTrips - ntP.expTrips); lostTrips = overflow - toOrd;
      transferM = transfer / 1e6; userBenefit = ntP.benefit + transferM; trainRev = ntP.trainRevenue - transfer; expRevServed = ntP.expRevenue - transfer;
      expServed = ntP.expTrips; expEndServed = ntP.expEnd;
      fresh = Math.max(0, totB.train - nt.ref.train) + policy;
      fromAir = Math.max(0, nt.ref.air - totB.air) + policy;
      fromCar = Math.max(0, nt.ref.car - totB.car);
      capped = true;
    } else if (!none && peak > cap) {
      var sup0 = JSON.parse(JSON.stringify(sup));
      sup0.express = false; sup0.expDeps = 0; sup0.comfort = 0; sup0.workGain = 0;   // samme ordinære tilbud, uten ekspress
      nt0 = NTM.run(sup0, refSup, s.ntmScale); totB = {};
      var segE = NTM.ZONES.slice(1).map(function () { return 0; });
      nt.pairs.forEach(function (pr) { for (var j = pr.pair.a; j < pr.pair.b; j++) segE[j] += pr.exp / 2; });
      peakSeg = segE.indexOf(Math.max.apply(null, segE));
      overflow = Math.min((peak - cap) * 365 * 2, 2 * segE[peakSeg]);
      phi = overflow / Math.max(1, 2 * segE[peakSeg]);                             // andel som ikke får plass på disse soneparene
      NTM.MODES.forEach(function (m) { totB[m] = nt.tot[m]; });
      nt.pairs.forEach(function (pr, i) {
        if (!(pr.pair.a <= peakSeg && peakSeg < pr.pair.b)) return;
        var p0 = nt0.pairs[i];
        userBenefit += phi * (p0.benefit - pr.benefit);
        trainRev += phi * (p0.trainRev - pr.trainRev);
        expRevServed -= phi * pr.expRev;
        expServed -= phi * pr.exp;
        if (pr.pair.end) expEndServed -= phi * pr.exp;
        NTM.MODES.forEach(function (m) { totB[m] += phi * (p0.scen[m] - pr.scen[m]); });
        var extraOrd = phi * (p0.scen.train - ordPair[i]);                          // tar ordinært tog i stedet
        toOrd += extraOrd; ordPair[i] += extraOrd;
      });
      lostTrips = overflow - toOrd;                                                // reiser som før eller blir hjemme
      fresh = Math.max(0, totB.train - nt.ref.train) + policy;
      fromAir = Math.max(0, nt.ref.air - totB.air) + policy;
      fromCar = Math.max(0, nt.ref.car - totB.car);
      capped = true;
    }
    var freshNP = Math.max(0, fresh - policy);
    var expNew = Math.min(freshNP, expServed * freshShare1);                       // nye togreisende i ekspressen
    newToOrd = freshNP - expNew;                                                   // nye togreisende i ordinære tog
    diverted = none ? 0 : Math.max(0, expServed - expNew);                         // fra dagens ordinære tog
    e2e = none ? 0 : expEndServed + policy;
    mid = none ? 0 : expServed - expEndServed;
    var pax = none ? 0 : e2e + mid;
    var revenue = none ? 0 : (expRevServed + policy * s.fare) / 1e6;
    // Nye billettinntekter: endring i det togreisende betaler i korridoren, pluss policyreiser
    // Reisepolicyen gir ingen ny billettinntekt i nytteberegningen: arbeidsgiveren betaler billetten i stedet for flybilletten,
    // og den regnes ikke som en gevinst for noen [A].
    var newRevenue = none ? 0 : (trainRev - nt.refTrainRevenue) / 1e6;
    // Reiser under 200 km med de ordinære togene (Otta, Oppdal, Støren osv.) får lengre skjult ventetid når avganger kuttes.
    // Verdsatt med NTM6s fritidskoeffisienter for ventetid. Halvparten antas å ha regiontog som alternativ [A].
    var nOrd = s.ordDeps === undefined ? 5 : s.ordDeps, shortLoss = 0, tripsLost = 0;
    if (!none && nOrd < 5) {
      var affected = M.shortTrips * (1 - M.shortRegional);
      var perTrip = -NTM.COEF.fri.wPt / -NTM.COEF.fri.cost * 100 * NTM.CPI * (Math.sqrt(NTM.wait(nOrd)) - Math.sqrt(NTM.wait(5)));
      tripsLost = affected * (1 - Math.pow(nOrd / 5, M.freqElast));
      shortLoss = (affected - tripsLost / 2) * perTrip / 1e6;                       // regel om halvparten for reiser som faller bort
      // tregere F6 rammer også de korte reisene, i snitt rundt en fjerdedel av strekningen [A]
      shortLoss += M.shortTrips * (s.ordPenalty || 0) * 0.25 / 60 * M.vot / 1e6;
      newRevenue -= tripsLost * M.shortFare / 1e6;
    }
    // Kapasitet i de ordinære togene (nye fjerntog på F6). Belegg per strekning og retning: ordinære reiser over 200 km per
    // sonepar (inkludert dem som ikke fikk plass i ekspressen), pluss reiser under 200 km. De korte reisene fordeles på
    // sonepar under 200 km etter folketall og avstand som i NTM, (pop·pop)/km^2 [A]. Belegget er snitt over året, som for
    // ekspressen, med M.maxLoad som tak. Overskuddet mister turen: billettinntekten faller bort, og de reisende taper i snitt
    // halvparten av en nytte per reise anslått til billettprisen (regel om halvparten) [A]. Overgang til fly og bil for dem
    // er ikke regnet med i CO₂ [A].
    var ordLoad = 0, ordOverflow = 0, ordSeats = M.ordSeatsPerSet * (s.ordSets || M.ordSetsPerDep), ordPeakSeg = -1;
    if (!none && nOrd > 0) {
      var Z = NTM.ZONES, segO = Z.slice(1).map(function () { return 0; }), fareO = segO.slice(), shortW = [], wTot = 0;
      nt.pairs.forEach(function (pr, i) {
        var f = sup.ordFare * Math.pow(pr.pair.km / 553, 0.7);                      // ordinær billett for soneparet, som i NTM (distFare)
        for (var j = pr.pair.a; j < pr.pair.b; j++) { segO[j] += ordPair[i] / 730; fareO[j] += ordPair[i] / 730 * f; }
      });
      Z.forEach(function (a, i) { Z.forEach(function (b, j) {
        if (j > i && b.km - a.km < 200) { var w = a.pop * b.pop / Math.pow(b.km - a.km, NTM.BASE.gravity); shortW.push([i, j, w]); wTot += w; }
      }); });
      var shortNow = M.shortTrips - tripsLost;
      shortW.forEach(function (q) { for (var j = q[0]; j < q[1]; j++) { var n = shortNow * q[2] / wTot / 730; segO[j] += n; fareO[j] += n * M.shortFare; } });
      var ordPeak = Math.max.apply(null, segO);
      ordPeakSeg = segO.indexOf(ordPeak);
      ordLoad = ordPeak / nOrd;                                                    // reisende per avgang på travleste strekning
      var ordCap = ordSeats * M.maxLoad * nOrd;
      if (ordPeak > ordCap) {
        ordOverflow = (ordPeak - ordCap) * 730;                                    // reiser per år som ikke får plass
        var avgFare = fareO[ordPeakSeg] / ordPeak;
        newRevenue -= ordOverflow * avgFare / 1e6;
        userBenefit -= ordOverflow * avgFare / 2 / 1e6;
      }
    }
    var opex = M.opex[s.opex] * depRatio * (0.4 + 0.6 * (s.opexSetsPerTrain || setsPerTrain(s)) / 2) + (s.tilt && !none ? M.tiltMaint * fleetSets(s) : 0);
    // Færre ordinære avganger sparer drift: rundt 60 mill. kr i året per avgang i hver retning (fram og tilbake) [A]
    var ordSaved = none ? 0 : Math.max(0, 5 - (s.ordDeps === undefined ? 5 : s.ordDeps)) * (s.ordPairCost || M.ordPairCost);
    var saved = Math.max(0, Tref - T) / 60;
    if (none) { diverted = fresh = policy = e2e = mid = pax = revenue = newRevenue = opex = 0; }
    var load = none ? 0 : Math.min(peak, cap) / (seats * nDeps(s));   // belegg etter at overskuddet har tatt ordinære tog
    var curveMin = CURVES.reduce(function (a, c) { return a + (s.curves[c.id] ? c.save * s.realization / 100 : 0); }, 0) + (s.level2 ? 14.5 : 0);
    var business = (e2e - policy) * M.businessShare + policy;                      // tjenestereisende om bord
    var nl = nLoops(s);
    // Andre tog venter når ekspressen har forkjørsrett. Hvert ekstra langt kryssingsspor for ekspressen kutter ventingen med 5 % [A]
    var waitHours = none ? 0 : priorityEff(s) * M.meetsPerRun * deps * M.waitPerMeet / 60 * (1 - 0.05 * nl);
    var waitPax = waitHours * trainHourPax() / 1e6;                                // passasjerdelen av ventekostnaden, mill. kr/år
    var renew = none ? { cost: 0, year: FLEET_LIFE, pv: 0 } : renewalPV(fleetSets(s), s.fleetLife, H);
    // Investeringen betales i snitt invLead år før oppstart, og fornyes eller får restverdi etter levetiden (ITEM_LIFE).
    var lead = s.invLead || 0, invPV = 0;
    inv.items.forEach(function (it) { var c = it.value * 1000, fl = (s.fleetLife || FLEET_LIFE) + lead;
      // ombyggingen varer til togene er utslitt (år fleetLife); da tar renewalPV over, så den fornyes ikke her
      invPV += it.id === 'fleet' ? c * Math.pow(1.04, lead) - c * Math.max(0, 1 - (H + lead) / fl) * disc(H) : lifePV(c, -lead, ITEM_LIFE[it.id] || 40, H); });
    // Togparken. Uten ekspressen kjører alle de fem F6-dagavgangene i hver retning med nye fjerntog. Med planen trengs
    // (5 − ordDeps) færre sett: ett sett tar én avgang hver vei om dagen [A]. Staten må uansett kjøpe flere enn de 17 som er bestilt
    // (opsjoner) [K: Samferdselsdepartementet 2026; Jernbanedirektoratet, Fjerntogstrategi 2026], så hvert sett som ikke trengs, er
    // et sett mindre å kjøpe, invLead år før oppstart, med 30 års levetid og restverdi ved periodens slutt. Driftsinnsparingen
    // (ordPairCost) dekker ikke kapitalen [A].
    var fleetSaved = none || s.noFleetSaving ? 0 : Math.max(0, 5 - (s.ordDeps === undefined ? 5 : s.ordDeps)) * (s.ordSetsPerDep || M.ordSetsPerDep);
    var fleetSavedPV = fleetSaved ? lifePV(fleetSaved * NEW_SET * 1000, -lead, NEW_LIFE, H) : 0;
    // Uten ekspressen kunne krengetogene fra Dovrebanen gått på Sørlandsbanen et par år til, til de nye togene kommer dit. Med planen
    // må Sørlandsbanen få like mange nye sett rundt sorlandYears år tidligere: kostnaden er renten på kjøpet i de årene [A].
    var sorYears = s.sorlandYears === undefined ? 2 : s.sorlandYears;
    var sorlandPV = none ? 0 : fleetSets(s) * NEW_SET * 1000 * (1 - disc(sorYears));

    var b = {
      users: userBenefit,
      shortTrips: -shortLoss,                                                      // kortere reiser som mister ordinære avganger                                                         // reisetid, komfort og avganger; policyreiser får ingen gevinst
      otherTrains: (existing - diverted) * (curveMin / 60) * M.votOther / 1e6,
      co2: fromAir * M.co2PerPax * M.co2Price / 1e6,
      freight: nl * s.freight,
      waiting: -waitHours * M.trainHour / 1e6,
      operator: newRevenue - opex + ordSaved,
      infraUpkeep: -inv.infra * 1000 * 0.004
    };
    var annual = 0, key;
    for (key in b) annual += b[key];
    // Nytte vokser med verdien per reise (GROWTH.value). Billettinntekter vokser med trafikken (GROWTH.traffic), men bare
    // til ekspressen er full: året da etterspørselen på travleste strekning når kapasiteten. Er den full fra start, står
    // inntekten stille hele perioden (revGrowthFull: følsomhet med vekst likevel). Driftskostnad, sparte avganger og
    // vedlikehold vokser ikke [A].
    var capYear = none ? 75 : capped ? 0 : peak > 0 ? Math.log(cap / peak) / Math.log(1 + GROWTH.traffic) : 75;
    var f = pvFactor(GROWTH.value, undefined, H), f0 = pvFactor(0, undefined, H), opCost = -opex + ordSaved;
    var fRev = s.revGrowthFull ? pvFactor(s.revGrowthFull, undefined, H) : pvFactor(GROWTH.traffic, Math.min(capYear, H), H);
    var pvB = {};
    for (key in b) pvB[key] = b[key] * f;
    pvB.operator = (b.operator - opCost) * fRev + opCost * f0;
    // Skyggeprisen ved full ekspress er en overføring fra operatøren til de reisende. Den skal ha samme vekst på begge sider,
    // ellers gir den et overskudd bare fordi nytten og inntekten vokser ulikt.
    if (capped && transferM) pvB.users -= transferM * (f - fRev);
    pvB.infraUpkeep = b.infraUpkeep * f0;
    var publicPV = -pvB.operator - pvB.infraUpkeep;   // statsbudsjettet: et overskudd i togdriften reduserer statens kjøp
    var budgetPV = invPV + renew.pv - fleetSavedPV + sorlandPV + publicPV;
    var pvSum = 0; for (key in pvB) pvSum += pvB[key];
    var taxCost = 0.2 * budgetPV;
    var npv = pvSum - invPV - renew.pv + fleetSavedPV - sorlandPV - taxCost;
    return {
      existing: existing, diverted: diverted, fresh: fresh, fromAir: fromAir, fromCar: fromCar, ntm: nt, e2e: e2e, mid: mid, pax: pax, capped: capped,
      none: none, seatsYear: seats * deps, load: load, peak: peak, overflow: overflow, lostTrips: lostTrips, toOrd: toOrd, overflowShare: phi, nt0: nt0,
      // Ordinære tog: reisende per avgang på travleste strekning (før taket), seter per avgang, andel av setene,
      // reiser per år som ikke får plass, og hvilken strekning (indeks i NTM.ZONES: 0 = Oslo–Hamar)
      ordLoad: ordLoad, ordSeats: ordSeats, ordLoadShare: ordSeats ? Math.min(ordLoad, ordSeats * M.maxLoad) / ordSeats : 0, ordOverflow: ordOverflow, ordPeakSeg: ordPeakSeg, shortLoss: shortLoss, sup: sup, refSup: refSup,
      airShareWon: fromAir / (M.endpoint * M.airShare),
      revenue: revenue, opex: opex, result: revenue - opex, newRevenue: newRevenue,
      benefits: b, pvB: pvB, waitPax: waitPax, waitPaxPV: waitPax * f / 1000, waitPV: -pvB.waiting / 1000, T: T, Tref: Tref, horizon: H,
      invPV: invPV / 1000, fleetSaved: fleetSaved, fleetSavedPV: fleetSavedPV / 1000, sorlandPV: sorlandPV / 1000, transferPV: transferM * (f - fRev) / 1000, revFactor: fRev, capYear: capYear,
      // Overganger etter kapasitetskuttet. express: hvor ekspressens reisende kommer fra (summen er pax).
      // ordinary: nye togreisende som tar ordinært tog fordi ekspressen er full. fresh = alle nye togreiser.
      flows: none ? null : (function () {
        // totB: reiser per transportmiddel etter at de som ikke får plass i ekspressen, er flyttet (lik nt.tot når det er plass)
        var kF = expNew / Math.max(1, freshNP), kO = newToOrd / Math.max(1, freshNP);
        var g = { air: Math.max(0, nt.ref.air - totB.air), car: Math.max(0, nt.ref.car - totB.car), bus: Math.max(0, nt.ref.bus - totB.bus) };
        g.generated = Math.max(0, freshNP - g.air - g.car - g.bus);
        var ex = { air: g.air * kF, airPolicy: policy, car: g.car * kF, bus: g.bus * kF, generated: g.generated * kF, ordinary: diverted };
        var od = { air: g.air * kO, car: g.car * kO, bus: g.bus * kO, generated: g.generated * kO };
        return { express: ex, ordinary: od };
      })(), budgetPV: budgetPV, taxCost: taxCost, annual: annual, pvFactor: f, npv: npv / 1000, bcr: npv / budgetPV,
      co2Tonnes: fromAir * M.co2PerPax, co2Cost: fromAir > 0 ? (b.co2 * f - npv) / (fromAir * M.co2PerPax * f) * 1e6 : 0, // kr per tonn: netto kostnad uten CO₂-gevinsten, delt på sparte tonn
      costPerMinute: inv.total * 1000 / Math.max(1, T0 - T),
      refTime: Tref, savedVsRef: saved * 60, business: business, policy: policy, renewal: renew, sets: none ? 0 : fleetSets(s), loops: nl
    };
  }

  // --- Politiske grep som følger av valgene ---------------------------------
  function politics(s, tt, inv, eco) {
    var list = [];
    function add(level, title, text) { list.push({ level: level, title: title, text: text }); }
    if (s.tilt) add('høy', 'Snu materiellstrategien: behold krengetog på Dovrebanen',
      'Dette er hovedgrepet. De nye fjerntogene har ikke krenging, og krengetogene skal etter planen fases ut. Pakken krever at ' + fleetSets(s) + ' sett av type 73 levetidsforlenges i rundt 20 år, får ERTMS, og at det settes av penger til krengesystemet. Uten krenging forsvinner over 20 minutter.');
    if (s.tilt || s.business) add('middels', 'Hold leveransen av nye fjerntog i rute',
      'Krengetogene går i dag på Dovrebanen og Sørlandsbanen, og B-varianten hos Vy. Staten vil flytte krengetogene fra Dovrebanen til Sørlandsbanen. Planen beholder dem på Dovrebanen, overhaler dem og gir F6-avgangene de nye fjerntogene. Sørlandsbanen må da få nye tog tidligere. 17 nye fjerntog er bestilt, og de første settes inn på Bergensbanen i 2028. Med færre ordinære avganger trenger Dovrebanen færre av dem. Analysen dekker de ' + FLEET_LIFE + ' årene type 73 varer.');
    if (s.priority) add('høy', 'Vedta absolutt forkjørsrett og gi den et rettslig feste',
      'Planen forutsetter at den vedtas. I dag går statlig kjøpte persontog først, så gods, og kommersielle persontog sist. Forkjørsretten må derfor inn i jernbaneforskriften eller i en trafikkavtale. Godstog og regiontog får lengre ventetid, og det bør sies åpent.');
    if (s.fewStops) add('middels', 'Tål at ekspressen kjører forbi ' + (13 - nStopsOn(s)) + ' stasjoner',
      'Otta, Oppdal, Støren og flere mister de raskeste avgangene. Oppdal er et stort reisemål og vil merke det mest. Det må kompenseres med et godt ordinært tilbud, ellers blir motstanden i Innlandet og Trøndelag stor.');
    if (s.icHamar) add('middels', 'Hold framdriften på dobbeltsporet til Hamar',
      'Siste del inn til Hamar er nå ventet ferdig rundt 2032. Sju minutter av reisetiden avhenger av at dette ikke skyves ut igjen.');
    var nCurves = CURVES.filter(function (c) { return s.curves[c.id]; }).length;
    if (nCurves) add('høy', 'Løft ' + nCurves + ' kurvetiltak inn i Nasjonal transportplan uten vanlig kø',
      'Ingen av tiltakene er utredet eller ligger i NTP 2025–2036. Jernbanedirektoratet anbefaler først en konseptvalgutredning fordi valget mellom Gudbrandsdalen og Østerdalen ikke er tatt. Kurveutrettinger låser det valget og må gå foran andre prosjekter.');
    if (s.curves.drivdalen || s.curves.gauldalen || s.curves.rosten) add('middels', 'Avklar naturinngrep tidlig',
      'Drivdalen ligger inntil verneområdene på Dovrefjell, og Gaula er et vernet vassdrag og lakseelv. Tunneler og nye bruer her krever statlig plan og tidlig avklaring med miljømyndighetene.');
    if (s.priority) add('høy', 'Bygg godsstrategiens kryssingsspor før ekspressen starter',
      'Planen forutsetter grunnalternativet i godsstrategien: forlengede spor på Øyer, Vinstra, Fokstua, Kongsvoll, Ulsberg, Berkåk og Soknedal og et nytt spor mellom Drivstua og Oppdal. De er ikke vedtatt. Uten dem blir det vanskeligere å holde forkjørsretten uten store forsinkelser for godstogene.');
    if (s.loops) add('lav', 'Bygg ekstra kryssingsspor for ekspressen',
      'Ekstra spor utover godsstrategien gir ekspressen litt kortere reisetid. Rapporten viser hva de gir når forsinkelsene og kostnaden er med.');
    if (s.level2) add('høy', 'Finn 43,5 mrd. kr til dobbeltspor',
      'Jernbanedirektoratets egen beregning gir netto nåverdi på minus 39 mrd. kr for denne pakken. Den kan bare vedtas som et rent politisk valg.');
    if (s.airPrice) add('høy', 'Gjør fly dyrere på strekningen',
      'En prisøkning på 500 kr per flyreise flytter langt flere til tog enn kortere reisetid alene. Det betyr høyere flypassasjeravgift eller andre avgifter, og rammer også dem som ikke har et togalternativ.');
    if (s.workTime) add('lav', 'Gjør reisetiden til reell arbeidstid',
      'I staten teller reisetid i arbeidstiden allerede som arbeidstid. Det som mangler er nett som holder hele veien og plass til å jobbe. Staten garanterer dekningen og ber egne virksomheter føre togtiden som vanlig arbeidstid.');
    if (s.statePolicy) add('lav', 'Presiser statens reisepolicy',
      'Statens reiseavtale sier allerede at reisen skal skje på den hurtigste, rimeligste og mest miljøvennlige måten. Presiseringen er at tog er førstevalg Oslo–Trondheim når reisen ikke krever retur samme dag.');
    if (nDeps(s) > 2) add('lav', 'Bestill flere ekspressavganger i trafikkavtalen',
      nDeps(s) + ' avganger i hver retning krever ' + fleetSets(s) + ' togsett av type 73. Det er en stor del av dem som er igjen, og driftskostnaden øker tilsvarende.');
    if (s.v250) add('høy', 'Godkjenn 25 år gamle tog for 250 km/t',
      'Ingen tilsvarende tog er oppgradert slik. Banen er bygget for 200–210 km/t. Tiltaket gir to–tre minutter.');
    if (eco.result < 0) add('middels', 'Sett av ' + Math.round(-eco.result / 10) * 10 + ' mill. kr i året til statlig kjøp',
      'Med nøkterne forutsetninger dekker ikke billettinntektene driften. Vinduet er ny trafikkavtale når dagens avtale for Trafikkpakke Nord går ut i desember 2030.');
    return list;
  }

  function run(s) {
    var tt = travelTime(s), inv = investment(s), eco = economics(s, tt, inv);
    return { time: tt, steps: waterfall(s), investment: inv, economics: eco, politics: politics(s, tt, inv, eco) };
  }

  function fmtTime(min) {
    var m = Math.round(min);
    return Math.floor(m / 60) + ' t ' + ('0' + (m % 60)).slice(-2) + ' min';
  }

  var api = { NEW_SET: NEW_SET, SI_COST: SI_COST, SI_MISSING: SI_MISSING, nSimEntry: nSimEntry, ISLANDS: ISLANDS, ISLAND_COST: ISLAND_COST, nDouble: nDouble, setsPerTrain: setsPerTrain, nDeps: nDeps, nLoops: nLoops, fleetSets: fleetSets, SEGMENTS: SEGMENTS, REF: REF, CURVES: CURVES, DEFAULTS: DEFAULTS, PRESETS: PRESETS, MARKET: MARKET, GROWTH: GROWTH, trainHourPax: trainHourPax, paxWaitPV: paxWaitPV, pvFactor: pvFactor,
    preset: preset, travelTime: travelTime, waterfall: waterfall, investment: investment, economics: economics, run: run, fmtTime: fmtTime, clone: clone };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Model = api;
})(typeof window !== 'undefined' ? window : this);
