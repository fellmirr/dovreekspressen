// Sammenligner valgte ruteplaner fra to forsøk over N dager (frø 9000+i), med T og J fra delay_metric.js og parvis forskjell per dag.
// Kjør: node scripts/r2a_eval.js <tagA> <tagB> [N]   (leser data/conv_<tag>/best.json; skriver data/conv_<tagB>/cmp_<tagA>.json)
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
if (process.argv[2] === '--worker') {
  const S = require(ROOT + '/site/railsim_wasm.js'), D = JSON.parse(fs.readFileSync(ROOT + '/site/data/sim.json')), PW = JSON.parse(fs.readFileSync(ROOT + '/data/pax_weights.json'));
  const M = require('./delay_metric'), pw = M.weightFn(PW);
  process.on('message', ({ f, sc, N, id }) => {
    const t = JSON.parse(fs.readFileSync(f))[sc]; const o = Object.assign({ scenario: sc, planLoops: sc === 'plan', freightPairs: 7, freightLen: 600, priority: true }, t, t.opts || {}); delete o.opts;
    const tt = S.construct(D, o), A = M.acc(), Td = [];
    for (let s = 1; s <= N; s++) {
      const r = S.simulate(D, Object.assign({}, o, { timetable: tt, random: {}, seed: +(process.env.SEED0 || 9000) + s })); S.summarize(r);
      const s0 = A.s, w0 = A.w; M.addDay(A, r.trains, sc, pw); const dw = A.w - w0; Td.push((A.s - s0) / dw + A.days[A.days.length - 1].j);
    }
    const R = M.finish(A);
    process.send({ id, T: R.T, J: R.J, sched: R.sched, punct: R.punct, gap: tt.__gap, Td, jd: A.days.map(x => x.j) });
  });
} else {
  const [ta, tb] = [process.argv[2], process.argv[3]], N = +(process.argv[4] || 500);
  const ba = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + ta, 'best.json'))), bb = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_' + tb, 'best.json')));
  const keys = Object.keys(ba).filter(k => bb[k]);
  const jobs = []; keys.forEach(k => [[ta, ba[k]], [tb, bb[k]]].forEach(([tag, f]) => jobs.push({ id: jobs.length, k, tag, f, sc: k.split('|')[1], N })));
  const res = {}; let i = 0, d = 0; const kids = [], NW = +(process.env.NWORK || 3);
  for (let w = 0; w < Math.min(NW, jobs.length); w++) {
    const ch = cp.fork(__filename, ['--worker']); kids.push(ch);
    const go = () => { if (i < jobs.length) ch.send(jobs[i++]); };
    ch.on('message', m => { res[m.id] = m; if (++d === jobs.length) { kids.forEach(k => k.kill()); done(); } else go(); });
    go();
  }
  function done() {
    const out = {};
    const pd = (a, b) => { const dd = b.map((x, i) => x - a[i]), n = dd.length, m = dd.reduce((s, x) => s + x, 0) / n; const sd = Math.sqrt(dd.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1) / n); return { mean: m, ci95: 1.96 * sd }; };
    keys.forEach(k => {
      const a = jobs.find(j => j.k === k && j.tag === ta), b = jobs.find(j => j.k === k && j.tag === tb), ra = res[a.id], rb = res[b.id];
      const dT = pd(ra.Td, rb.Td), dJ = pd(ra.jd, rb.jd);
      out[k] = { [ta]: { file: path.basename(a.f), T: ra.T, J: ra.J, sched: ra.sched, punct: ra.punct, gap: ra.gap }, [tb]: { file: path.basename(b.f), T: rb.T, J: rb.J, sched: rb.sched, punct: rb.punct, gap: rb.gap }, dT, dJ };
      console.log(`${k.padEnd(16)} ${ta}: T ${ra.T.toFixed(3)} J ${ra.J.toFixed(3)} | ${tb}: T ${rb.T.toFixed(3)} J ${rb.J.toFixed(3)} | dT ${dT.mean.toFixed(3)} ± ${dT.ci95.toFixed(3)} dJ ${dJ.mean.toFixed(3)} ± ${dJ.ci95.toFixed(3)}`);
    });
    fs.writeFileSync(path.join(ROOT, 'data/conv_' + tb, 'cmp_' + ta + (process.env.SEED0 ? '_s' + process.env.SEED0 : '') + '.json'), JSON.stringify(out, null, 1));
  }
}
