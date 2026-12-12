// Evaluerer ruteplaner fra et forsøk (data/conv_<tag>/best.json) over N dager og sammenligner planen med referansen.
// Kjør: node scripts/eval_experiment.js <tag> [N]   Referansen hentes fra en variant med «ref», ellers fra site/data/sim_tuned_nosi.json/sim_tuned.json.
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const S = require(ROOT + '/site/railsim_wasm.js'); const D = JSON.parse(fs.readFileSync(ROOT + '/site/data/sim.json'));
const tag = process.argv[2], N = +(process.argv[3] || 500), PAX = ['exp', 'f6', 'night', 're', 'reg'];
const PW = JSON.parse(fs.readFileSync(ROOT + '/data/pax_weights.json'));
// reisende om bord: eget tall per avgang der det finnes, ellers per linje/kategori
const pw = (sc, t) => { const m = PW[sc === 'plan' ? 'plan' : 'ref']; if (m[t.id] !== undefined) return m[t.id]; return t.cat === 'reg' ? PW.cat[t.line] || PW.cat.R70 : PW.cat[t.cat] || 0; };
const best = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tag, 'best.json')));
function run(sc, t) {
  const o = Object.assign({ scenario: sc, planLoops: sc === 'plan', freightPairs: 7, freightLen: 600, priority: true }, t, t.opts || {}); delete o.opts;
  const tt = S.construct(D, o); let pn = 0, pp = 0, wn = 0, wp = 0; const c = {}, daily = [], wdaily = [], per = {};
  for (let s = 1; s <= N; s++) {
    const r = S.simulate(D, Object.assign({}, o, { timetable: tt, random: {}, seed: +(process.env.SEED0 || 9000) + s })); S.summarize(r); let dn = 0, dp = 0, wdn = 0, wdp = 0;
    r.trains.forEach(t => { if (t.arrDelay === undefined) return; const ok = t.arrDelay < t.T.punct; const x = c[t.cat] || (c[t.cat] = { n: 0, p: 0 }); x.n++; if (ok) x.p++;
      const y = per[t.id] || (per[t.id] = { n: 0, p: 0, d: 0 }); y.n++; y.d += Math.max(0, t.arrDelay); if (ok) y.p++;
      if (PAX.includes(t.cat)) { pn++; dn++; if (ok) { pp++; dp++; } const w = pw(sc, t); wn += w; wdn += w; if (ok) { wp += w; wdp += w; } } });
    daily.push(dp / dn); wdaily.push(wdp / wdn);
  }
  const exp = r0 => null;
  return { wpax: wp / wn, wdaily, pax: pp / pn, daily, gap: tt.__gap, cats: Object.fromEntries(Object.entries(c).map(([k, v]) => [k, +(v.p / v.n * 100).toFixed(1)])), per, expDeps: tt.__order ? null : null };
}
// R60 sørover ender på Støren: forsinkelsen der tas med videre ut på Rørosbanen
const r60s = r => { const ks = Object.keys(r.per).filter(id => /^R60 Trondheim S/.test(id)); const n = ks.reduce((a, k) => a + r.per[k].n, 0); return { delay: ks.reduce((a, k) => a + r.per[k].d, 0) / n, punct: ks.reduce((a, k) => a + r.per[k].p, 0) / n }; };
const load = f => JSON.parse(fs.readFileSync(f));
// hver plan sammenlignes med referansen fra samme variant, ellers med hovedreferansen (base|ref eller data/r_base.json)
const refCache = {};
const refFor = k => { const v = k.split('|')[0]; const f = best[v + '|ref'] || best['base|ref'] || 'data/r_base.json'; return refCache[f] || (refCache[f] = Object.assign(run('ref', load(f).ref), { key: f })); };
const refKey = Object.keys(best).find(k => k.endsWith('|ref')) || 'base|ref';
const ref = refFor(refKey);
console.log('R60 sørover fra Støren, referanse: snitt', r60s(ref).delay.toFixed(1), 'min,', (r60s(ref).punct * 100).toFixed(0), '% i rute');
console.log('referanse', refKey, 'vektet', (ref.wpax * 100).toFixed(1), 'tog', (ref.pax * 100).toFixed(1), JSON.stringify(ref.cats), 'gap', ref.gap.toFixed(1));
const out = { N, ref: { wpax: ref.wpax, key: refKey, pax: ref.pax, cats: ref.cats, gap: ref.gap }, plans: {} };
for (const k of Object.keys(best).filter(k => k.endsWith('|plan'))) {
  const t = load(best[k]).plan, r = run('plan', t), ref = refFor(k);
  console.log('  ' + k + ': referanse', path.basename(ref.key), 'vektet', (ref.wpax * 100).toFixed(1));
  const dd = r.daily.map((x, i) => x - ref.daily[i]), m = dd.reduce((a, b) => a + b, 0) / N, sd = Math.sqrt(dd.reduce((a, b) => a + (b - m) ** 2, 0) / (N - 1) / N);
  const wm = r.wdaily.map((x, i) => x - ref.wdaily[i]).reduce((a, b) => a + b, 0) / N;
  console.log('   vektet etter reisende', (r.wpax * 100).toFixed(1), (wm >= 0 ? '+' : '') + (wm * 100).toFixed(2));
  const ex = Object.fromEntries(Object.entries(t.shift).filter(([id]) => /^Ekspress/.test(id)));
  console.log(k.padEnd(12), (r.pax * 100).toFixed(1), (m >= 0 ? '+' : '') + (m * 100).toFixed(2), '±', (1.96 * sd * 100).toFixed(2), JSON.stringify(r.cats), 'gap', r.gap.toFixed(1));
  console.log('   ekspress flyttet', JSON.stringify(ex), 'reg', JSON.stringify(t.reg));
  const losers = ['F6 Oslo S 14:02', 'F6 Trondheim S 15:27', 'R60 Støren 17:27', 'R60 Støren 21:26'].map(id => id + ' ' + (r.per[id] ? Math.round(r.per[id].p / r.per[id].n * 100) : '–') + ' % (ref ' + (ref.per[id] ? Math.round(ref.per[id].p / ref.per[id].n * 100) : '–') + ')');
  console.log('   ', losers.join(', '));
  console.log('    R60 sørover fra Støren: snitt', r60s(r).delay.toFixed(1), 'min,', (r60s(r).punct * 100).toFixed(0), '% i rute');
  out.plans[k] = { wpax: r.wpax, wdiff: wm, r60south: r60s(r), pax: r.pax, diff: m, ci95: 1.96 * sd, cats: r.cats, gap: r.gap, expShift: ex, reg: t.reg };
}
fs.writeFileSync(path.join(ROOT, 'data/conv_' + tag, 'eval.json'), JSON.stringify(out, null, 1));
