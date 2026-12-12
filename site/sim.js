/* Brukerflaten for trafikksimulatoren: kart med tog i ekte lengde, avspilling, grafisk ruteplan og nøkkeltall. */
(function () {
  'use strict';
  var COL = { exp: '#5E3867', f6: '#2E578B', night: '#22324f', re: '#3D99A0', reg: '#6E9A44', r60: '#C2A23A', freight: '#B5651D' };
  // R60 (Rørosbanen) har egen farge, selv om den er samme togslag som R70 (Trønderbanens lokaltog)
  var ck = function (t) { return t.cat === 'reg' && t.line === 'R60' ? 'r60' : t.cat; };
  var NAME = { exp: 'Ekspress', f6: 'Fjerntog F6', night: 'Nattog F6', re: 'Regiontog RE10', reg: 'Trøndelag R60/R70', freight: 'Godstog' };
  var LEG = { reg: 'Trønderbanen R70', r60: 'Rørosbanen R60' };   // navn i forklaringen
  var ORDER = ['exp', 'f6', 'night', 're', 'reg', 'freight'], LORDER = ['exp', 'f6', 'night', 're', 'reg', 'r60', 'freight'];
  var $ = function (id) { return document.getElementById(id); };
  var clk = function (m) { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0'); };
  var dur = function (m) { var h = Math.floor(m / 60), mm = Math.round(m % 60); if (mm === 60) { h++; mm = 0; } return h ? h + ' t ' + mm + ' min' : mm + ' min'; };
  var nf = function (v, d) { return (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('nb-NO', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); };

  // Forsinkelse per reisende: hovedmålet. Hver tur teller med antall reisende om bord (data/pax_weights.json, som i rapporten).
  var DIST = null, TODAY = null, PW = null, PAXC = ['exp', 'f6', 'night', 're', 'reg'];
  var INFO_PUNCT = 'Andel i rute er Bane NORs mål: et tog er i rute når det kommer fram mindre enn seks minutter (fjerntog) eller fire minutter (regiontog) etter ruten. Det er en terskel: sju minutter teller like mye som en time, og ett tog som går fra 6,1 til 5,9 minutter, flytter tallet like mye. Med få tog hopper tallet i store sprang. Ruteplanene er derfor valgt etter forsinkelse per reisende, der store forsinkelser teller ekstra.';
  var pw = function (sc, t) { if (!PW) return 1; var m = PW[sc === 'plan' ? 'plan' : 'ref']; if (m[t.id] !== undefined) return m[t.id]; return t.cat === 'reg' ? PW.cat[t.line] || PW.cat.R70 : PW.cat[t.cat] || 0; };
  function dayMetric(S, sc) {
    var w = 0, d = 0, j = 0, ok = 0, hist = [];
    S.trains.forEach(function (t) { if (t.arrDelay === undefined || PAXC.indexOf(t.cat) < 0) return; var x = pw(sc, t), dl = isFinite(t.arrDelay) ? Math.max(0, t.arrDelay) : 60;
      w += x; d += x * dl; j += x * (dl + dl * dl / 60); if (t.arrDelay < t.T.punct) ok += x; var b = Math.min(60, Math.floor(dl)); hist[b] = (hist[b] || 0) + x; });
    return { w: w, d: d, j: j, ok: ok, hist: hist };
  }
  var infoIcon = function () { return ' <span class="info" tabindex="0" title="' + INFO_PUNCT + '">ⓘ</span>'; };
  var D, TUNED, sim, other, map, mapReady = false, lineKm = [], ttCache = {};
  var TEND = 1560;   // slutten av simuleringsdøgnet: siste ankomst, minst kl. 02 neste dag
  var SCN = { today: 'I dag', ref: 'referansen', plan: 'planen' };
  var st = { scenario: 'plan', freightPairs: 7, freightLen: 600, planLoops: true, priority: true, random: false, seed: 1, events: [], blocks: [],
    t: 6 * 60 + 30, playing: false, speed: 300, sel: null, gsec: 'all', view: null, regs: null, freightWaits: true, dbT: false, trp: false, dbH: false, dbMa: false, ertms: false, buf: 0, supPax: 5, oslo: 'normal' };
  var OSLO = { normal: {}, good: { pOslo: 0.2, mOslo: 3, osloLink: 0.5 }, bad: { pOslo: 0.95, mOslo: 12, osloLink: 3 } };

  // Grunnoppsett for et scenario. Referansen og planen får en konstruert ruteplan (kjøring uten forstyrrelser), som forsinkelser måles mot.
  // Infrastruktur og ekspressens rutetid følger ruteplanen som er valgt for valgene (godsstrategiens grunnalternativ, dobbeltspor,
  // møtetid); ERTMS legges oppå. I dag: dagens spor.
  function infraOf(o) { var x = Object.assign({}, o || {}); delete x.perturb; delete x.perturbSmall; return x; }
  // Infrastrukturen bygges fra alle valgte tiltak. Ruteplanen for dobbeltsporet Heimdal–Marienborg har ikke pakken med
  // samtidig innkjøring; er begge valgt, legges pakken oppå den ruteplanen (det finnes ingen egen optimert ruteplan for kombinasjonen).
  var TRP_EXTEND = ['Lundamo', 'Hovin', 'Nypan'];
  function withAll(o, s) {
    if (!s.trp || (o.simEntry && o.simEntry.length)) return o;
    var x = Object.assign({}, o);
    x.extend = (x.extend || []).concat(TRP_EXTEND.filter(function (n) { return (x.extend || []).indexOf(n) < 0; }));
    x.simEntry = TRP_NODES.slice();
    return x;
  }
  function baseOpts(s, scen) {
    var extra = { addDwell: s.buf ? { exp: { Hamar: s.buf, 'Dombås': s.buf } } : null,
      sup: s.supPax !== 5 ? { f6: s.supPax / 100, re: s.supPax / 100, reg: s.supPax / 100, night: s.supPax / 100 } : null };
    if (scen === 'today') return Object.assign({ scenario: 'today', freightPairs: s.freightPairs, freightLen: s.freightLen, priority: s.priority,
      reg: s.regs.today || {}, shift: TODAY ? TODAY.shift : {}, simEntry: [], extend: [], dbl: [] }, extra);   // i dag: godstogene flyttet som i rapporten
    return Object.assign({ scenario: scen, freightPairs: s.freightPairs, freightLen: s.freightLen, planLoops: false, priority: s.priority },
      withAll(infraOf((TUNED[scen] || {}).opts), s), { reg: s.regs[scen] || {}, shift: (TUNED[scen] || {}).shift || {}, ertms: !!s.ertms }, extra);
  }
  function timetable(b) {
    var key = JSON.stringify(b);
    if (!ttCache[key]) { var ks = Object.keys(ttCache); if (ks.length > 24) delete ttCache[ks[0]]; ttCache[key] = RailSim.construct(D, b); }
    return ttCache[key];
  }
  function opts(s, scen) {
    scen = scen || s.scenario;
    var b = baseOpts(s, scen);
    return Object.assign({}, b, { random: s.random ? Object.assign({}, OSLO[s.oslo]) : null, seed: s.seed, events: s.events, blocks: s.blocks, timetable: timetable(b) });
  }
  // Fordeling per linje: tetthet av forsinkelsen (0–30 min), referansen og planen oppå hverandre, med snitt (prikk), median (strek) og spredning (linje)
  function hstats(h) {
    var n = 0, s1 = 0, s2 = 0, i, mid = function (b) { return b === 0 ? 0.2 : b + 0.5; };
    for (i = 0; i <= 60; i++) { var c = h[i] || 0; n += c; s1 += c * mid(i); s2 += c * mid(i) * mid(i); }
    var mean = s1 / n, sd = Math.sqrt(Math.max(0, s2 / n - mean * mean)), cum = 0, med = 0;
    for (i = 0; i <= 60; i++) { cum += h[i] || 0; if (cum >= n / 2) { med = i === 0 ? 0 : i + 0.5; break; } }
    return { n: n, mean: mean, sd: sd, med: med };
  }
  function distRows(A, B, la, lb) {
    // to stablede stolper per linje (referansen og planen), hver 100 % av turene, delt etter forsinkelse ved ankomst
    var ED = [0, 3, 6, 11, 16, 31, 61], LAB = ['0–2', '3–5', '6–10', '11–15', '16–30', '30+'];
    var COLS = ['#d9e6dc', '#f3e1a6', '#efb37a', '#e07f52', '#c4482f', '#7c1d17'];
    var keys = LORDER.filter(function (k) { return k !== 'freight'; });   // alltid de samme radene
    var shares = function (h) { var n = 0, i, b, out = []; for (i = 0; i <= 60; i++) n += h[i] || 0; for (b = 0; b < 6; b++) { var c = 0; for (i = ED[b]; i < ED[b + 1] && i <= 60; i++) c += h[i] || 0; out.push(c / n); } return out; };
    var bar = function (h, lab) {
      if (!h) return '<div class="dbar"><span class="dl">' + lab + '</span><span class="dnone">går ikke</span></div>';
      var sh = shares(h);
      return '<div class="dbar"><span class="dl">' + lab + '</span><span class="dseg">' + sh.map(function (v, b) { return v > 0 ? '<i style="width:' + (v * 100).toFixed(2) + '%;background:' + COLS[b] + '" title="' + LAB[b] + ' min: ' + nf(v * 100, 1) + ' %">' + (v >= 0.12 ? nf(v * 100) + ' %' : '') + '</i>' : ''; }).join('') + '</span></div>';
    };
    var fm = function (h, f) { return h ? nf(hstats(h)[f], 1) : '–'; };
    var out = keys.map(function (k) {
      var a = A[k], b = B[k];
      return '<div class="dhead"><b style="color:' + COL[k] + '">' + (LEG[k] || NAME[k]) + '</b><span>snitt ' + fm(a, 'mean') + ' → ' + fm(b, 'mean') + ' min · median ' + fm(a, 'med') + ' → ' + fm(b, 'med') + ' min</span></div>' +
        bar(a, la) + bar(b, lb);
    }).join('');
    var legend = '<div class="dleg">' + LAB.map(function (t, b) { return '<span><i style="background:' + COLS[b] + '"></i>' + t + '</span>'; }).join('') + '<span class="u">min forsinket</span></div>';
    return legend + out + '<span class="small">Hver stolpe er alle turene på linjen, delt etter hvor forsinket toget kom fram.</span><br>';
  }
  // Forhåndsregnede fordelinger (scripts/build_sim_dist.js, railsim-rs, 200 dager) for alle av/på-valg og dag i Oslo.
  // Gjelder når glidebrytere, minutter i ruteplanen og hendelser står som standard.
  var DKEYS = ['dbT', 'dbMa', 'trp', 'dbH', 'ertms'];
  function dkey() {
    if (st.buf || st.supPax !== 5 || st.freightPairs !== 7 || st.freightLen !== 600 || st.events.length || st.blocks.length) return null;
    var pairs = st.scenario === 'today' ? ['ref'] : ['ref', 'plan'];
    if (pairs.some(function (p) { var a = st.regs[p] || {}, b = TUNED[p].reg; return Object.keys(b).some(function (k) { return a[k] !== b[k]; }); })) return null;
    return [st.scenario === 'today' ? 'today-ref' : 'ref-plan'].concat(DKEYS.map(function (k) { return st[k] ? 1 : 0; }), st.oslo).join('|');
  }
  function renderDist() {
    var k = dkey(), ids = k && DIST && DIST.cfg[k]; if (!ids) return false;
    var A = DIST.scen[ids[0]], B = DIST.scen[ids[1]], today = st.scenario === 'today';
    var DAY = { normal: 'normal dag', good: 'god dag', bad: 'dårlig dag' }[st.oslo];
    $('mc-out').innerHTML = '<div class="mcbody"><b>' + DIST.N + ' dager, ' + DAY + ' i Oslo, ' + (today ? 'i dag → referansen' : 'referansen → planen') + '.</b> Forhåndsregnet for valgene du har nå.<br>' +
      '<b>Forsinkelse per reisende: ' + nf(A.d / A.w, 2) + ' → ' + nf(B.d / B.w, 2) + ' min</b>. Vektet, der store forsinkelser teller ekstra: ' + nf(A.j / A.w, 2) + ' → ' + nf(B.j / B.w, 2) + '.<br>' +
      distRows(A.hist, B.hist, today ? 'I dag' : 'Ref.', today ? 'Ref.' : 'Plan') +
      '<span class="small">Reisende i rute: ' + nf(A.ok / A.w * 100, 1) + ' % → ' + nf(B.ok / B.w * 100, 1) + ' %' + infoIcon() + '. Endrer du glidebryterne, minuttene i ruteplanen eller legger inn hendelser, må fordelingen regnes på nytt med «Kjør 200 dager».</span></div>';
    return true;
  }
  // nøkkel for det som påvirker flerdagerskjøringen (ikke trekning eller om enkeltdagen har forsinkelser)
  var MC_KEY = null;
  function mcKey() { var pair = st.scenario === 'today' ? ['today', 'ref'] : ['ref', 'plan']; return JSON.stringify([pair, pair.map(function (p) { return baseOpts(st, p); }), st.oslo, st.events, st.blocks]); }
  function otherScen(sc) { return sc === 'plan' ? 'ref' : sc === 'ref' ? 'plan' : null; }

  // ------------------------------------------------------------ oppsett
  var HLN = ['none', 'hm', 'ma', 'mema', 'cheap', 'cheaphm'];
  var TUNED_SETS, TRP_NODES = ['Støren', 'Hovin', 'Lundamo', 'Ler', 'Søberg', 'Melhus', 'Nypan', 'Heimdal', 'Selsbakk'];
  // ruteplan optimert for sporene som er valgt. Samtidig innkjøring kombinert med Heimdal–Marienborg bruker ruteplanen for dobbeltsporet, med pakken lagt oppå (withAll)
  function tunedName() { var n = st.dbT && st.dbMa ? 'mema' : st.dbMa ? 'ma' : st.trp && st.dbT ? 'best' : st.trp ? 'cheap' : st.dbT ? 'hm' : 'base'; return st.dbH ? 'hl_' + ({ base: 'none', best: 'cheaphm' }[n] || n) : n; }
  function pickTuned() {
    TUNED = TUNED_SETS[tunedName()]; st.regs = { ref: Object.assign({}, TUNED.ref.reg), plan: Object.assign({}, TUNED.plan.reg) };
    var n = $('tune-note'); if (n) n.textContent = st.trp && st.dbMa
      ? 'Samtidig innkjøring er lagt oppå ruteplanen for dobbeltsporet Heimdal–Marienborg. Det finnes ingen egen optimert ruteplan for denne kombinasjonen.'
      : 'Ruteplanen er optimert på nytt for hver kombinasjon av sporene.';
  }
  Promise.all(['data/sim.json', 'data/sim_tuned.json', 'data/sim_tuned_hm.json', 'data/sim_tuned_best.json', 'data/sim_tuned_cheap.json', 'data/sim_tuned_ma.json', 'data/sim_tuned_mema.json', 'data/pax_weights.json', 'data/sim_dist.json', 'data/sim_tuned_today.json'].concat(HLN.map(function (k) { return 'data/sim_tuned_hl_' + k + '.json'; })).map(function (u) { return fetch(u).then(function (r) { return r.json(); }); }).concat(RailSim.ready || [])).then(function (x) {   // RailSim.ready: wasm-motoren er lastet
    var d = x[0]; D = d; TUNED_SETS = { base: x[1], hm: x[2], best: x[3], cheap: x[4], ma: x[5], mema: x[6] }; PW = x[7]; DIST = x[8]; TODAY = x[9].today; HLN.forEach(function (k, i) { TUNED_SETS['hl_' + k] = x[10 + i]; }); pickTuned();
    lineKm = D.line.map(function (p) { return p[2]; });
    initControls(); run(); initGraph(); loop(); initMap();
  });

  function pressed(groupId, v) { $(groupId).querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); }); }

  function initControls() {
    pressed('scen', st.scenario); pressed('speed', st.speed); pressed('gsec', st.gsec);
    $('scen').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; st.scenario = b.dataset.v; pressed('scen', st.scenario); fillTrainSelect(); syncRegs(); run(); });
    $('speed').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; st.speed = +b.dataset.v; pressed('speed', st.speed); });
    $('gsec').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; st.gsec = b.dataset.v; pressed('gsec', st.gsec); st.view = null; drawGraph(); });
    $('fp').value = st.freightPairs; $('fp-v').textContent = st.freightPairs;
    $('fp').addEventListener('input', function () { $('fp-v').textContent = this.value; });
    $('fp').addEventListener('change', function () { st.freightPairs = +this.value; fillTrainSelect(); run(); });
    $('fl').value = String(st.freightLen); $('fl').addEventListener('change', function () { st.freightLen = +this.value; run(); });
    // én meny for forstyrrelser: ingen, eller tilfeldige forsinkelser med normal, god eller dårlig dag i Oslo
    var setDist = function (v) { st.random = v !== 'none'; st.oslo = v === 'none' ? 'normal' : v; $('dist').value = v; };
    setDist(st.random ? st.oslo : 'none');
    $('dist').addEventListener('change', function () { setDist(this.value); run(); });
    $('reroll').addEventListener('click', function () { st.seed = Math.floor(Math.random() * 1e9); if (!st.random) setDist('normal'); run(); });
    $('mc').addEventListener('click', monteCarlo);
    // med dobbeltspor Heimdal–Melhus brukes ruteplanen som er optimert for det
    $('dbT').addEventListener('change', function () { st.dbT = this.checked; pickTuned(); syncRegs(); run(); });
    $('trp').addEventListener('change', function () { st.trp = this.checked; pickTuned(); syncRegs(); run(); });
    $('dbH').addEventListener('change', function () { st.dbH = this.checked; pickTuned(); syncRegs(); run(); });
    $('ertms').addEventListener('change', function () { st.ertms = this.checked; run(); });
    $('dbMa').addEventListener('change', function () { st.dbMa = this.checked; pickTuned(); syncRegs(); run(); });

    $('frw').checked = st.freightWaits; $('frw').addEventListener('change', function () { st.freightWaits = this.checked; drawGraph(); });
    ['reN', 'reS', 'regN', 'regS'].forEach(function (k) {
      $(k).addEventListener('input', function () { if (st.scenario === 'today') return; st.regs[st.scenario][k] = +this.value; $(k + '-v').textContent = minLabel(k, this.value); });
      $(k).addEventListener('change', function () { if (st.scenario !== 'today') run(); });
    });
    $('dbT').checked = st.dbT; $('dbMa').checked = st.dbMa; $('trp').checked = st.trp; $('dbH').checked = st.dbH; $('ertms').checked = st.ertms;
    $('rp-reset').addEventListener('click', function () { if (st.scenario !== 'today') st.regs[st.scenario] = Object.assign({}, TUNED[st.scenario].reg); syncRegs(); run(); });
    $('ev-min').addEventListener('input', function () { $('ev-min-v').textContent = this.value + ' min'; }); $('ev-min-v').textContent = $('ev-min').value + ' min';
    $('bl-d').addEventListener('input', function () { $('bl-d-v').textContent = this.value + ' min'; }); $('bl-d-v').textContent = $('bl-d').value + ' min';
    $('ev-add').addEventListener('click', function () { var id = $('ev-train').value; if (!id) return; st.events.push({ id: id, delay: +$('ev-min').value }); renderEvents(); run(); });
    $('bl-add').addEventListener('click', function () {
      var k = +$('bl-link').value, t = $('bl-t').value.split(':').map(Number);
      if (t.length < 2 || isNaN(t[0]) || isNaN(t[1])) { $('bl-t').focus(); return; }
      st.blocks.push({ link: k, t0: t[0] * 60 + t[1], dur: +$('bl-d').value }); renderEvents(); run();
    });
    $('play').addEventListener('click', function () { st.playing = !st.playing; $('play').textContent = st.playing ? '❚❚' : '▶'; $('play').setAttribute('aria-label', st.playing ? 'Pause' : 'Spill av'); });
    $('time').value = st.t; $('time').addEventListener('input', function () { st.t = +this.value; frame(); });
    $('about-btn').addEventListener('click', function () { $('about').showModal(); });
    document.addEventListener('keydown', function (e) { if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') { e.preventDefault(); $('play').click(); } });
    // strekninger som kan sperres: enkeltsporede avsnitt
    var I = RailSim.buildInfra(D, {});
    $('bl-link').innerHTML = I.links.filter(function (l) { return !l.dbl; }).map(function (l) { return '<option value="' + l.k + '">' + l.a.name + '–' + l.b.name + '</option>'; }).join('');
    $('bl-link').value = String((I.links.find(function (l) { return l.a.name === 'Dombås'; }) || I.links[40]).k);
    fillTrainSelect(); syncRegs();
    // forklaring
    $('legend').innerHTML = LORDER.map(function (c) { return '<div><i style="background:' + COL[c] + '"></i>' + (LEG[c] || NAME[c]) + '</div>'; }).join('') +
      '<div><i style="background:#c2c6cb;height:3px"></i>Kryssingsspor under 650 m</div><div><i style="background:#7c848d;height:3px"></i>650 m eller mer</div><div><i style="background:#7a5f86;height:3px"></i>Forlenges i planen</div><div><i style="background:#fff;border:2px solid #c0392b;height:7px"></i>Tog som venter</div>';
  }

  var BASE_MIN = { reN: 0, reS: 0, regN: 0, regS: 30 };   // første avgang: RE10 05:00, R70 nord 05:00, R70 sør 05:30
  var minLabel = function (k, v) { return ':' + String(((BASE_MIN[k] || 0) + (+v || 0)) % 60).padStart(2, '0'); };
  function syncRegs() {
    var today = st.scenario === 'today', r = today ? {} : st.regs[st.scenario];
    ['reN', 'reS', 'regN', 'regS'].forEach(function (k) {
      $(k).disabled = today; $(k).value = r[k] || 0;
      $(k + '-v').textContent = today ? '' : minLabel(k, r[k]);
    });
    $('rp-note').textContent = today ? 'Dagens ruteplan fra Entur. Velg referansen eller planen for to tog i timen.' : 'RE10 til Lillehammer og R70 til Støren går hver time, med et ekstra tog til Hamar og Melhus en halvtime senere. Minuttet er avgang fra Oslo S og Lillehammer (RE10) og fra Støren og Trondheim S (R70), valgt av optimeringen. Endrer du sporene på Trønderbanen, settes minuttene tilbake til optimert ruteplan for de nye sporene.';
  }
  function fillTrainSelect() {
    var keep = D.trains.filter(function (t) { return t.cat === 'exp' ? st.scenario === 'plan' && !t.opt4 : t.cat === 'f6' ? st.scenario !== 'plan' || t.keepInPlan : t.cat !== 'freight'; });
    var cats = ['exp', 'f6', 'night', 'freight'];
    var list = D.trains.filter(function (t) { return cats.indexOf(t.cat) >= 0 && (keep.indexOf(t) >= 0 || (t.cat === 'freight' && t.rank < st.freightPairs)); }).sort(function (a, b) { return a.calls[0].dep - b.calls[0].dep; });
    $('ev-train').innerHTML = list.map(function (t) { return '<option value="' + t.id + '">' + t.id + '</option>'; }).join('');
    // hendelser for tog som ikke går i dette scenariet, fjernes
    var ids = list.map(function (t) { return t.id; }), n0 = st.events.length;
    st.events = st.events.filter(function (e) { return ids.indexOf(e.id) >= 0; });
    if (st.events.length !== n0) renderEvents();
  }

  function renderEvents() {
    var I = RailSim.buildInfra(D, {});
    $('evlist').innerHTML = st.events.map(function (e, i) { return '<li><span>' + e.id + ': +' + e.delay + ' min</span><button data-e="' + i + '" aria-label="Fjern">×</button></li>'; }).join('') +
      st.blocks.map(function (b, i) { var l = I.links[b.link]; return '<li><span>Sperret ' + l.a.name + '–' + l.b.name + ' ' + clk(b.t0) + '–' + clk(b.t0 + b.dur) + '</span><button data-b="' + i + '" aria-label="Fjern">×</button></li>'; }).join('');
    $('evlist').querySelectorAll('button').forEach(function (b) { b.onclick = function () { if (b.dataset.e) st.events.splice(+b.dataset.e, 1); else st.blocks.splice(+b.dataset.b, 1); renderEvents(); run(); }; });
  }

  // ------------------------------------------------------------ kjøring
  function run() {
    // fordelingen over mange dager: behold den hvis oppsettet er det samme; vis rapportens 500 dager for standardoppsettet; ellers marker den som utdatert
    if (!$('mc').disabled) {
      var mk = mcKey();
      var note = $('mc-out').querySelector('.stalenote'); if (note) note.remove();
      if (mk === MC_KEY) $('mc-out').classList.remove('stale');
      else if (renderDist()) { MC_KEY = mk; $('mc-out').classList.remove('stale'); }
      else { $('mc-out').classList.add('stale'); $('mc-out').insertAdjacentHTML('afterbegin', '<span class="stalenote">Gjelder et annet oppsett enn det du har valgt nå. Trykk «Kjør 200 dager» for å regne på nytt.</span>'); }
    }
    sim = RailSim.simulate(D, opts(st));
    var os = otherScen(st.scenario);
    other = os ? RailSim.simulate(D, opts(st, os)) : null;
    RailSim.summarize(sim); if (other) RailSim.summarize(other);
    TEND = 1560; sim.trains.forEach(function (t) { t.log.forEach(function (l) { if (l.arr > TEND) TEND = l.arr; }); });
    TEND = Math.ceil(TEND / 30) * 30; if ($('time')) $('time').max = TEND;
    if (st.sel) st.sel = sim.trains.find(function (t) { return t.id === st.sel.id; }) || null;
    if (mapReady) { var nd = nodeData(); map.getSource('nodes').setData(nd.points); map.getSource('sidings').setData(nd.sidings); }
    renderResults(); drawGraph(); frame(); renderCard();
  }

  function catStats(S) {
    var c = {};
    S.trains.forEach(function (t) {
      var k = ck(t), x = c[k] || (c[k] = { n: 0, nd: 0, punct: 0, delay: 0, wait: 0, run: 0, sched: 0 });   // R60 og R70 hver for seg
      x.n++;   // alle tog teller i nevneren; tog som ikke kom fram, er ikke i rute
      if (t.state !== 'done') return;
      x.nd++; x.run += t.arr - t.dep0; x.sched += t.arrSched - t.dep0; x.delay += Math.max(0, t.arrDelay); x.wait += t.waitMin; if (t.arrDelay < t.T.punct) x.punct++;
    });
    return c;
  }

  function renderResults() {
    var os = otherScen(st.scenario), a = catStats(sim), b = other ? catStats(other) : {}, lab = os ? SCN[os] : '';
    var delta = function (v, unit) { return Math.abs(v) < 0.1 ? '' : ' <span class="' + (v > 0 ? 'd-up' : 'd-down') + '">(' + (v > 0 ? '+' : '') + nf(v, 1) + (unit || '') + ' mot ' + lab + ')</span>'; };
    // tabell: én rad per linje; endring mot det andre scenarioet i små tall under verdien
    // alle linjer og alle småtall vises alltid (tomme når de ikke finnes), så høyden er den samme mellom valgene
    var dd = function (v, unit) { return Math.abs(v) < 0.1 || !isFinite(v) ? '<span class="dd">&nbsp;</span>' : '<span class="dd ' + (v > 0 ? 'd-up' : 'd-down') + '">' + (v > 0 ? '+' : '−') + nf(Math.abs(v), 1) + (unit || '') + '</span>'; };
    var rowsH = LORDER.map(function (k) {
      var x = a[k], y = b[k];
      if (!x) return '<tr class="none"><td><i style="background:' + COL[k] + '"></i>' + (LEG[k] || NAME[k]) + '<div class="stripline"><span class="ntog">0 tog</span><svg class="strip" viewBox="0 0 120 12"></svg></div></td><td>–' + dd(NaN) + '<span class="ax">&nbsp;</span></td><td>–' + dd(NaN) + '</td><td>–' + dd(NaN) + '</td></tr>';
      var nd = Math.max(1, x.nd), yd = y ? Math.max(1, y.nd) : 1;
      var dl = x.delay / nd, w = x.wait / nd, sch = x.sched / nd;
      // stripe: forsinkelsen ved ankomst for hvert tog denne dagen (0–30 min; lengre legges i enden), stiplet strek ved 6 min
      var dots = sim.trains.filter(function (t) { return ck(t) === k && t.arrDelay !== undefined; }).map(function (t) { var d = isFinite(t.arrDelay) ? Math.max(0, t.arrDelay) : 30; return '<circle cx="' + (3 + Math.min(30, d) / 30 * 114).toFixed(1) + '" cy="6" r="2.6" fill="' + COL[k] + '" fill-opacity="0.55"><title>' + t.id + ': ' + nf(d, 1) + ' min</title></circle>'; }).join('');
      var strip = '<svg class="strip" viewBox="0 0 120 12" aria-hidden="true"><line x1="3" x2="117" y1="6" y2="6" stroke="#e3e3e3"/><line x1="' + (3 + 6 / 30 * 114) + '" x2="' + (3 + 6 / 30 * 114) + '" y1="0" y2="12" stroke="#bbb" stroke-dasharray="2 2"/>' + dots + '</svg>';
      return '<tr><td><i style="background:' + COL[k] + '"></i>' + (LEG[k] || NAME[k]) + '<div class="stripline"><span class="ntog">' + x.n + ' tog</span>' + strip + '</div></td>' +
        '<td><b>' + nf(dl, 1) + '</b>' + dd(y ? dl - y.delay / yd : NaN) + '<span class="ax">' + nf(x.punct / x.n * 100) + ' %' + (x.n > x.nd ? ' · <span class="late">' + (x.n - x.nd) + ' ikke fram</span>' : '') + '</span></td>' +
        '<td>' + Math.floor(sch / 60) + ':' + String(Math.round(sch % 60)).padStart(2, '0') + dd(y ? sch - y.sched / yd : NaN) + '</td>' +
        '<td>' + nf(w, 1) + dd(y ? w - y.wait / yd : NaN) + '</td></tr>';
    }).join('');
    $('cats').innerHTML = '<table class="t rt"><thead><tr><th>Linje</th><th>Forsinket, min<br><span class="ax">i rute' + infoIcon() + '</span></th><th>Kjøretid, t:min</th><th>Står, min</th></tr></thead><tbody>' + rowsH + '</tbody></table>' +
      '<p class="note">Per tur denne dagen. Små tall: endring mot ' + (lab || 'det andre scenarioet') + '. Stripen viser hvert tog, 0–30 min forsinket; stiplet strek er 6 min.</p>';
    var exp = a.exp, f6 = a.f6, fr = a.freight, k = [];
    var dm = dayMetric(sim, st.scenario === 'plan' ? 'plan' : 'ref');
    if (dm.w) k.push('<div class="kpi"><b>' + nf(dm.d / dm.w, 1) + ' min</b><span>forsinkelse per reisende, ' + (st.random ? 'denne dagen' : 'dag uten forstyrrelser') + ' · i rute ' + nf(dm.ok / dm.w * 100) + ' %' + infoIcon() + '</span></div>');
    if (exp) k.push('<div class="kpi"><b>' + nf(exp.delay / Math.max(1, exp.nd), 1) + ' min</b><span>ekspressen forsinket i snitt</span></div>');
    if (f6) k.push('<div class="kpi"><b>' + dur(f6.sched / Math.max(1, f6.nd)) + '</b><span>F6 Oslo–Trondheim i ruten</span></div>');
    if (fr) k.push('<div class="kpi"><b>' + nf(fr.wait / Math.max(1, fr.nd)) + ' min</b><span>godstog står i kryssingsspor per tur</span></div>');
    var allWait = 0; sim.trains.forEach(function (t) { if (t.cat !== 'freight') allWait += t.waitMin || 0; });
    k.push('<div class="kpi"><b>' + nf(allWait / 60, 1) + ' t</b><span>persontog står i kryssingsspor i alt</span></div>');
    $('kpis').innerHTML = k.join('');
    // ordinære fjerntog: referansen mot planen
    var P = st.scenario === 'plan' ? sim : st.scenario === 'ref' ? other : null, R0 = st.scenario === 'ref' ? sim : st.scenario === 'plan' ? other : null;
    if (!P) { $('pen-note').textContent = 'Velg referansen eller planen for å sammenligne de ordinære fjerntogene.'; $('pen').innerHTML = ''; }
    else {
      var rows = P.trains.filter(function (t) { return t.cat === 'f6' && t.state === 'done'; }).map(function (t) {
        var u = R0.trains.find(function (x) { return x.id === t.id; });
        return { id: t.id, r0: u ? u.arrSched - u.dep0 : null, r1: t.arrSched - t.dep0, w0: u ? u.waitMin : 0, w1: t.waitMin };
      });
      var dr = rows.reduce(function (q, r) { return q + (r.r0 === null ? 0 : r.r1 - r.r0); }, 0) / Math.max(1, rows.length);
      $('pen-note').textContent = 'F6-avgangene som beholdes (tre i hver retning): kjøretid i ruten og tid stående i kryssingsspor, i referansen og med planen. I snitt ' + (Math.abs(dr) < 0.5 ? 'omtrent samme kjøretid' : nf(Math.abs(dr)) + ' min ' + (dr > 0 ? 'lengre' : 'kortere') + ' kjøretid') + ' med planen.';
      var hm = function (m) { return Math.floor(m / 60) + ':' + String(Math.round(m % 60)).padStart(2, '0'); };
      $('pen').innerHTML = '<table class="t"><thead><tr><th>Tog</th><th>Ref.</th><th>Planen</th><th>Står ref./plan</th></tr></thead><tbody>' + rows.map(function (r) {
        return '<tr><td>' + r.id.replace('F6 ', '') + '</td><td>' + (r.r0 === null ? '–' : hm(r.r0)) + '</td><td class="' + (r.r0 !== null && r.r1 - r.r0 >= 5 ? 'late' : '') + '">' + hm(r.r1) + '</td><td>' + nf(r.w0) + ' / ' + nf(r.w1) + '</td></tr>';
      }).join('') + '</tbody></table>';
    }
    // venting per kryssingsspor, persontog og godstog hver for seg; sortert etter persontogenes venting
    var hot = sim.infra.res.map(function (n) { return { n: n, p: sim.nodeWaitPax[n.r], f: sim.nodeWaitFr[n.r] }; }).filter(function (x) { return x.p + x.f > 0.5; })
      .sort(function (x, y) { return y.p - x.p || y.f - x.f; }).slice(0, 12);
    var mx = Math.max.apply(null, hot.map(function (x) { return Math.max(x.p, x.f); }).concat([1]));
    var row = function (v, cls) { return '<div class="hb ' + cls + '"><div style="width:' + Math.max(0.5, v / mx * 100) + '%"></div><span>' + nf(v) + '</span></div>'; };
    $('hot').innerHTML = (hot.length ? '<div class="hkey"><span><i style="background:#2E578B"></i>Persontog</span><span><i style="background:' + COL.freight + '"></i>Godstog</span></div>' : '') +
      hot.map(function (x) { return '<div class="hrow"><div class="hn">' + x.n.name + '</div>' + row(x.p, 'p') + row(x.f, 'f') + '</div>'; }).join('') || '<p class="note">Ingen venting.</p>';
    $('stuck').textContent = sim.stuck.length ? 'Fastlåst: ' + sim.stuck.join(', ') : '';
  }

  function monteCarlo() {
    var N = 200, i = 0, pair = st.scenario === 'today' ? ['today', 'ref'] : ['ref', 'plan'], acc = {}, btn = $('mc'), OO = {};
    var KEY0 = mcKey();   // oppsettet kjøringen gjelder
    pair.forEach(function (p) { acc[p] = {}; OO[p] = opts(st, p); OO[p].random = Object.assign({}, OSLO[st.oslo]); });   // innstillingene låses ved start
    btn.disabled = true;
    function step() {
      for (var j = 0; j < 8 && i < N; j++, i++) {
        pair.forEach(function (sc) {
          var o = Object.assign({}, OO[sc], { seed: 1000 + i });
          var S = RailSim.simulate(D, o); RailSim.summarize(S);
          S.trains.forEach(function (t) { if (t.arrDelay === undefined) return; var kk = ck(t), hh = acc[sc].__h || (acc[sc].__h = {}), hk = hh[kk] || (hh[kk] = []), dl = isFinite(t.arrDelay) ? Math.max(0, t.arrDelay) : 60, b = Math.min(60, Math.floor(dl)); hk[b] = (hk[b] || 0) + 1; });
          var c = catStats(S), dmx = dayMetric(S, sc), q = acc[sc].__d || (acc[sc].__d = { w: 0, d: 0, j: 0, ok: 0, hist: [] });
          q.w += dmx.w; q.d += dmx.d; q.j += dmx.j; q.ok += dmx.ok; dmx.hist.forEach(function (v, b) { q.hist[b] = (q.hist[b] || 0) + (v || 0); });
          Object.keys(c).forEach(function (k) { if (k === '__d' || k === '__h') return; var a = acc[sc][k] || (acc[sc][k] = { n: 0, p: 0, d: 0, w: 0 }); a.n += c[k].n; a.p += c[k].punct; a.d += c[k].delay; a.w += c[k].wait;
            if (k !== 'freight') { var q = acc[sc].pax || (acc[sc].pax = { n: 0, p: 0 }); q.n += c[k].n; q.p += c[k].punct; } });
        });
      }
      // fremdriften vises over det forrige resultatet, så panelet ikke hopper mens kjøringen pågår
      var mo = $('mc-out'), pn = mo.querySelector('.mcprog');
      if (!pn) { var sn0 = mo.querySelector('.stalenote'); if (sn0) sn0.remove(); mo.classList.add('stale'); mo.insertAdjacentHTML('afterbegin', '<span class="stalenote mcprog"></span>'); pn = mo.querySelector('.mcprog'); }
      pn.textContent = 'Kjører ' + i + ' av ' + N + ' dager …';
      if (i < N) { setTimeout(step, 0); return; }
      btn.disabled = false;
      var A = acc[pair[0]], B = acc[pair[1]];
      var DAY = { normal: 'normal dag', good: 'god dag', bad: 'dårlig dag' }[st.oslo], pa = A.pax, pb = B.pax;
      var da = A.__d, db = B.__d; MC_KEY = KEY0; $('mc-out').classList.toggle('stale', mcKey() !== KEY0);
      $('mc-out').innerHTML = '<div class="mcbody"><b>' + N + ' dager med tilfeldige forsinkelser, ' + DAY + ' i Oslo.</b> ' + SCN[pair[0]] + ' → ' + SCN[pair[1]] + ':<br>' +
        '<b>Forsinkelse per reisende: ' + nf(da.d / da.w, 2) + ' → ' + nf(db.d / db.w, 2) + ' min</b>. Vektet, der store forsinkelser teller ekstra: ' + nf(da.j / da.w, 2) + ' → ' + nf(db.j / db.w, 2) + '.<br>' +
        distRows(A.__h || {}, B.__h || {}, pair[0] === 'today' ? 'I dag' : 'Ref.', pair[1] === 'plan' ? 'Plan' : 'Ref.') +
        '<span class="small">Reisende i rute: ' + nf(da.ok / da.w * 100, 1) + ' % → ' + nf(db.ok / db.w * 100, 1) + ' %' + infoIcon() + '</span></div>';
    }
    step();
  }

  // ------------------------------------------------------------ kart
  function initMap() {
    map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/positron', bounds: [[9.2, 59.8], [11.4, 63.5]], fitBoundsOptions: { padding: 30 }, attributionControl: { compact: true } });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false, visualizePitch: true }), 'top-right');
    map.on('load', function () {
      // Terreng: skyggelagt relieff alltid, 3D-terreng med knappen (Terrain Tiles på AWS: åpne høydedata, bl.a. Kartverket og SRTM)
      var dem = { type: 'raster-dem', tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], encoding: 'terrarium', tileSize: 256, maxzoom: 12,
        attribution: 'Høydedata: Terrain Tiles (Mapzen/AWS)' };
      try {
        map.addSource('dem', dem); map.addSource('dem-shade', dem);
        map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem-shade', paint: { 'hillshade-exaggeration': 0.25, 'hillshade-shadow-color': '#9a9a96', 'hillshade-highlight-color': '#ffffff' } }, map.getLayer('water') ? 'water' : undefined);
        if (maplibregl.TerrainControl) map.addControl(new maplibregl.TerrainControl({ source: 'dem', exaggeration: 2 }), 'top-right');
      } catch (e) { /* terrenget er pynt; kartet virker uten */ }
      map.addSource('route', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: D.line.map(function (p) { return [p[0], p[1]]; }) } } });
      map.addLayer({ id: 'route-case', type: 'line', source: 'route', paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 5, 12, 10] } });
      map.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': '#9aa3ad', 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.5, 12, 3] } });
      var nd = nodeData();
      // infrastruktur i dempede gråtoner: kryssingssporet tegnes som et eget spor ved siden av hovedsporet, i riktig lengde
      map.addSource('sidings', { type: 'geojson', data: nd.sidings });
      map.addSource('nodes', { type: 'geojson', data: nd.points });
      var off = ['interpolate', ['exponential', 2], ['zoom'], 7, 1.5, 11, 4, 14, 8, 17, 14];
      map.addLayer({ id: 'siding', type: 'line', source: 'sidings', layout: { 'line-cap': 'butt' }, paint: { 'line-offset': off,
        'line-color': ['case', ['get', 'ext'], '#7a5f86', ['get', 'short'], '#c2c6cb', '#7c848d'], 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1, 12, 2, 16, 3] } });
      map.addLayer({ id: 'siding-hit', type: 'line', source: 'sidings', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 12 } });
      map.addLayer({ id: 'nodes', type: 'circle', source: 'nodes', maxzoom: 9, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 1.4, 9, 2.6], 'circle-color': ['case', ['get', 'big'], '#4a535d', '#9aa1a9'] } });
      map.addLayer({ id: 'node-label', type: 'symbol', source: 'nodes', filter: ['any', ['get', 'big'], ['>=', ['zoom'], 9.5]], layout: { 'text-field': ['step', ['zoom'], ['get', 'name'], 11, ['get', 'label']], 'text-font': ['Noto Sans Regular'],
        'text-size': ['case', ['get', 'big'], 11.5, 10.5], 'text-offset': [0.9, 0], 'text-anchor': 'left' }, paint: { 'text-color': ['case', ['get', 'big'], '#3a434d', '#7c848d'], 'text-halo-color': '#fff', 'text-halo-width': 1.4 } });
      map.addSource('trains', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('heads', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'tr-halo', type: 'line', source: 'trains', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['case', ['get', 'wait'], '#c0392b', '#ffffff'], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0, 10, 9, 15, 18], 'line-opacity': ['case', ['get', 'wait'], 0.55, 1] } });
      map.addLayer({ id: 'tr-body', type: 'line', source: 'trains', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'col'], 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 2, 10, 5, 15, 11] } });
      map.addLayer({ id: 'tr-head', type: 'circle', source: 'heads', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, ['case', ['get', 'sel'], 7, 4.5], 10, ['case', ['get', 'sel'], 8, 4]], 'circle-color': ['get', 'col'],
        'circle-stroke-color': ['case', ['get', 'wait'], '#c0392b', '#ffffff'], 'circle-stroke-width': ['case', ['get', 'wait'], 2.5, 1.5] } });
      map.addLayer({ id: 'tr-label', type: 'symbol', source: 'heads', minzoom: 9, layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11, 'text-offset': [0, -1.3], 'text-allow-overlap': false }, paint: { 'text-color': ['get', 'col'], 'text-halo-color': '#fff', 'text-halo-width': 1.6 } });
      map.on('click', 'tr-head', function (e) { select(e.features[0].properties.id); });
      map.on('mouseenter', 'tr-head', function () { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'tr-head', function () { map.getCanvas().style.cursor = ''; });
      var pop = new maplibregl.Popup({ closeButton: false, offset: 8 });
      ['nodes', 'siding-hit'].forEach(function (ly) {
        map.on('mouseenter', ly, function (e) { var p = e.features[0].properties; pop.setLngLat(e.lngLat).setHTML('<b>' + p.name + '</b><br>' + p.info).addTo(map); });
        map.on('mouseleave', ly, function () { pop.remove(); });
      });
      mapReady = true; frame();
    });
  }

  var BIG = ['Oslo S', 'Hamar', 'Lillehammer', 'Otta', 'Dombås', 'Oppdal', 'Støren', 'Heimdal', 'Trondheim S'];
  function nodeData() {
    var I = sim.infra, pts = [], sid = [];
    I.res.forEach(function (n) {
      var big = BIG.indexOf(n.name) >= 0, longer = n.len > n.baseLen;
      var len = longer ? n.len : n.baseLen;
      var info = n.dbl ? 'Dobbeltspor' : (longer ? 'Forlenges fra ' + n.baseLen + ' til ' + n.len + ' m i planen' : (n.e14 ? 'Minst 650 m etter godspakken' : len + ' m')) + (n.tracks > 2 && !n.dbl ? ', ' + n.tracks + ' spor' : '') + (n.assumed ? ' (antatt)' : '');
      var props = { name: n.name, big: big, label: n.name + (n.dbl ? '' : ' · ' + len + ' m'), info: info, short: len < 650, ext: longer };
      pts.push({ type: 'Feature', geometry: { type: 'Point', coordinates: coordAt(n.km) }, properties: props });
      if (!n.dbl && n.kind !== 'end') sid.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: segment(n.km - len / 2000, n.km + len / 2000) }, properties: props });
    });
    // dobbeltspor: Oslo S–Hamar og Marienborg–Trondheim S
    var rngs = []; I.links.forEach(function (l) { if (!l.dbl) return; var last = rngs[rngs.length - 1]; if (last && Math.abs(last[1] - l.a.km) < 1e-6) last[1] = l.b.km; else rngs.push([l.a.km, l.b.km]); });
    rngs.forEach(function (r) { if (r[1] > r[0]) sid.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: segment(r[0], r[1]) }, properties: { name: 'Dobbeltspor', info: 'To spor, ingen kryssing nødvendig', short: false, ext: false, big: false, label: '' } }); });
    return { points: { type: 'FeatureCollection', features: pts }, sidings: { type: 'FeatureCollection', features: sid } };
  }

  // koordinat ved km langs linjen
  function idxAt(km) { var lo = 0, hi = lineKm.length - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (lineKm[m] < km) lo = m; else hi = m; } return lo; }
  function coordAt(km) {
    km = Math.max(0, Math.min(lineKm[lineKm.length - 1], km));
    var i = idxAt(km), a = D.line[i], b = D.line[Math.min(i + 1, D.line.length - 1)], u = b[2] > a[2] ? (km - a[2]) / (b[2] - a[2]) : 0;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  function segment(k0, k1) {
    var a = Math.min(k0, k1), b = Math.max(k0, k1), out = [coordAt(a)];
    for (var i = idxAt(a) + 1; i < D.line.length && lineKm[i] < b; i++) out.push([D.line[i][0], D.line[i][1]]);
    out.push(coordAt(b)); return out;
  }

  function frame() {
    $('clock').textContent = clk(st.t); $('time').value = st.t;
    if (mapReady) {
      var feats = [], heads = [];
      sim.trains.forEach(function (t) {
        var p = RailSim.position(t, st.t); if (!p) return;
        var tail = p.km - t.dir * t.len / 1000, waiting = !p.moving && isWaiting(t, st.t);
        var props = { id: t.id, col: COL[ck(t)], wait: waiting, sel: st.sel === t, label: labelFor(t, st.t) };
        feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: segment(tail, p.km) }, properties: props });
        heads.push({ type: 'Feature', geometry: { type: 'Point', coordinates: coordAt(p.km) }, properties: props });
      });
      map.getSource('trains').setData({ type: 'FeatureCollection', features: feats });
      map.getSource('heads').setData({ type: 'FeatureCollection', features: heads });
      if (st.follow && st.sel) { var q = RailSim.position(st.sel, st.t); if (q) map.easeTo({ center: coordAt(q.km), duration: 0 }); }
    }
    drawCursor();
  }
  function isWaiting(t, time) { return t.waits.some(function (w) { return time >= w.t0 && time <= w.t1; }); }
  function labelFor(t, time) {
    // forsinkelse ved siste passerte node
    // forsinkelse mot ruteplanen ved siste passerte node (konstruert ruteplan), eller ved siste stopp (dagens ruteplan)
    var last = null; t.log.forEach(function (l) { if (l.arr <= time && (t.refPass || t.stopAt[t.seq[l.k].name] || l.k === 0)) last = l; });
    var ref = !last ? null : t.refPass ? t.refPass[last.k] : last.k === 0 ? t.dep0 : t.stopAt[t.seq[last.k].name].arr;
    var d = last && ref !== null && ref !== undefined ? last.arr - ref : 0;
    return (t.cat === 'exp' ? 'Ekspress' : t.line) + (d >= 1 ? ' +' + Math.round(d) : '');
  }

  var lastTs = 0;
  function loop(ts) {
    if (lastTs && st.playing) {
      st.t += (ts - lastTs) / 1000 * st.speed / 60;
      if (st.t > TEND) st.t = 0;
      frame();
    }
    lastTs = ts; requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------ valgt tog
  function select(id) {
    st.sel = sim.trains.find(function (t) { return t.id === id; }) || null;
    renderCard(); drawGraph(); frame();
  }
  function renderCard() {
    var t = st.sel, el = $('card');
    if (!t) { el.hidden = true; return; }
    el.hidden = false;
    var rows = t.calls.map(function (c, i) {
      var k = t.seq.indexOf(c.node), log = null;
      if (k < 0) { // holdeplass inne i et avsnitt: ikke logget
        return '';
      }
      t.log.forEach(function (l) { if (l.k === k) log = l; });
      var sched = i === 0 ? c.dep : c.arr, act = log ? (i === 0 ? log.dep : log.arr) : null, d = act !== null && act !== undefined && sched !== null ? act - sched : null;
      return '<tr><td>' + c.node.name + '</td><td>' + (sched !== null ? clk(sched) : '–') + '</td><td>' + (act !== null && act !== undefined ? clk(act) : '–') + '</td><td class="' + (d >= t.T.punct ? 'late' : '') + '">' + (d !== null && d >= 1 ? '+' + nf(d) : '') + '</td></tr>';
    }).join('');
    var w = t.waits.map(function (x) { return '<li>' + x.node + ' ' + clk(x.t0) + ', ' + nf(x.t1 - x.t0, 1) + ' min: ' + why(x.why) + '</li>'; }).join('');
    el.innerHTML = '<button class="x" aria-label="Lukk">×</button><h3 style="color:' + COL[ck(t)] + '">' + t.id + '</h3><div>' + t.T.label + ', ' + t.len + ' m. ' + (t.arrDelay !== undefined ? 'Ankomst ' + (t.arrDelay >= 1 ? '<span class="' + (t.arrDelay >= t.T.punct ? 'late' : '') + '">+' + nf(t.arrDelay) + ' min</span>' : 'i rute') : 'Ikke fram') + '.</div>' +
      '<label class="chk" style="margin-top:6px"><input type="checkbox" id="follow"' + (st.follow ? ' checked' : '') + '><span>Følg toget på kartet</span></label>' +
      (t.cat === 'freight' ? '' : '<table><thead><tr><th>Stasjon</th><th>Rute</th><th>Sim.</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>') +
      '<h3 style="margin-top:8px;font-size:12px">Står i kryssingsspor (' + nf(t.waitMin || 0, 1) + ' min, også planlagte møter)</h3><ul style="padding-left:16px;margin:4px 0">' + (w || '<li>Ingen</li>') + '</ul>';
    el.querySelector('.x').onclick = function () { st.sel = null; st.follow = false; renderCard(); drawGraph(); frame(); };
    $('follow').onchange = function () { st.follow = this.checked; };
  }
  function why(w) {
    if (!w) return 'ukjent';
    if (w === 'sperret') return 'strekningen er sperret';
    if (/^(fullt|opptatt|for kort)/.test(w)) return w.replace('fullt på', 'ingen ledige spor på').replace('opptatt:', 'ingen ledige spor på').replace('for kort spor:', 'for kort spor på');
    return 'venter på ' + w;
  }

  // ------------------------------------------------------------ grafisk ruteplan
  var G = { c: null, cur: null, w: 0, h: 0, L: 92, R: 10, T: 10, B: 22, drag: null };
  var SEC = { all: ['Oslo S', 'Trondheim S'], hl: ['Hamar', 'Lillehammer'], ld: ['Lillehammer', 'Dombås'], dt: ['Dombås', 'Trondheim S'] };
  function initGraph() {
    G.c = $('graph'); G.cur = $('gcur'); st.view = { t0: st.t - 120, t1: st.t + 420 };
    new ResizeObserver(function () { drawGraph(); }).observe(G.c.parentNode);
    G.c.addEventListener('wheel', function (e) {
      e.preventDefault(); var v = view(), x = e.offsetX, tm = v.t0 + (x - G.L) / (G.w - G.L - G.R) * (v.t1 - v.t0), f = e.deltaY > 0 ? 1.15 : 1 / 1.15;
      st.view = { t0: tm - (tm - v.t0) * f, t1: tm + (v.t1 - tm) * f }; clampView(); drawGraph();
    }, { passive: false });
    G.c.addEventListener('mousedown', function (e) { G.drag = { x: e.offsetX, v: view(), moved: false }; G.c.style.cursor = 'grabbing'; });
    window.addEventListener('mouseup', function (e) {
      if (G.drag && !G.drag.moved && e.target === G.c) pick(e.offsetX, e.offsetY);
      G.drag = null; G.c.style.cursor = 'grab';
    });
    G.c.addEventListener('mousemove', function (e) {
      if (!G.drag) return; var dx = e.offsetX - G.drag.x; if (Math.abs(dx) > 3) G.drag.moved = true;
      var v = G.drag.v, dt = dx / (G.w - G.L - G.R) * (v.t1 - v.t0); st.view = { t0: v.t0 - dt, t1: v.t1 - dt }; clampView(); drawGraph();
    });
    G.c.addEventListener('dblclick', function () { st.view = null; drawGraph(); });
    // berøring: dra sidelengs for å flytte, knip med to fingre for å zoome. Loddrett dra ruller siden som før (touch-action: pan-y)
    var tch = null;
    G.c.addEventListener('touchstart', function (e) {
      var r = G.c.getBoundingClientRect(), xs = Array.prototype.map.call(e.touches, function (q) { return q.clientX - r.left; });
      tch = { xs: xs, v: view() };
    }, { passive: true });
    G.c.addEventListener('touchmove', function (e) {
      if (!tch) return; var r = G.c.getBoundingClientRect(), xs = Array.prototype.map.call(e.touches, function (q) { return q.clientX - r.left; }), v = tch.v, pw = G.w - G.L - G.R;
      if (xs.length >= 2 && tch.xs.length >= 2) {
        var d0 = Math.abs(tch.xs[1] - tch.xs[0]) || 1, d1 = Math.abs(xs[1] - xs[0]) || 1, m0 = (tch.xs[0] + tch.xs[1]) / 2, m1 = (xs[0] + xs[1]) / 2;
        var tm = v.t0 + (m0 - G.L) / pw * (v.t1 - v.t0), sp = (v.t1 - v.t0) * d0 / d1, t0 = tm - (m1 - G.L) / pw * sp;
        st.view = { t0: t0, t1: t0 + sp };
      } else if (xs.length === 1) { var dt = (xs[0] - tch.xs[0]) / pw * (v.t1 - v.t0); st.view = { t0: v.t0 - dt, t1: v.t1 - dt }; }
      clampView(); drawGraph();
    }, { passive: true });
    G.c.addEventListener('touchend', function (e) { if (!e.touches.length) tch = null; else { var r = G.c.getBoundingClientRect(); tch = { xs: Array.prototype.map.call(e.touches, function (q) { return q.clientX - r.left; }), v: view() }; } }, { passive: true });
    drawGraph();
  }
  function view() { return st.view || { t0: Math.max(0, st.t - 180), t1: Math.max(0, st.t - 180) + 540 }; }
  function clampView() { var v = st.view, span = Math.max(30, Math.min(TEND, v.t1 - v.t0)); if (v.t0 < 0) v.t0 = 0; v.t1 = v.t0 + span; if (v.t1 > TEND) { v.t1 = TEND; v.t0 = TEND - span; } }
  function kmRange() { var I = sim.infra, s = SEC[st.gsec]; return [I.byName[s[0]].km, I.byName[s[1]].km]; }
  function gx(t) { var v = view(); return G.L + (t - v.t0) / (v.t1 - v.t0) * (G.w - G.L - G.R); }
  function gy(km) { var r = kmRange(); return G.T + (km - r[0]) / (r[1] - r[0]) * (G.h - G.T - G.B); }
  function drawGraph() {
    if (!G.c || !sim) return;
    var dpr = window.devicePixelRatio || 1, box = G.c.parentNode.getBoundingClientRect();
    G.w = box.width; G.h = box.height;
    [G.c, G.cur].forEach(function (c) { c.width = G.w * dpr; c.height = G.h * dpr; c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0); });
    var g = G.c.getContext('2d'), v = view(), r = kmRange(), I = sim.infra;
    g.clearRect(0, 0, G.w, G.h); g.font = '11px Open Sans, sans-serif';
    // enkeltspor-bakgrunn
    var sA = I.byName['Hamar'].km, sB = (I.byName['Marienborg'] || I.byName['Heimdal']).km;
    g.fillStyle = '#f4f3ee'; g.fillRect(G.L, Math.max(G.T, gy(sA)), G.w - G.L - G.R, Math.min(G.h - G.B, gy(sB)) - Math.max(G.T, gy(sA)));
    // timer
    g.strokeStyle = '#e6e4dd'; g.fillStyle = '#5b6573'; g.textAlign = 'center';
    // timeavstand etter hvor mye plass det er, så klokkeslettene ikke overlapper på smale skjermer
    var pw = Math.max(1, G.w - G.L - G.R), step = [10, 30, 60, 120, 180, 240, 360].find(function (s) { return s / (v.t1 - v.t0) * pw >= 46; }) || 360;
    for (var t = Math.ceil(v.t0 / step) * step; t <= v.t1; t += step) { var x = gx(t); g.beginPath(); g.moveTo(x, G.T); g.lineTo(x, G.h - G.B); g.stroke(); g.fillText(clk(t), x, G.h - 7); }
    // stasjoner og kryssingsspor
    var big = ['Oslo S', 'Hamar', 'Lillehammer', 'Otta', 'Dombås', 'Hjerkinn', 'Oppdal', 'Støren', 'Heimdal', 'Trondheim S'];
    var span = Math.abs(r[1] - r[0]), taken = [], labelFree = function (y) { return taken.every(function (q) { return Math.abs(q - y) > 12; }); };
    g.textAlign = 'right'; var lastY = -99;
    I.res.slice().sort(function (a, b) { return (big.indexOf(b.name) >= 0) - (big.indexOf(a.name) >= 0); }).forEach(function (n) {
      if (n.km < Math.min(r[0], r[1]) - 0.01 || n.km > Math.max(r[0], r[1]) + 0.01) return;
      var y = gy(n.km), isBig = big.indexOf(n.name) >= 0, showName = isBig || span < 260;
      g.strokeStyle = isBig ? '#cfd6df' : '#ecebe6'; g.beginPath(); g.moveTo(G.L, y); g.lineTo(G.w - G.R, y); g.stroke();
      if (showName && labelFree(y)) { taken.push(y); g.fillStyle = n.len < 650 && !n.dbl ? '#a77c0a' : isBig ? '#1f2a37' : '#5b6573'; g.font = (isBig ? '600 ' : '') + '11px Open Sans, sans-serif'; g.fillText(n.name, G.L - 6, y + 4); }
    });
    // tog, klippet til plottet
    g.save(); g.beginPath(); g.rect(G.L, G.T - 2, G.w - G.L - G.R, G.h - G.T - G.B + 4); g.clip();
    sim.trains.forEach(function (t) {
      if (!t.log.length) return;
      var sel = st.sel === t, pts = [];
      t.log.forEach(function (l) { pts.push([l.arr, l.km]); if (l.dep !== undefined && l.dep > l.arr) pts.push([l.dep, l.km]); });
      g.strokeStyle = COL[ck(t)]; g.globalAlpha = st.sel && !sel ? 0.35 : 1; g.lineWidth = sel ? 2.6 : t.cat === 'exp' ? 1.8 : 1.2;
      g.beginPath(); pts.forEach(function (p, i) { var x = gx(p[0]), y = gy(p[1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke();
      // venting utenfor ruten
      // godstog: dempet strek i togets egen farge, eller skjult
      var fr = t.cat === 'freight';
      if (fr && !st.freightWaits && !sel) { g.globalAlpha = 1; return; }
      g.strokeStyle = fr ? COL.freight : '#c0392b'; g.lineWidth = sel ? 5 : fr ? 2.4 : 3.5; g.globalAlpha = (st.sel && !sel ? 0.35 : 1) * (fr && !sel ? 0.45 : 0.85);
      t.waits.forEach(function (w) { if (w.t1 - w.t0 < 0.3) return; g.beginPath(); g.moveTo(gx(w.t0), gy(w.km)); g.lineTo(gx(w.t1), gy(w.km)); g.stroke(); });
      g.globalAlpha = 1;
      // rutetider for valgt tog
      if (sel && t.cat !== 'freight') {
        g.setLineDash([4, 3]); g.strokeStyle = '#1f2a37'; g.lineWidth = 1; g.beginPath();
        t.calls.forEach(function (c, i) { var x = gx(i === 0 ? c.dep : c.arr), y = gy(c.node.km); if (i) g.lineTo(x, y); else g.moveTo(x, y); if (c.dep > c.arr) g.lineTo(gx(c.dep), y); }); g.stroke(); g.setLineDash([]);
      }
    });
    // sperringer
    st.blocks.forEach(function (b) { var l = I.links[b.link]; g.fillStyle = 'rgba(192,57,43,.15)'; g.fillRect(gx(b.t0), gy(l.a.km), gx(b.t0 + b.dur) - gx(b.t0), gy(l.b.km) - gy(l.a.km)); });
    g.restore();
    drawCursor();
  }
  function drawCursor() {
    if (!G.cur || !G.w) return;
    var g = G.cur.getContext('2d'); g.clearRect(0, 0, G.w, G.h);
    // følg markøren hvis den går ut av vinduet under avspilling; tegn på nytt bare når vinduet faktisk flytter seg
    if (st.playing && st.view && (st.t > st.view.t1 - 10 || st.t < st.view.t0)) {
      var old = st.view, sp0 = old.t1 - old.t0; st.view = { t0: st.t - sp0 * 0.2, t1: st.t + sp0 * 0.8 }; clampView();
      if (Math.abs(st.view.t0 - old.t0) > 0.5) { drawGraph(); return; }
    }
    var x = gx(st.t); if (x < G.L || x > G.w - G.R) return;
    g.strokeStyle = '#c0392b'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, G.T); g.lineTo(x, G.h - G.B); g.stroke();
  }
  function pick(x, y) {
    var best = null, bd = 9;
    sim.trains.forEach(function (t) {
      var pts = []; t.log.forEach(function (l) { pts.push([gx(l.arr), gy(l.km)]); if (l.dep !== undefined) pts.push([gx(l.dep), gy(l.km)]); });
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
        var d = Math.hypot(a[0] + u * dx - x, a[1] + u * dy - y); if (d < bd) { bd = d; best = t; }
      }
    });
    if (best) { select(best.id); var v = view(); st.t = Math.max(0, Math.min(TEND, v.t0 + (x - G.L) / (G.w - G.L - G.R) * (v.t1 - v.t0))); frame(); }
  }
})();
