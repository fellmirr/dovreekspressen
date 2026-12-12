/* RailSim over WebAssembly: samme API som den tidligere JavaScript-motoren, men simuleringen gjøres av Rust-motoren (railsim-rs),
 * kompilert til railsim.wasm (scripts/build_wasm.sh). Denne fila er bare et tynt lag: den sender valgene som JSON
 * til modulen og bygger resultatet om til de samme objektene som JavaScript-motoren gir (tog, logg, ventinger, infrastruktur).
 *
 *  - Nettleseren: <script src="railsim_wasm.js"> gir window.RailSim. Modulen lastes med fetch; vent på RailSim.ready
 *    før første kall.
 *  - Node: require('./railsim_wasm.js') laster railsim.wasm fra samme mappe synkront og er klar med en gang.
 *
 * Datasettet (sim.json) sendes til modulen én gang per objekt. En konstruert ruteplan ligger i modulen; construct gir et
 * lite objekt som peker på den, og som sendes tilbake som opt.timetable, akkurat som med JavaScript-motoren.
 * position() er ren geometri på loggen og regnes her.
 */
(function (root) {
  'use strict';
  var mod = null, ex = null, gen = 0, dataH = new WeakMap();
  var enc = new TextEncoder(), dec = new TextDecoder();
  var api = { engine: 'wasm', TX: 3, TYPES: null, DELAY: null, ready: null };

  // ---------------------------------------------------------------- modulen
  function setup(instance) {
    ex = instance.exports; gen++; dataH = new WeakMap();
    ex.rs_init();
    var t = JSON.parse(out(ex.rs_types()));
    api.TYPES = t.TYPES; api.DELAY = t.DELAY;
    return api;
  }
  function init(bytesOrModule) { mod = bytesOrModule instanceof WebAssembly.Module ? bytesOrModule : new WebAssembly.Module(bytesOrModule); return setup(new WebAssembly.Instance(mod, {})); }
  function need() { if (!ex) throw new Error('RailSim (wasm) er ikke lastet ennå: vent på RailSim.ready'); }
  function out(n) { return dec.decode(new Uint8Array(ex.memory.buffer, ex.rs_out_ptr(), n)); }
  // kjør f med strengen s i modulens minne; ved feil i Rust (panic) hentes meldingen og modulen startes på nytt
  function withStr(s, f) {
    need();
    var b = enc.encode(s), p = ex.rs_alloc(b.length);
    new Uint8Array(ex.memory.buffer, p, b.length).set(b);
    try { var r = f(p, b.length); ex.rs_free(p, b.length); return r; }
    catch (e) {
      if (!(e instanceof WebAssembly.RuntimeError)) throw e;
      var msg = ''; try { msg = out(ex.rs_err()); } catch (e2) { /* modulen er ødelagt */ }
      setup(new WebAssembly.Instance(mod, {}));
      throw new Error('RailSim (wasm): ' + (msg || e.message));
    }
  }
  function dataHandle(D) {
    need();
    var h = dataH.get(D);
    if (h === undefined) { h = withStr(JSON.stringify(D), function (p, n) { return ex.rs_load_data(p, n); }); dataH.set(D, h); }
    return h;
  }
  // valgene som JSON, uten ruteplanen (den sendes som handle)
  function optJson(opt) { var o = {}; for (var k in opt) if (k !== 'timetable') o[k] = opt[k]; return JSON.stringify(o); }

  // ---------------------------------------------------------------- ruteplaner
  var freeTt = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry(function (x) { if (x.gen === gen && ex) ex.rs_free_tt(x.h); }) : null;
  function construct(D, opt) {
    var dh = dataHandle(D), js = optJson(opt || {});
    var h = withStr(js, function (p, n) { return ex.rs_construct(dh, p, n); });
    var tt = { __gap: ex.rs_tt_gap(h) };
    Object.defineProperty(tt, '__wasm', { value: { h: h, gen: gen, D: D, opt: js }, enumerable: false });
    if (freeTt) freeTt.register(tt, { h: h, gen: gen });
    return tt;
  }
  function ttHandle(tt) {
    if (!tt) return 0;
    var w = tt.__wasm;
    if (!w) throw new Error('RailSim (wasm): opt.timetable må komme fra RailSim.construct i wasm-motoren');
    if (w.gen !== gen) {   // modulen er startet på nytt: konstruer ruteplanen igjen med de samme valgene
      var dh = dataHandle(w.D);
      w.h = withStr(w.opt, function (p, n) { return ex.rs_construct(dh, p, n); }); w.gen = gen;
    }
    return w.h + 1;
  }
  // ruteplanen i samme form som i JavaScript-motoren (stops, pass, planned, refArr, refPass), til sammenligning
  function timetableJSON(tt) { var h = ttHandle(tt) - 1; return h < 0 ? null : JSON.parse(out(ex.rs_tt_json(h))); }

  // ---------------------------------------------------------------- infrastruktur
  function mkInfra(x, D) {
    var plan = D.planLoops || [];
    var nodes = x.nodes.map(function (n, i) {
      var src = D.nodes[i] || {};
      var o = { i: i, name: n.name, km: n.km, len: n.len, baseLen: n.baseLen, tracks: n.tracks, shortTracks: n.shortTracks, shortLen: n.shortLen, kind: n.kind, dbl: n.dbl,
        e14: !!src.e14, assumed: !!src.assumed, plan: plan.indexOf(n.name) >= 0 };   // til visning, rett fra datasettet
      if (n.r >= 0) o.r = n.r;
      return o;
    });
    var res = x.res.map(function (i) { return nodes[i]; });
    var links = x.links.map(function (l) {
      var a = res[l[1]], b = res[l[2]];
      return { k: l[0], a: a, b: b, dbl: l[3], halts: nodes.filter(function (h) { return h.kind === 'halt' && !h.dbl && h.km > a.km && h.km < b.km; }) };
    });
    var byName = {}; nodes.forEach(function (n) { byName[n.name] = n; });
    return { nodes: nodes, res: res, links: links, byName: byName, speeds: D.speeds, dx: D.dx, n: D.speeds.length, totalKm: D.totalKm };
  }
  function buildInfra(D, opt) {
    var dh = dataHandle(D);
    return mkInfra(JSON.parse(withStr(optJson(opt || {}), function (p, n) { return out(ex.rs_build_infra(dh, p, n)); })), D);
  }

  // ---------------------------------------------------------------- simulering
  // extra.internals: ta også med mellomregninger (plannedArr, run, legF, loss, vAt, delay ...), til sammenligning med JavaScript-motoren
  function simulate(D, opt, extra) {
    opt = opt || {};
    var dh = dataHandle(D), th = ttHandle(opt.timetable), full = extra && extra.internals ? 1 : 0;
    var r = JSON.parse(withStr(optJson(opt), function (p, n) { return out(ex.rs_simulate(dh, p, n, th, full)); }));
    var I = mkInfra(r.infra, D), byId = {}, sum = [];
    var trains = r.trains.map(function (x, idx) {
      var calls = x.calls.map(function (c) {
        var o = { node: I.nodes[c[0]], arr: c[1], dep: c[2] };
        if (c[3] !== null) o.dwell = c[3]; if (c[4] !== null) o.relArr = c[4]; if (c[5] !== null) o.relDep = c[5];
        return o;
      });
      var stopAt = {}; calls.forEach(function (c, k) { if (k > 0 && k < calls.length - 1) stopAt[c.node.name] = c; });
      var t = { idx: idx, id: x.id, line: x.line, cat: x.cat, T: api.TYPES[x.tk], len: x.len, prio: x.prio, dir: x.dir, sup: x.sup, state: x.state,
        dep0: x.dep0, arrSched: x.arrSched, calls: calls, seq: x.seq.map(function (k) { return I.res[k]; }), stopAt: stopAt,
        log: x.log.map(function (l) { var o = { k: l[0], km: l[1], arr: l[2] }; if (l[3] !== null) o.dep = l[3]; return o; }),
        waits: x.waits.map(function (w) { var n = I.res[w[0]]; return { node: n.name, km: n.km, t0: w[1], t1: w[2], why: w[3] === null ? undefined : w[3] }; }) };
      if (x.arr !== null) t.arr = x.arr;
      t.plannedMin = x.plannedMin; if (x.arrPub !== null) t.arrPub = x.arrPub;   // grunnrutetid og publisert ankomst
      if (x.arrRef !== undefined) t.arrRef = x.arrRef;
      if (x.refPass !== undefined) t.refPass = x.refPass;
      if (full) ['rngKey', 'plannedArr', 'run', 'legF', 'loss', 'vAt', 'entryDelay', 'delay', 'linkExtra', 'k', 'stopped', 'waitWhy'].forEach(function (k) { t[k] = x[k] === null ? undefined : x[k]; });
      sum.push({ ad: x.arrDelayInf ? Infinity : x.arrDelay, wm: x.waitMin, pe: x.plannedEnd, nt: x.nextTurn, pt: x.prevTurn });
      byId[t.id] = t;
      return t;
    });
    trains.forEach(function (t, i) { var s = sum[i]; if (s.nt) t.nextTurn = byId[s.nt]; if (s.pt) t.prevTurn = byId[s.pt]; });
    var nodeWait = r.nodeWaitPax.map(function (v, i) { return v + r.nodeWaitFr[i]; });
    var S = { infra: I, trains: trains, nodeWait: nodeWait, nodeWaitPax: r.nodeWaitPax, nodeWaitFr: r.nodeWaitFr, stuck: r.stuck, opt: opt };
    Object.defineProperty(S, '__sum', { value: sum, enumerable: false });
    return S;
  }

  // ---------------------------------------------------------------- nøkkeltall
  // Tallene (arrDelay, waitMin) er regnet av summarize i Rust; her legges de på togene og samles per togslag som før.
  function summarize(S) {
    var cats = {}, sum = S.__sum;
    if (!sum) throw new Error('RailSim (wasm): summarize trenger et resultat fra RailSim.simulate');
    var mk = function (k) { return cats[k] || (cats[k] = { n: 0, late: 0, punct: 0, wait: 0, stops: 0, delaySum: 0, runSum: 0, runPlanned: 0 }); };
    S.trains.forEach(function (t, i) {
      var s = sum[i];
      if (t.state !== 'done') {
        if (S.stuck.indexOf(t.id) >= 0) { var u = mk(t.cat); u.n++; u.delaySum += 60; t.arrDelay = Infinity; t.waitMin = 0; }
        return;
      }
      var c = mk(t.cat), delay = s.ad, w = s.wm;
      t.arrDelay = delay; t.waitMin = w;
      c.n++; c.delaySum += Math.max(0, delay); c.wait += w; c.stops += t.waits.length;
      if (delay < t.T.punct) c.punct++;
      c.runSum += t.arr - t.dep0; c.runPlanned += s.pe - t.dep0;
    });
    return cats;
  }

  // Posisjon (km, retning) for et tog på et tidspunkt, fra loggen (samme som før)
  function position(t, time) {
    if (!t.log.length) return null;
    var L = t.log, first = L[0].arr;
    if (time < first) return null;
    if (t.state === 'done' && time > t.arr + 0.5) return null;
    for (var i = 0; i < L.length; i++) {
      var p = L[i], dep = p.dep !== undefined ? p.dep : (i === L.length - 1 ? Infinity : p.arr);
      if (time >= p.arr && time <= dep) return { km: p.km, moving: false, wait: dep - p.arr };
      var nx = L[i + 1];
      if (nx && time > dep && time < nx.arr) return { km: p.km + (nx.km - p.km) * (time - dep) / (nx.arr - dep), moving: true };
    }
    return { km: L[L.length - 1].km, moving: false };
  }

  api.init = init; api.buildInfra = buildInfra; api.construct = construct; api.simulate = simulate; api.summarize = summarize; api.position = position; api.timetableJSON = timetableJSON;

  if (typeof module !== 'undefined' && module.exports) {
    var fs = require('fs'), path = require('path');
    init(fs.readFileSync(path.join(__dirname, 'railsim.wasm')));
    api.ready = Promise.resolve(api);
    module.exports = api;
  } else {
    var src = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || 'railsim_wasm.js';
    var url = new URL('railsim.wasm', new URL(src, typeof location !== 'undefined' ? location.href : undefined)).href;
    api.ready = fetch(url).then(function (r) {
      if (!r.ok) throw new Error('RailSim (wasm): fant ikke ' + url + ' (' + r.status + ')');
      // instantiateStreaming krever Content-Type application/wasm; ellers lastes bytene først
      if (WebAssembly.compileStreaming && /application\/wasm/.test(r.headers.get('Content-Type') || '')) return WebAssembly.compileStreaming(r);
      return r.arrayBuffer().then(function (b) { return WebAssembly.compile(b); });
    }).then(function (m) { mod = m; return WebAssembly.instantiate(m, {}); }).then(setup);
    root.RailSim = api;
  }
})(typeof window !== 'undefined' ? window : this);
