/* Dovreekspressen – kart og styrepanel. Regnestykkene ligger i model.js. */
(function () {
  'use strict';
  var M = window.Model;
  var $ = function (id) { return document.getElementById(id); };
  var dark = false;   // én lys stil etter Jernbanedirektoratets profil
  var nf = function (v, d) { return v.toLocaleString('nb-NO', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); };
  var signed = function (v, d) { return (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), d); };
  var hm = function (min) { var m = Math.round(min); return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2); };

  var state = M.preset('lean');
  var activePreset = 'lean';
  var result = M.run(state);
  var todayResult = M.run(M.preset('today'));
  var route = null, routeOld = null, routeNew = null, map = null, markers = { measures: [] }, anim = { t: 0, playing: false, last: 0, brg: 0, followed: false };
  var OVERVIEW = { center: [10.2, 61.45], zoom: 7.2, pitch: 50, bearing: -12, duration: 1500 };

  // Hastighetsklasser: én fargetone, lys = sakte og mørk = fort (omvendt lyshet på mørkt kart)
  var CLASSES = [
    { max: 90, label: 'under 90 km/t' }, { max: 120, label: '90–119' }, { max: 160, label: '120–159' },
    { max: 200, label: '160–199' }, { max: 999, label: '200 og over' }
  ];
  var RAMP = ['#ABBCD1', '#829AB9', '#5879A2', '#2E578B', '#1F3B5E'];   // profilblå, lys = sakte
  var cls = function (v) { for (var i = 0; i < CLASSES.length; i++) if (v < CLASSES[i].max) return i; return 4; };

  // ---------------------------------------------------------------- panel
  var FLY = [
      { key: 'workTime', t: 'Arbeidstid om bord', s: 'Garantert nettilgang og mulighet til å føre reisetiden som arbeidstid' },
      { key: 'statePolicy', t: 'Statlig reisepolicy: tog først', s: 'Når reisen ikke krever retur samme dag' },
      { key: 'airPrice', t: 'Fly blir 500 kr dyrere', s: 'Høyere flypassasjeravgift på strekningen' }
  ];
  var TOGGLES = [
    { group: 'Drift', items: [
      { key: 'fewStops', t: 'Ekspressmønster', s: 'Kjører forbi alle stasjoner unntatt dem under' },
      { key: 'stopHamar', t: 'Stopp på Hamar', s: 'For reiser mot Trondheim. Oslo har regiontog', sub: true },
      { key: 'stopLillehammer', t: 'Stopp på Lillehammer', s: 'For reiser mot Trondheim. Oslo har regiontog', sub: true },
      { key: 'stopDombas', t: 'Stopp på Dombås', s: 'Overgang til Raumabanen mot Åndalsnes og Molde', sub: true },
      { key: 'stopStoren', t: 'Stopp på Støren', s: 'Overgang til Rørosbanen', sub: true },
      { key: 'tilt', t: 'Krengehastighet utnyttes fullt', s: 'Som i ruten fra år 2000' }
    ] },
    { group: 'Tog', items: [
      { key: 'business', t: '«Rullende kontor»', s: 'Kontorvogner, stillebokser, bedre nett' },
      { key: 'double', t: 'Doble togsett', s: '408 seter per avgang. Av: ett sett med 204 seter' }
    ] },
    { group: 'Bane', items: [
      { key: 'icHamar', t: 'Dobbeltspor ferdig til Hamar', s: 'Vedtatt, ventet rundt 2032. Kartet viser ny trasé' },
      { key: 'priority', t: 'Forkjørsrett', s: 'Ekspressen venter ikke på andre tog. Godsstrategiens kryssingsspor er bygget i både referansen og planen' },
      { key: 'loops', t: 'Ekstra kryssingsspor for ekspressen', s: 'Lange spor utover godsstrategien. Simuleringen viser at de ikke betaler seg. Antall under Forutsetninger' },
      { key: 'simEntry', t: 'Samtidig innkjør', s: 'På de 35 kryssingssporene Hamar–Heimdal som mangler det', tag: '3,0 mrd.',
        info: 'To tog kan kjøre inn i stasjonen fra hver sin side samtidig, i stedet for at det ene venter rundt tre minutter. Ti av 45 kryssingsspor har det i dag. Kostnaden er Jernbanedirektoratets byggekloss på 50 mill. 2019-kr per stasjon, prisjustert. Nytten er bedre punktlighet for alle tog, og den er ikke regnet i kroner her.' },
      { key: 'islands', t: 'Flyvende kryssinger', s: 'Dobbeltspor Kvam–Sjoa (10 km) og Oppdal–Ulsberg (6 km)', tag: '3,4 mrd.',
        info: 'Med tre avganger møtes ekspressene på Dombås, der begge stopper uansett. Med fire eller flere må de møtes i fart, og da trengs to strekninger med dobbeltspor. Anslått til 150 mill. kr per km før påslag. Modellen sjekker ikke om ruten går opp; slå dette på når avgangene er fire eller flere.' }
    ] },
    { group: 'Flere fra fly', items: FLY },
    { group: 'Større tiltak utenfor pakken', items: [
      { curve: 'brumunddal' }, { curve: 'rosten' }, { curve: 'drivdalen' }, { curve: 'storen' }, { curve: 'gauldalen' },
      { key: 'level2', t: 'Ambisjonsnivå 2', s: 'Dobbeltspor Hamar–Lillehammer og sør for Trondheim, 66 km', tag: '43,5 mrd.',
        info: 'Dobbeltsporet er først og fremst et tiltak for kapasitet og punktlighet: flere regiontog, færre forsinkelser og plass til mer gods. Her regnes bare kortere reisetid (14,5 min, Jernbanedirektoratets tall) for ekspressen og de ordinære fjerntogene, mot kostnaden på 43,5 mrd. kr. Nytte for regiontog, punktlighet og gods er ikke med. Jernbanedirektoratets egen analyse gir −39 mrd. kr, også den regnet for fjerntog.' },
      { key: 'l2v250', t: '250 km/t Hamar–Lillehammer', s: 'Dobbeltsporet bygget og brukt for 250 km/t', sub: true, parent: 'level2',
        info: 'En utredning for InterCity fra 2012 planla dobbeltsporet for opptil 250 km/t. Nyere delstrekninger bygges for 200 km/t. Anslått gevinst er rundt to minutter. Krever de samme togtiltakene som 250 km/t Oslo–Hamar.' },
      { key: 'v250', t: '240–250 km/t Oslo–Hamar', s: 'Krever ombygde tog og ny godkjenning',
        info: 'Type 73 er godkjent for 210 km/t. 240–250 km/t krever ombygde eller nye tog, oppgradert signalsystem (ERTMS) og egen godkjenning for høyhastighetstog. Gevinsten er to til tre minutter.' }
    ] }
  ];
  var SLIDERS = [
    { key: 'perDir', t: 'Ekspressavganger per retning', min: 1, max: 6, step: 1, unit: '', s: 'Per dag. Et tog som går ut om morgenen, går tilbake om kvelden.' },
    { key: 'ordDeps', t: 'Ordinære avganger per retning', min: 2, max: 5, step: 1, unit: '', s: 'Dagens fem dagavganger med alle stopp. Hver avgang som tas bort, sparer rundt 60 mill. kr i året.' },
    { key: 'loopCount', t: 'Antall ekstra kryssingsspor', min: 1, max: 6, step: 1, unit: '', s: 'Utover godsstrategiens grunnalternativ. Rundt 0,5 mrd. kr per spor med påslag.' },
    { key: 'slack', t: 'Rutetillegg', min: 1, max: 9, step: 0.5, unit: ' %', d: 1, s: 'Luft for variasjon i kjøringen. Planen bruker 3 %, mot rundt 4,5 % i dag: færre stopp og forkjørsrett gir mindre variasjon, og ekspressen holder rundt 84 % i rute i trafikksimuleringen.' },
    { key: 'realization', t: 'Effekt av kurvetiltak', min: 50, max: 100, step: 5, unit: ' %', s: 'Andel av de anslåtte minuttene som faktisk oppnås.' },
    { key: 'uplift', t: 'Kostnadspåslag', min: 0, max: 80, step: 5, unit: ' %', s: 'Påslag på tidligfaseanslag. Tiltakene er ikke utredet.' },
    { key: 'fare', t: 'Snittinntekt per reise', min: 500, max: 1200, step: 50, unit: ' kr', s: 'Ordinær enkeltbillett er rundt 980 kr. 800 kr forutsetter mange forretningsreisende.' },
    { key: 'comfort', t: 'Verdien av bedre komfort', min: 0, max: 30, step: 5, unit: ' %', s: 'Hvor mye lavere reisetiden verdsettes i kontorvogn, for alle reisende. Jernbanedirektoratet bruker 10 %.' },
    { key: 'workGain', t: 'Verdien av arbeidstid om bord', min: 0, max: 30, step: 5, unit: ' %', s: 'Ekstra for tjenestereisende. TØIs tidsverdi tar allerede hensyn til arbeid om bord, så 0 er riktig utgangspunkt.' },
    { key: 'freight', t: 'Godsnytte per kryssingsspor', min: 0, max: 30, step: 1, unit: ' mill./år', s: 'Ikke tallfestet i offentlige utredninger. Eget anslag.' }
  ];

  function buildControls() {
    $('chips').innerHTML = Object.keys(M.PRESETS).map(function (k) {
      return '<button class="chip" type="button" data-p="' + k + '">' + M.PRESETS[k].label + '</button>';
    }).join('');
    $('chips').addEventListener('click', function (e) {
      var p = e.target.getAttribute('data-p');
      if (!p) return;
      state = M.preset(p); activePreset = p; syncControls(); update();
    });

    $('toggles').innerHTML = TOGGLES.map(function (g) {
      return '<div class="group"><h3>' + g.group + '</h3>' + g.items.map(function (it) {
        var id, t, s, tag = it.tag ? '<span class="tag">' + it.tag + '</span>' : '';
        if (it.curve) {
          var c = M.CURVES.filter(function (x) { return x.id === it.curve; })[0];
          id = 'c-' + c.id; t = 'Kurveutretting ' + c.name; s = c.what;
        } else { id = 'k-' + it.key; t = it.t; s = it.s; }
        return '<label class="sw' + (it.sub ? ' sub' : '') + '" title="' + s.replace(/"/g, '&quot;') + '"><input type="checkbox" id="' + id + '"><span></span>' +
          '<span class="t">' + t + tag + (it.info ? ' <button type="button" class="info" data-info="' + id + '" aria-label="Mer om ' + t + '">i</button>' : '') + '<small>' + s + '</small></span><span class="e" id="e-' + id + '"></span></label>' +
          (it.info ? '<p class="infotext" id="i-' + id + '" hidden>' + it.info + '</p>' : '');
      }).join('') + '</div>';
    }).join('');
    $('toggles').addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.info');
      if (!b) return;
      e.preventDefault(); var p = $('i-' + b.getAttribute('data-info')); p.hidden = !p.hidden;
    });
    $('toggles').addEventListener('change', function (e) {
      var id = e.target.id;
      if (id.indexOf('c-') === 0) state.curves[id.slice(2)] = e.target.checked;
      else state[id.slice(2)] = e.target.checked;
      activePreset = null; update();
    });

    $('sliders').innerHTML = SLIDERS.map(function (s) {
      return '<label class="sl"><span>' + s.t + '</span><output id="o-' + s.key + '"></output>' +
        '<input type="range" id="s-' + s.key + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '"><small>' + s.s + '</small></label>';
    }).join('') + '<label class="sl"><span>Driftskostnad</span><output></output><select id="s-opex">' +
      '<option value="low">Lav</option><option value="mid">Middels</option><option value="high">Høy</option>' +
      '</select><small>Overslag post for post. Tallet er årskostnaden med valgte avganger og togsett.</small></label>';
    $('sliders').addEventListener('input', function (e) {
      var key = e.target.id.slice(2);
      state[key] = key === 'opex' ? e.target.value : parseFloat(e.target.value);
      activePreset = null; update();
    });
  }

  function syncControls() {
    TOGGLES.forEach(function (g) { g.items.forEach(function (it) {
      if (it.curve) $('c-' + it.curve).checked = !!state.curves[it.curve]; else $('k-' + it.key).checked = !!state[it.key];
    }); });
    SLIDERS.forEach(function (s) { $('s-' + s.key).value = state[s.key]; });
    $('s-opex').value = state.opex;
  }

  // Effekt av hvert tiltak, målt ved å snu bryteren i gjeldende scenario
  function effect(mutate) {
    var alt = M.clone(state); mutate(alt);
    var d = M.travelTime(alt).total - result.time.total;
    return Math.abs(d) < 0.05 ? '' : signed(d, 1) + ' min';
  }

  function render() {
    var r = result, t = r.time, e = r.economics, inv = r.investment;
    Array.prototype.forEach.call(document.querySelectorAll('#chips .chip'), function (c) {
      c.setAttribute('aria-pressed', c.getAttribute('data-p') === activePreset ? 'true' : 'false');
    });
    var T = state.ttOverride || t.total;
    var kpi = function (k, v, c) { return '<div class="kpi"><div class="k">' + k + '</div><div class="v ' + (c || '') + '">' + v + '</div></div>'; };
    $('kpis').innerHTML =
      kpi('Reisetid' + (state.ttOverride ? ' (satt for hånd)' : ''), M.fmtTime(T) + '<small>I dag: 6 t 40 min</small>') +
      kpi('Investering', nf(inv.total, 1) + ' mrd.') +
      kpi('Netto nåverdi', signed(e.npv, 1) + ' mrd.<small>' + (isFinite(e.bcr) && e.budgetPV ? signed(e.bcr, 2) + ' per budsjettkrone' : '–') + '</small>', e.npv >= 0 ? 'pos' : 'neg') +
      kpi('Nye togreiser over 200 km', k1(e.fresh)) +
      kpi('Færre flyreiser', k1(e.fromAir)) +
      '<div class="kpi" title="Tiltakskostnad: planens netto kostnad for samfunnet når CO₂-gevinsten holdes utenfor, delt på tonn CO₂ spart. Sammenlign med karbonprisen for luftfart, rundt 2 400 kr per tonn i 2030."><div class="k">Tiltakskostnad CO₂</div><div class="v">' +
        (!(e.co2Tonnes > 0) ? '–<small>ingen CO₂ spart</small>' : signed(Math.round(e.co2Cost / 100) * 100, 0) + ' kr/t' + (e.co2Cost < 0 ? '<small>lønnsom uten CO₂</small>' : '')) + '</div></div>';

    // Fossefall: dagens reisetid og hvert grep
    var lo = 290, hi = M.REF.today + 4, w = function (m) { return Math.max(0, (m - lo) / (hi - lo) * 100); }, wd = function (d) { return d / (hi - lo) * 100; };
    $('wf').innerHTML = r.steps.map(function (st, i) {
      var bar;
      if (i === 0) bar = '<i class="tot" style="left:0;width:' + w(st.total) + '%"></i>';
      else { var a = Math.min(st.total, st.total - st.delta); bar = '<i class="' + (st.delta > 0 ? 'add' : '') + '" style="left:' + w(a) + '%;width:' + Math.max(1.5, wd(Math.abs(st.delta))) + '%"></i>'; }
      return '<div class="row"><span title="' + st.label + '">' + st.label + '</span><div class="lane">' + bar + '</div><span class="num">' + (i === 0 ? hm(st.total) : signed(st.delta, 0) + ' min') + '</span></div>';
    }).join('') + '<div class="row"><span><b>Dovreekspressen</b></span><div class="lane"><i class="end" style="left:0;width:' + w(t.total) + '%"></i></div><span class="num"><b>' + hm(t.total) + '</b></span></div>';

    TOGGLES.forEach(function (g) { g.items.forEach(function (it) {
      var id = it.curve ? 'c-' + it.curve : 'k-' + it.key;
      $('e-' + id).textContent = effect(function (a) { if (it.curve) a.curves[it.curve] = !a.curves[it.curve]; else a[it.key] = !a[it.key]; }).replace(/^([+−])/, function (x) {
        var on = it.curve ? state.curves[it.curve] : state[it.key];
        return on ? (x === '+' ? '−' : '+') : x;
      });
    }); });
    ['stopHamar', 'stopLillehammer', 'stopDombas', 'stopStoren'].forEach(function (k) { $('k-' + k).disabled = !state.fewStops; });
    $('k-l2v250').disabled = !state.level2;
    SLIDERS.forEach(function (sl) { $('o-' + sl.key).textContent = nf(state[sl.key], sl.d || (sl.step < 1 ? 1 : 0)) + sl.unit; });
    var oo = $('s-opex').previousElementSibling; if (oo) oo.textContent = nf(result.economics.opex) + ' mill. kr/år';
  }

  // ---------------------------------------------------------------- kart
  function at(R, km) { // interpolert posisjon [lon, lat] og skiltet hastighet ved km
    var P = R.points, lo = 0, hi = P.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (P[mid][2] <= km) lo = mid; else hi = mid; }
    var a = P[lo], b = P[hi], f = b[2] > a[2] ? (km - a[2]) / (b[2] - a[2]) : 0;
    f = Math.max(0, Math.min(1, f));
    return { lon: a[0] + (b[0] - a[0]) * f, lat: a[1] + (b[1] - a[1]) * f, v: a[3] };
  }

  // Tid–vei-tabell for et scenario: fordeler etappens tid etter skiltet hastighet, pluss opphold
  function timeline(res, stops, R) {
    var st = {}; R.stations.forEach(function (s) { st[s.name] = s.km; });
    var tl = [[0, 0]], T = 0;
    res.time.segments.forEach(function (g, gi) {
      var a = st[g.from], b = st[g.to], P = R.points, parts = [], sum = 0;
      for (var i = 0; i < P.length - 1; i++) {
        var lo = Math.max(P[i][2], a), hi = Math.min(P[i + 1][2], b);
        if (hi > lo) { var w = (hi - lo) / P[i][3]; parts.push([hi, w]); sum += w; }
      }
      var dwell = gi < res.time.segments.length - 1 && stops && g.stopMin > 0 ? 2 : 0;
      var runMin = g.min - dwell;
      parts.forEach(function (p) { T += p[1] / sum * runMin; tl.push([T, p[0]]); });
      if (dwell) { T += dwell; tl.push([T, b]); }
    });
    return tl;
  }
  function kmAt(tl, t) {
    if (t >= tl[tl.length - 1][0]) return tl[tl.length - 1][1];
    var lo = 0, hi = tl.length - 1;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (tl[mid][0] <= t) lo = mid; else hi = mid; }
    var a = tl[lo], b = tl[hi];
    return a[1] + (b[1] - a[1]) * (b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0);
  }
  function nearStation(R, km) {
    var best = R.stations[0], next = null;
    R.stations.forEach(function (s) { if (s.km <= km + 0.3) best = s; else if (!next) next = s; });
    if (Math.abs(best.km - km) < 0.4 || !next) return best.name;
    return best.name + ' → ' + next.name;
  }

  var tlExp, tlOld;
  function frame() {
    var total = Math.max(result.time.total, todayResult.time.total);
    var t = anim.t, kE = kmAt(tlExp, t), kO = kmAt(tlOld, t), pE = at(route, kE), pO = at(routeOld, kO);
    markers.exp.setLngLat([pE.lon, pE.lat]); markers.old.setLngLat([pO.lon, pO.lat]);
    var cm = Math.round(482 + t); $('clock').textContent = ('0' + (Math.floor(cm / 60) % 24)).slice(-2) + ':' + ('0' + (cm % 60)).slice(-2);
    var dk = kmAt(tlExp, t + 0.5) - kmAt(tlExp, Math.max(0, t - 0.5));
    $('pos-exp').textContent = t >= result.time.total ? 'Framme i Trondheim ' + hm(482 + result.time.total) : nearStation(route, kE);
    $('spd-exp').textContent = t >= result.time.total || t === 0 ? '' : '· ' + nf(dk * 60) + ' km/t';
    $('pos-old').textContent = t >= todayResult.time.total ? 'framme ' + hm(482 + todayResult.time.total) : nearStation(routeOld, kO);
    $('scrub').value = Math.round(t / total * 1000);
    if ($('follow').checked && t > 0 && t < result.time.total) {
      var ahead = at(route, Math.min(route.totalKm, kE + 6));
      var brg = Math.atan2((ahead.lon - pE.lon) * Math.cos(pE.lat * Math.PI / 180), ahead.lat - pE.lat) * 180 / Math.PI;
      var d = ((brg - anim.brg + 540) % 360) - 180; anim.brg += d * 0.06;
      map.jumpTo({ center: [pE.lon, pE.lat], zoom: 10.2, pitch: 68, bearing: anim.brg });
      anim.followed = true;
    } else if (anim.followed && (t === 0 || t >= result.time.total || !$('follow').checked)) {
      anim.followed = false; map.easeTo(OVERVIEW);
    }
  }
  function tick(now) {
    if (!anim.playing) return;
    var total = Math.max(result.time.total, todayResult.time.total);
    anim.t += (now - anim.last) / 1000 * ($('follow').checked ? 3 : 12); anim.last = now; // minutter per sekund
    if (anim.t >= total) { anim.t = total; anim.playing = false; $('play').textContent = '↺'; }
    frame();
    if (anim.playing) requestAnimationFrame(tick);
  }

  // Rekkefølgen kryssingssporene bygges i: først spredt på enkeltsporet, så fortetting
  var LOOP_ORDER = ['x-dombas', 'x-fokstua', 'x-berkak', 'x-oyer', 'x-soknedal', 'x-ulsberg'];   // planens tre først, som i rapporten og trafikksimulatoren
  function drawMeasures() {
    markers.measures.forEach(function (m) { m.remove(); }); markers.measures = [];
    route.measures.forEach(function (m) {
      var on = m.kind === 'loop' ? LOOP_ORDER.indexOf(m.id) > -1 && LOOP_ORDER.indexOf(m.id) < M.nLoops(state) : state.curves[m.id];
      if (!on) return;
      var el = document.createElement('div'); el.className = m.kind === 'loop' ? 'mk-loop' : 'mk-curve';
      var c = M.CURVES.filter(function (x) { return x.id === m.id; })[0];
      var html = m.kind === 'loop'
        ? '<b>Kryssingsspor ' + m.name + '</b>Forlenges for godstog på 650 m, km ' + nf(m.km) + '. Godstog kan vente her mens ekspressen passerer.'
        : '<b>' + m.name + '</b>Sparer rundt ' + nf(c.save * state.realization / 100, 1) + ' min. Kostnad ' + nf(c.cost * (1 + state.uplift / 100), 1) + ' mrd. kr.';
      markers.measures.push(new maplibregl.Marker({ element: el }).setLngLat([m.lon, m.lat]).setPopup(new maplibregl.Popup({ offset: 12 }).setHTML(html)).addTo(map));
    });
  }

  // Én linjebit per sammenhengende hastighetsklasse
  function lineData(R) {
    var feats = [], P = R.points, cur = [P[0].slice(0, 2)], c = cls(P[0][3]);
    for (var i = 1; i < P.length; i++) {
      cur.push(P[i].slice(0, 2));
      var n = cls(P[i][3]);
      if (n !== c || i === P.length - 1) { feats.push({ type: 'Feature', properties: { c: c }, geometry: { type: 'LineString', coordinates: cur } }); cur = [P[i].slice(0, 2)]; c = n; }
    }
    return { type: 'FeatureCollection', features: feats };
  }
  function stationData(R) {
    return { type: 'FeatureCollection', features: R.stations.map(function (s) {
      return { type: 'Feature', properties: { name: s.name, kind: s.kind, km: s.km }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } };
    }) };
  }
  // Ekspressen følger det nye dobbeltsporet til Hamar når det er ferdig. Dagens tog vises på dagens trasé.
  function pickRoute() { return state.icHamar ? routeNew : routeOld; }

  function initMap() {
    $('legend-speed').innerHTML = CLASSES.map(function (c, i) { return '<li><i style="background:' + RAMP[i] + '"></i>' + c.label + '</li>'; }).join('');
    map = new maplibregl.Map({
      container: 'map', style: 'https://tiles.openfreemap.org/styles/' + (dark ? 'dark' : 'positron'),
      center: [10.2, 61.45], zoom: 7.2, pitch: 50, bearing: -12, maxPitch: 75, attributionControl: { compact: true }
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.on('load', function () {
      // 3D-terreng med høydefarger og myk skygge. Åpne høydedata: Terrain Tiles på AWS (bl.a. Kartverket og SRTM).
      var EXAG = 2.2;
      var dem = { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 12,
        attribution: 'Høydedata: Terrain Tiles (Mapzen/AWS)' };
      map.addSource('dem', dem); map.addSource('dem-shade', dem); map.addSource('dem-tint', dem);
      var before = map.getLayer('water') ? 'water' : undefined;
      ['park', 'landuse_residential', 'landcover_wood'].forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); });
      var shade = { 'hillshade-exaggeration': 0.3, 'hillshade-shadow-color': '#9a9a96', 'hillshade-highlight-color': '#ffffff', 'hillshade-accent-color': '#c4c4bf' };
      try {
        map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem-shade', paint: Object.assign({ 'hillshade-method': 'igor' }, shade) }, before);
      } catch (err) {
        map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem-shade', paint: shade }, before);
      }
      if (map.getLayer('water')) map.setPaintProperty('water', 'fill-color', '#D5DDE8');
      if (map.getLayer('background')) map.setPaintProperty('background', 'background-color', '#f4f4f2');
      map.setTerrain({ source: 'dem', exaggeration: EXAG });
      if (map.setSky) map.setSky({ 'sky-color': dark ? '#0d1b26' : '#8fc1e8', 'horizon-color': dark ? '#31485a' : '#e9f2f8', 'fog-color': dark ? '#1a2a35' : '#eef4f7',
        'fog-ground-blend': 0.75, 'horizon-fog-blend': 0.7, 'sky-horizon-blend': 0.8, 'atmosphere-blend': 0.6 });
      map.addControl(new maplibregl.TerrainControl({ source: 'dem', exaggeration: EXAG }), 'top-right');
      map.addSource('route', { type: 'geojson', data: lineData(route) });
      map.addLayer({ id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': dark ? '#071018' : '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 7, 10, 11] } });
      map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['match', ['get', 'c'], 0, RAMP[0], 1, RAMP[1], 2, RAMP[2], 3, RAMP[3], RAMP[4]], 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 3.5, 10, 6] } });
      map.addSource('stations', { type: 'geojson', data: stationData(route) });
      var ink = dark ? '#e9eff3' : '#0f1f2b', halo = dark ? '#0b1216' : '#ffffff';
      map.addLayer({ id: 'st-dot', type: 'circle', source: 'stations', paint: {
        'circle-radius': ['match', ['get', 'kind'], 'pass', 3.5, 6], 'circle-color': ['match', ['get', 'kind'], 'pass', halo, ink],
        'circle-stroke-color': ['match', ['get', 'kind'], 'pass', ink, halo], 'circle-stroke-width': 2 } });
      map.addLayer({ id: 'st-label', type: 'symbol', source: 'stations', layout: {
        'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': ['match', ['get', 'kind'], 'pass', 11, 14],
        'text-offset': [0.9, 0], 'text-anchor': 'left', 'text-optional': true, 'symbol-sort-key': ['match', ['get', 'kind'], 'pass', 2, 1] },
        paint: { 'text-color': ink, 'text-halo-color': halo, 'text-halo-width': 1.8 } });

      var mk = function (c) { var el = document.createElement('div'); el.className = 'train ' + c; return new maplibregl.Marker({ element: el }).setLngLat([route.points[0][0], route.points[0][1]]).addTo(map); };
      markers.old = mk('old'); markers.exp = mk('exp');
      initFlows();
      refreshMap();
    });
  }

  function refreshMap() {
    if (!map || !markers.exp) return;
    var R = pickRoute();
    if (R !== route) {
      route = R;
      map.getSource('route').setData(lineData(route)); map.getSource('stations').setData(stationData(route));
    }
    tlExp = timeline(result, true, route); tlOld = timeline(todayResult, false, routeOld);
    drawMeasures(); frame();
  }


  // ================================================================ etterspørselsmodell
  var NTM = window.NTM;
  var MODEINFO = [
    { id: 'train', t: 'Tog', c: 'var(--m-train)', hex: '#2E578B' },
    { id: 'car', t: 'Bil', c: 'var(--m-car)', hex: '#E2A714' },
    { id: 'bus', t: 'Buss', c: 'var(--m-bus)', hex: '#3D99A0' },
    { id: 'air', t: 'Fly', c: 'var(--m-air)', hex: '#D3562A' }
  ];
  var ZST = { OSL: 'Oslo S', HAM: 'Hamar', LHM: 'Lillehammer', GUD: 'Otta', DOM: 'Dombås', OPP: 'Oppdal', STO: 'Støren', TRD: 'Trondheim S' };
  var AIRPORTS = { OSL: [11.10, 60.19], TRD: [10.92, 63.46] };
  var view = 'route', modesOn = { train: true, car: true, bus: true, air: true };
  var k1 = function (v) { var r = Math.round(v / 1000); return r ? nf(r) + ' 000' : '0'; };
  var pct = function (v, d) { return nf(v * 100, d || 0) + ' %'; };

  // Glidere i modellfanen. ctx: forutsetning om resten av tilbudet (gjelder referanse og plan).
  var MSL = {
    exp: [
      { key: 'ttOverride', t: 'Ekspressens reisetid', min: 150, max: 480, step: 5, fmt: function (v) { return v ? hm(v) : 'beregnet'; }, s: '', zero: true },
    ],
    ctx: [
      { key: 'ordTime', t: 'Ordinære tog: reisetid', min: 300, max: 480, step: 5, def: function () { return result.economics.refTime; }, fmt: hm, div: 60 },
      { key: 'ordFare', t: 'Ordinære tog: snittpris', min: 300, max: 1200, step: 50, def: function () { return 600; }, fmt: function (v) { return nf(v) + ' kr'; } },
      { key: 'airFare', t: 'Fly: snittpris', min: 600, max: 3000, step: 50, def: function () { return 1300; }, fmt: function (v) { return nf(v) + ' kr'; } },
      { key: 'airDeps', t: 'Fly: avganger per retning', min: 4, max: 40, step: 1, def: function () { return 25; }, fmt: nf },
      { key: 'airTime', t: 'Fly: tid i lufta', min: 40, max: 90, step: 5, def: function () { return 55; }, fmt: function (v) { return v + ' min'; }, div: 60 },
      { key: 'carCost', t: 'Bil: kjørekostnad', min: 1.5, max: 7, step: 0.25, def: function () { return 3.15; }, fmt: function (v) { return nf(v, 2) + ' kr/km'; }, div: 1.5 }
    ],
    model: [
      { key: 'ntmScale', t: 'Følsomhet: skalering av NTM6-koeffisientene', min: 0.25, max: 1.5, step: 0.05, fmt: function (v) { return nf(v, 2); }, s: '' }
    ]
  };
  function ctxVal(sl) { var c = state.ctx || {}; return c[sl.key] !== undefined ? c[sl.key] * (sl.div || 1) : sl.def(); }
  function buildModelControls() {
    var html = function (list, grp) {
      return list.map(function (sl) {
        return '<label class="sl"><span>' + sl.t + '</span><output id="mo-' + sl.key + '"></output><input type="range" data-g="' + grp + '" data-k="' + sl.key +
          '" min="' + sl.min + '" max="' + sl.max + '" step="' + sl.step + '">' + (sl.s ? '<small>' + sl.s + '</small>' : '') + '</label>';
      }).join('');
    };
    $('msl-exp').innerHTML = html(MSL.exp, 'exp');
    $('msl-ctx').innerHTML = html(MSL.ctx, 'ctx') + '<label class="sw"><input type="checkbox" id="m-bus" checked><span></span><span class="t">Ekspressbuss Oslo–Trondheim<small>Tre avganger, 450 kr. Av: ingen buss</small></span><span class="e"></span></label>' +
      '<label class="sw"><input type="checkbox" id="m-air"><span></span><span class="t">Flyselskapene kutter avganger når toget tar reisende</span><span class="e"></span></label>' +
      '<div class="btns" style="margin-top:8px"><button type="button" class="chip" id="m-reset">Tilbakestill til dagens tilbud</button></div>';
    $('msl-model').innerHTML = html(MSL.model, 'model');
    document.querySelector('[data-pane=modell]').addEventListener('input', function (e) {
      var g = e.target.getAttribute('data-g'), key = e.target.getAttribute('data-k'), v = parseFloat(e.target.value);
      if (!g) return;
      if (g === 'ctx') {
        var sl = MSL.ctx.filter(function (x) { return x.key === key; })[0];
        state.ctx = Object.assign({}, state.ctx || {}); state.ctx[key] = v / (sl.div || 1);
      } else if (key === 'ttOverride') state.ttOverride = v <= 150 ? 0 : v;
      else state[key] = v;
      activePreset = null; syncControls(); update();
    });
    $('m-bus').addEventListener('change', function () { state.ctx = Object.assign({}, state.ctx || {}, { busOn: this.checked }); update(); });
    $('m-air').addEventListener('change', function () { state.ctx = Object.assign({}, state.ctx || {}, { airResp: this.checked ? 0.8 : 0 }); update(); });
    $('m-reset').addEventListener('click', function () { state.ctx = {}; state.ttOverride = 0; syncControls(); update(); });
  }
  function syncModelControls() {
    ['exp', 'ctx', 'model'].forEach(function (g) { MSL[g].forEach(function (sl) {
      var inp = document.querySelector('[data-k=' + sl.key + '][data-g=' + g + ']');
      var v = g === 'ctx' ? ctxVal(sl) : (state[sl.key] || (sl.zero ? sl.min : 0));
      if (document.activeElement !== inp) inp.value = v;
      $('mo-' + sl.key).textContent = sl.fmt(g === 'ctx' ? v : state[sl.key]);
    }); });
    $('m-bus').checked = !(state.ctx && state.ctx.busOn === false);
    $('m-air').checked = !!(state.ctx && state.ctx.airResp);
  }

  function renderModel() {
    var e = result.economics, k = state.ntmScale || 1;
    var mini = function (kk, v) { return '<div><div class="k">' + kk + '</div><div class="v">' + v + '</div></div>'; };
    $('mstats').innerHTML = mini('Tidselastisitet, tog', nf(NTM.elasticity(e.sup, k), 2)) + mini('I dag', nf(NTM.elasticity(e.refSup, k), 2)) +
      mini('Fra bil', k1(e.fromCar)) + mini('Trafikantnytte', signed(e.benefits.users) + ' mill./år');
    syncModelControls();
    renderShares(); renderCurve();
  }

  // ---- markedsandeler Oslo–Trondheim: i dag og med tilbudet
  function renderShares() {
    var nt = result.economics.ntm, box = $('shares').parentNode.getBoundingClientRect();
    var W = Math.max(280, box.width || 400), H = Math.max(130, box.height || 170), L = 86, R = 4, bh = Math.min(34, (H - 50) / 2 - 16);
    $('shares').setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var rows = [{ l: 'Referanse', o: nt.endRef }, { l: 'Med tilbudet', o: nt.end }];
    var g = '';
    rows.forEach(function (r, i) {
      var tot = r.o.car + r.o.train + r.o.bus + r.o.air, x = L, y = 4 + i * (bh + 24);
      g += '<text x="0" y="' + (y + bh / 2 + 4) + '" style="fill:var(--ink);font-weight:600">' + r.l + '</text>';
      MODEINFO.forEach(function (m) {
        var wv = r.o[m.id] / tot * (W - L - R);
        if (wv <= 0) return;
        g += '<rect x="' + x.toFixed(1) + '" y="' + y + '" width="' + Math.max(0, wv - 2).toFixed(1) + '" height="' + bh + '" rx="3" fill="' + m.hex + '"><title>' + m.t + ': ' + pct(r.o[m.id] / tot, 1) + ', ' + k1(r.o[m.id]) + ' reiser</title></rect>';
        if (wv > 34) g += '<text x="' + (x + 6) + '" y="' + (y + bh / 2 + 4) + '" style="fill:#fff;font-weight:600">' + pct(r.o[m.id] / tot) + '</text>';
        x += wv;
      });
      g += '<text x="' + L + '" y="' + (y + bh + 13) + '">' + k1(tot) + ' reiser per år</text>';
    });
    g += MODEINFO.map(function (m, i) { return '<circle cx="' + (L + 6 + i * 64) + '" cy="' + (H - 8) + '" r="5" fill="' + m.hex + '"/><text x="' + (L + 15 + i * 64) + '" y="' + (H - 4) + '">' + m.t + '</text>'; }).join('');
    $('shares').innerHTML = g;
  }

  // ---- S-kurve
  var REFPTS = [
    { n: 'Paris–Lyon', t: 2.0, s: 0.90 }, { n: 'Madrid–Sevilla', t: 2.5, s: 0.85 }, { n: 'Paris–London', t: 3.0, s: 0.61 },
    { n: 'Stockholm–Göteborg 1996', t: 3.2, s: 0.57 }, { n: 'Stockholm–Göteborg 1990', t: 4.0, s: 0.42 }, { n: 'London–Edinburgh', t: 4.5, s: 0.28 },
    { n: 'Paris–Marseille', t: 4.7, s: 0.50 }, { n: 'Stockholm–Malmö', t: 4.7, s: 0.37 }, { n: 'Oslo–Stockholm', t: 6.9, s: 0.10 }, { n: 'Paris–Nice', t: 7.0, s: 0.10 }
  ];
  var CV = { W: 400, H: 170, L: 34, R: 8, T: 20, B: 22, t0: 1.5, t1: 10 }, K_LO = 1.0, K_HI = 1.5;
  var cx = function (t) { return CV.L + (t - CV.t0) / (CV.t1 - CV.t0) * (CV.W - CV.L - CV.R); };
  var cy = function (v) { return CV.T + (1 - v) * (CV.H - CV.T - CV.B); };
  var curve = {};
  // Togets andel av tog og fly Oslo–Trondheim når bare togets reisetid endres.
  // plan = false: dagens tilbud (ordinære tog). plan = true: tilbudet med ekspressen, der ekspressens tid endres.
  // world = true: tilbudet rundt slik det er satt opp (flypris, bil osv.). false: dagens situasjon.
  function sweep(k, world) {
    var e = result.economics, pts = [], base = world ? e.refSup : NTM.todaySupply();
    for (var T = CV.t0; T <= CV.t1 + 0.001; T += 0.25) {
      var sup = JSON.parse(JSON.stringify(base));
      sup.ordTime = T;
      var r = NTM.run(sup, base, k);
      pts.push({ t: T, s: r.end.train / (r.end.train + r.end.air), train: r.end.train, air: r.end.air });
    }
    for (var i = 1; i < pts.length; i++) pts[i].el = Math.log(pts[i].train / pts[i - 1].train) / Math.log(pts[i].t / pts[i - 1].t);
    pts[0].el = pts[1].el;
    return pts;
  }
  function path(pts) { return pts.map(function (p, i) { return (i ? 'L' : 'M') + cx(p.t).toFixed(1) + ',' + cy(p.s).toFixed(1); }).join(''); }
  function renderCurve() {
    var box = $('scurve').parentNode.getBoundingClientRect();
    CV.W = Math.max(280, box.width || 400); CV.H = Math.max(130, box.height || 170);
    $('scurve').setAttribute('viewBox', '0 0 ' + CV.W + ' ' + CV.H);
    var k = state.ntmScale || 1, e = result.economics;
    var t0 = NTM.todaySupply(), w = JSON.parse(JSON.stringify(e.refSup)); w.ordTime = t0.ordTime;
    var changed = JSON.stringify(w) !== JSON.stringify(t0);
    curve = { mid: sweep(k, false), lo: sweep(K_LO, false), hi: sweep(K_HI, false), world: changed ? sweep(k, true) : null };
    var onCurve = function (T) { var P = curve.mid; for (var i = 1; i < P.length; i++) if (P[i].t >= T) { var a = P[i - 1], b = P[i]; return a.s + (b.s - a.s) * (T - a.t) / (b.t - a.t); } return P[P.length - 1].s; };
    var nowT = e.sup.express ? e.sup.expTime : e.sup.ordTime, nowS = onCurve(nowT), fullS = e.ntm.end.train / (e.ntm.end.train + e.ntm.end.air), tdS = onCurve(400 / 60);
    var g = '';
    [0, 0.5, 1].forEach(function (v) { g += '<line class="gridl" x1="' + CV.L + '" x2="' + (CV.W - CV.R) + '" y1="' + cy(v) + '" y2="' + cy(v) + '"/><text x="' + (CV.L - 5) + '" y="' + (cy(v) + 4) + '" text-anchor="end">' + (v * 100) + ' %</text>'; });
    for (var t = 2; t <= 10; t += 2) g += '<text x="' + cx(t) + '" y="' + (CV.H - 6) + '" text-anchor="middle">' + t + ' t</text>';
    // usikkerhetsbånd: følsomhet 1,0–1,5
    g += '<path d="' + path(curve.hi) + curve.lo.slice().reverse().map(function (p) { return 'L' + cx(p.t).toFixed(1) + ',' + cy(p.s).toFixed(1); }).join('') + 'Z" fill="var(--blue-20)" stroke="none"/>';
    REFPTS.forEach(function (p) { g += '<circle cx="' + cx(p.t) + '" cy="' + cy(p.s) + '" r="3.5" fill="#fff" stroke="var(--muted)" stroke-width="1.3"><title>' + p.n + ': ' + nf(p.t, 1) + ' t, ' + pct(p.s) + '</title></circle>'; });
    g += '<path d="' + path(curve.mid) + '" fill="none" stroke="var(--blue)" stroke-width="3" stroke-linecap="round"/>';
    if (curve.world) g += '<path d="' + path(curve.world) + '" fill="none" stroke="var(--blue)" stroke-width="1.5" stroke-dasharray="4 3"/>';
    g += '<rect x="' + (cx(400 / 60) - 4) + '" y="' + (cy(tdS) - 4) + '" width="8" height="8" fill="var(--ink)" transform="rotate(45 ' + cx(400 / 60) + ' ' + cy(tdS) + ')"><title>Oslo–Trondheim i dag: 6 t 40 min</title></rect>';
    if (!e.none) {
      g += '<circle cx="' + cx(nowT) + '" cy="' + cy(nowS) + '" r="6" fill="var(--purple)" stroke="#fff" stroke-width="2"><title>Reisetid alene: ' + pct(nowS) + '. Med valgte avganger, pris og komfort gir hele modellen ' + pct(fullS) + '.</title></circle>';
      g += '<text x="' + (cx(nowT) + 8) + '" y="' + (cy(nowS) - 8) + '" style="fill:var(--ink);font-weight:600">' + pct(nowS) + '</text>';
    }
    // forklaring
    var lx = CV.L + 4, ly = 9, items = [
      '<line x1="0" x2="16" y1="0" y2="0" stroke="var(--blue)" stroke-width="3"/>', 'Reisetid alene',
      '<rect x="0" y="-5" width="16" height="10" fill="var(--blue-20)"/>', 'Følsomhet 1,0–1,5',
      '<circle cx="8" cy="0" r="5" fill="var(--purple)"/>', 'Planen',
      '<circle cx="8" cy="0" r="3.5" fill="#fff" stroke="var(--muted)" stroke-width="1.3"/>', 'Europa'];
    if (curve.world) items.splice(2, 0, '<line x1="0" x2="16" y1="0" y2="0" stroke="var(--blue)" stroke-width="1.5" stroke-dasharray="4 3"/>', 'Med endret fly/bil');
    for (var i = 0; i < items.length; i += 2) {
      g += '<g transform="translate(' + lx + ',' + ly + ')">' + items[i] + '<text x="20" y="4">' + items[i + 1] + '</text></g>';
      lx += 26 + items[i + 1].length * 5.6;
    }
    g += '<line id="cxl" class="axis" y1="' + CV.T + '" y2="' + (CV.H - CV.B) + '" style="display:none"/><rect id="chit" x="' + CV.L + '" y="' + CV.T + '" width="' + (CV.W - CV.L - CV.R) + '" height="' + (CV.H - CV.T - CV.B) + '" fill="transparent"/>';
    $('scurve').innerHTML = g;
  }
  function curveHover(ev) {
    var rect = $('scurve').getBoundingClientRect(), px = (ev.clientX - rect.left) / rect.width * CV.W;
    var T = CV.t0 + (px - CV.L) / (CV.W - CV.L - CV.R) * (CV.t1 - CV.t0);
    var line = $('cxl'), tip = $('ctip');
    if (T < CV.t0 || T > CV.t1) { line.style.display = 'none'; tip.style.display = 'none'; return; }
    var i = Math.max(0, Math.min(curve.mid.length - 1, Math.round((T - CV.t0) / 0.25))), m = curve.mid[i], xx = cx(m.t);
    line.setAttribute('x1', xx); line.setAttribute('x2', xx); line.style.display = '';
    tip.innerHTML = '<b>' + hm(m.t * 60) + '</b><br>I dag: ' + pct(m.s) + ' (' + pct(curve.lo[i].s) + '–' + pct(curve.hi[i].s) + ')' +
      (curve.world ? '<br>Med endret fly/bil: ' + pct(curve.world[i].s) : '') + '<br>Elastisitet ' + nf(m.el, 2);
    tip.style.display = 'block'; tip.style.left = Math.min(rect.width - 170, xx / CV.W * rect.width + 10) + 'px'; tip.style.top = '18px';
  }

  // ---- strømmer på kartet: reiser per strekning mellom sonene, per transportmiddel
  // ---- strømmer på kartet: skjematisk, rette linjer mellom sonene. Bredde = reiser per år på strekningen.
  function nodePos(id) {
    var st = route.stations.filter(function (x) { return x.name === ZST[id]; })[0];
    return st ? [st.lon, st.lat] : [NTM.ZONES[NTM.ZI[id]].lon, NTM.ZONES[NTM.ZI[id]].lat];
  }
  function airArc() {
    var a = AIRPORTS.OSL, b = AIRPORTS.TRD, c = [12.6, 61.75], pts = [];
    for (var i = 0; i <= 48; i++) { var t = i / 48, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); }
    return pts;
  }
  var FLOW_SCALE = { abs: 32000, diff: 5000 };
  function flowData() {
    var nt = result.economics.ntm, Z = NTM.ZONES, feats = [], nodes = [];
    var diff = view === 'diff', scale = diff ? FLOW_SCALE.diff : FLOW_SCALE.abs;
    var width = function (v) { return Math.max(1.2, Math.min(34, Math.abs(v) / scale)); };
    for (var s = 0; s < Z.length - 1; s++) {
      var vol = { ref: { train: 0, car: 0, bus: 0 }, scen: { train: 0, car: 0, bus: 0 }, exp: 0 };
      nt.pairs.forEach(function (p) {
        if (p.pair.a > s || p.pair.b <= s) return;
        ['train', 'car', 'bus'].forEach(function (m) { vol.ref[m] += p.ref[m]; vol.scen[m] += p.scen[m]; });
        vol.exp += p.exp;
      });
      var geom = [nodePos(Z[s].id), nodePos(Z[s + 1].id)], w = {}, v = {};
      ['train', 'car', 'bus'].forEach(function (m) { v[m] = diff ? vol.scen[m] - vol.ref[m] : vol.scen[m]; w[m] = modesOn[m] ? width(v[m]) : 0; });
      // båndene ligger side om side med 2 px luft: bil til venstre, tog i midten, buss til høyre
      var off = { train: 0, car: -(w.train / 2 + w.car / 2 + 2), bus: w.train / 2 + w.bus / 2 + 2 };
      ['train', 'car', 'bus'].forEach(function (m) {
        feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: geom }, properties: {
          mode: m, w: w[m] || 1, off: off[m], neg: diff && v[m] < 0 ? 1 : 0, seg: Z[s].name + ' – ' + Z[s + 1].name,
          ref: vol.ref[m], scen: vol.scen[m], exp: m === 'train' ? vol.exp : 0 } });
      });
    }
    var end = nt.pairs.filter(function (p) { return p.pair.end; })[0], va = diff ? end.scen.air - end.ref.air : end.scen.air;
    feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: airArc() }, properties: {
      mode: 'air', w: width(va), off: 0, neg: diff && va < 0 ? 1 : 0, seg: 'Oslo lufthavn – Trondheim lufthavn', ref: end.ref.air, scen: end.scen.air, exp: 0 } });
    Z.forEach(function (z) { nodes.push({ type: 'Feature', geometry: { type: 'Point', coordinates: nodePos(z.id) }, properties: { name: z.name, r: 4 + Math.sqrt(z.pop) / 90 } }); });
    return { flows: { type: 'FeatureCollection', features: feats }, nodes: { type: 'FeatureCollection', features: nodes } };
  }
  var flowPopup = null, ROUTE_LAYERS = ['route-case', 'route', 'st-dot', 'st-label'];
  function initFlows() {
    var d = flowData();
    map.addSource('flows', { type: 'geojson', data: d.flows });
    map.addSource('nodes', { type: 'geojson', data: d.nodes });
    MODEINFO.forEach(function (m) {
      var id = 'fl-' + m.id;
      map.addLayer({ id: id, type: 'line', source: 'flows', filter: ['==', ['get', 'mode'], m.id],
        layout: { 'line-cap': 'butt', 'line-join': 'round', visibility: 'none' },
        paint: { 'line-color': m.hex, 'line-width': ['get', 'w'], 'line-offset': ['get', 'off'], 'line-opacity': ['case', ['==', ['get', 'neg'], 1], 0.35, 0.92] } });
      map.on('mousemove', id, function (ev) {
        var f = ev.features[0].properties, dd = f.scen - f.ref;
        map.getCanvas().style.cursor = 'pointer';
        if (!flowPopup) flowPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
        flowPopup.setLngLat(ev.lngLat).setHTML('<b>' + m.t + ' · ' + f.seg + '</b>' + k1(f.ref) + ' → ' + k1(f.scen) + ' reiser per år (' + signed(dd / 1000) + ' 000)' +
          (f.exp ? '<br>Med ekspressen: ' + k1(f.exp) : '')).addTo(map);
      });
      map.on('mouseleave', id, function () { map.getCanvas().style.cursor = ''; if (flowPopup) flowPopup.remove(); });
    });
    map.addLayer({ id: 'fl-nodes', type: 'circle', source: 'nodes', layout: { visibility: 'none' },
      paint: { 'circle-radius': ['get', 'r'], 'circle-color': '#ffffff', 'circle-stroke-color': '#222222', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'fl-labels', type: 'symbol', source: 'nodes', layout: { visibility: 'none', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'],
      'text-size': 12, 'text-anchor': 'left', 'text-offset': [1.4, 0], 'text-allow-overlap': true },
      paint: { 'text-color': '#222222', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
    applyView(true);
  }
  var lastView = 'route';
  function applyView(force) {
    var flowOn = view !== 'route';
    $('legend-route').hidden = flowOn; $('legend-flow').hidden = !flowOn; $('modechips').hidden = !flowOn;
    document.querySelector('.player').hidden = flowOn;
    $('flow-title').textContent = view === 'diff' ? 'Endring fra i dag, reiser per år' : 'Reiser per år på strekningen';
    $('flow-keys').innerHTML = MODEINFO.map(function (m) { return '<li><i style="background:' + m.c + '"></i>' + m.t + '</li>'; }).join('');
    $('flow-note').textContent = (view === 'diff' ? '1 px ≈ 5 000 reiser. Lys farge: færre enn i dag.' : '1 px ≈ 32 000 reiser.') + ' Reiser over 200 km.';
    if (!map || !map.getSource('flows')) return;
    var d = flowData();
    map.getSource('flows').setData(d.flows);
    MODEINFO.forEach(function (m) { map.setLayoutProperty('fl-' + m.id, 'visibility', flowOn && modesOn[m.id] ? 'visible' : 'none'); });
    ['fl-nodes', 'fl-labels'].forEach(function (id) { map.setLayoutProperty(id, 'visibility', flowOn ? 'visible' : 'none'); });
    ROUTE_LAYERS.forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', flowOn ? 'none' : 'visible'); });
    var mk = [markers.exp, markers.old].concat(markers.measures);
    mk.forEach(function (x) { if (x) x.getElement().style.display = flowOn ? 'none' : ''; });
    if (force === true || (flowOn ? 'flow' : 'route') !== lastView) {
      lastView = flowOn ? 'flow' : 'route';
      if (flowOn) { map.setTerrain(null); map.easeTo({ center: [10.6, 61.7], zoom: 6.3, pitch: 0, bearing: 0, duration: 900 }); }
      else { map.setTerrain({ source: 'dem', exaggeration: 2.2 }); map.easeTo(OVERVIEW); }
    }
  }
  function buildViewControls() {
    $('viewseg').addEventListener('click', function (e) {
      var v = e.target.getAttribute('data-v'); if (!v) return;
      view = v;
      Array.prototype.forEach.call(this.children, function (b) { b.setAttribute('aria-pressed', b === e.target); });
      applyView();
    });
    $('modechips').innerHTML = MODEINFO.map(function (m) { return '<button type="button" data-m="' + m.id + '" aria-pressed="true"><i style="background:' + m.c + '"></i>' + m.t + '</button>'; }).join('');
    $('modechips').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var m = b.getAttribute('data-m'); modesOn[m] = !modesOn[m]; b.setAttribute('aria-pressed', modesOn[m]); applyView();
    });
    document.querySelector('.tabs').addEventListener('click', function (e) {
      var t = e.target.getAttribute('data-tab'); if (!t) return;
      Array.prototype.forEach.call(this.children, function (b) { b.setAttribute('aria-selected', b === e.target); });
      document.querySelectorAll('[data-pane]').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== t; });
    });
    var wrap = $('scurve').parentNode, tip = document.createElement('div'); tip.className = 'ctip'; tip.id = 'ctip'; wrap.appendChild(tip);
    $('scurve').addEventListener('mousemove', curveHover);
    $('scurve').addEventListener('mouseleave', function () { $('ctip').style.display = 'none'; var l = $('cxl'); if (l) l.style.display = 'none'; });
  }

  function update() { result = M.run(state); render(); renderModel(); refreshMap(); applyView(); }
  window.addEventListener('resize', function () { renderShares(); renderCurve(); });


  // ---------------------------------------------------------------- start
  buildControls(); buildModelControls(); buildViewControls(); syncControls(); render(); renderModel();
  // Lenker rett til en visning: #strommer, #endring, #modell
  (function () {
    var h = location.hash.slice(1), v = { strommer: 'flow', endring: 'diff' }[h];
    if (v) { view = v; Array.prototype.forEach.call($('viewseg').children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-v') === v); }); }
    if (h === 'modell') document.querySelector('[data-tab=modell]').click();
    applyView();
  })();
  $('play').addEventListener('click', function () {
    var total = Math.max(result.time.total, todayResult.time.total);
    if (anim.playing) { anim.playing = false; this.textContent = '▶'; return; }
    if (anim.t >= total) anim.t = 0;
    if (anim.t === 0) anim.brg = 20;
    anim.playing = true; anim.last = performance.now(); this.textContent = '❚❚'; requestAnimationFrame(tick);
  });
  $('follow').addEventListener('change', function () { if (markers.exp) frame(); });
  $('scrub').addEventListener('input', function () {
    anim.t = this.value / 1000 * Math.max(result.time.total, todayResult.time.total); if (markers.exp) frame();
  });
  fetch('data/route.json').then(function (r) { return r.json(); }).then(function (d) { routeOld = d; routeNew = d.hamar || d; route = pickRoute(); initMap(); })
    .catch(function () { $('map').innerHTML = '<p style="padding:90px 20px">Kartet kunne ikke lastes. Start siden med en lokal webtjener: <code>python3 -m http.server -d site 8000</code></p>'; });
})();
