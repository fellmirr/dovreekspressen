// Screening av sportiltak med faste ruteplaner (de beste fra et forsøk): ett tiltak om gangen, for referansen og planen.
// Vektet etter reisende (data/pax_weights.json). Kjør: node scripts/screen_infra.js <tag> <N> [variantfil] ; parallelt med 4 prosesser.
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const PAX = ['exp', 'f6', 'night', 're', 'reg'];
if (process.argv[2] === '--worker') {
  const S = require(ROOT + '/site/railsim_wasm.js'), D = JSON.parse(fs.readFileSync(ROOT + '/site/data/sim.json')), PW = JSON.parse(fs.readFileSync(ROOT + '/data/pax_weights.json'));
  const pw = (sc, t) => { const m = PW[sc === 'plan' ? 'plan' : 'ref']; if (m[t.id] !== undefined) return m[t.id]; return t.cat === 'reg' ? PW.cat[t.line] || PW.cat.R70 : PW.cat[t.cat] || 0; };
  process.on('message', ({ sc, t, extra, N }) => {
    const o = Object.assign({ scenario: sc, planLoops: sc === 'plan', freightPairs: 7, freightLen: 600, priority: true }, t, t.opts || {}, extra); delete o.opts;
    const tt = S.construct(D, o); const daily = [], cats = {};
    for (let s = 1; s <= N; s++) {
      const r = S.simulate(D, Object.assign({}, o, { timetable: tt, random: {}, seed: 9000 + s })); S.summarize(r); let wn = 0, wp = 0;
      r.trains.forEach(x => { if (x.arrDelay === undefined) return; const ok = x.arrDelay < x.T.punct; const c = cats[x.cat] || (cats[x.cat] = [0, 0]); c[0]++; if (ok) c[1]++; if (PAX.includes(x.cat)) { const w = pw(sc, x); wn += w; if (ok) wp += w; } });
      daily.push(wp / wn);
    }
    process.send({ daily, gap: tt.__gap, cats: Object.fromEntries(Object.entries(cats).map(([k, v]) => [k, v[1] / v[0]])) });
  });
  return;
}
const tag = process.argv[2], N = +(process.argv[3] || 150);
const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag, 'best.json')));
const T = { ref: JSON.parse(fs.readFileSync(best[Object.keys(best).find(k => k.endsWith('|ref'))])).ref, plan: JSON.parse(fs.readFileSync(best[Object.keys(best).find(k => k.endsWith('|plan'))])).plan };
const D = JSON.parse(fs.readFileSync(ROOT + '/site/data/sim.json'));
let variants = process.argv[4] ? JSON.parse(fs.readFileSync(process.argv[4])) : null;
if (!variants) {
  const loops = D.nodes.filter(n => n.kind === 'loop' && !n.dbl);
  variants = [{ name: 'ingen tiltak', extra: {} }];
  loops.forEach(n => variants.push({ name: '+1 spor ' + n.name, extra: { addTrack: [n.name] } }));
  loops.filter(n => n.len < 880 && !D.planLoops.includes(n.name)).forEach(n => variants.push({ name: 'langt spor ' + n.name + ' (' + n.len + ' m)', extra: { extend: [n.name] } }));
}
const base = { realTracks: true };
const jobs = []; variants.forEach((v, i) => ['ref', 'plan'].forEach(sc => jobs.push({ i, sc, extra: Object.assign({}, base, v.extra) })));
const res = {}; let next = 0, done = 0; const t0 = Date.now();
const W = Math.min(+(process.env.WORKERS || 4), jobs.length);
for (let w = 0; w < W; w++) {
  const ch = cp.fork(__filename, ['--worker']); kids.push(ch); let cur;
  const go = () => { if (next >= jobs.length) { ch.kill(); return; } cur = jobs[next++]; ch.send({ sc: cur.sc, t: T[cur.sc], extra: cur.extra, N }); };
  ch.on('message', m => { res[cur.i + '|' + cur.sc] = m; done++; if (done === jobs.length) finish(); else go(); });
  go();
}
const kids = [];
function finish() {
  kids.forEach(k => k.kill());
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const b = { ref: mean(res['0|ref'].daily), plan: mean(res['0|plan'].daily) };
  const rows = variants.map((v, i) => { const r = res[i + '|ref'], p = res[i + '|plan']; const dd = p.daily.map((x, k) => x - r.daily[k]);
    return { name: v.name, extra: v.extra, ref: mean(r.daily), plan: mean(p.daily), diff: mean(dd), dRef: mean(r.daily) - b.ref, dPlan: mean(p.daily) - b.plan, gapRef: r.gap, gapPlan: p.gap, catsPlan: p.cats }; });
  rows.sort((a, b2) => b2.dPlan - a.dPlan);
  const out = path.join(ROOT, 'data/experiments/screen_' + tag + '.json'); fs.writeFileSync(out, JSON.stringify({ N, base, rows }, null, 1));
  const f = x => (x >= 0 ? '+' : '') + (x * 100).toFixed(2);
  console.log('variant'.padEnd(36), 'ref', 'plan', 'plan−ref', 'Δref', 'Δplan');
  rows.forEach(r => console.log(r.name.padEnd(36), (r.ref * 100).toFixed(1), (r.plan * 100).toFixed(1), f(r.diff), f(r.dRef), f(r.dPlan), 'gap', r.gapRef.toFixed(1), r.gapPlan.toFixed(1)));
  console.log('tid', ((Date.now() - t0) / 1000).toFixed(0), 's');
}
