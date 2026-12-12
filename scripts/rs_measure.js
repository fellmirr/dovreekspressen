// Måling over mange dager i Rust-motoren (railsim measure), med samme mål som scripts/delay_metric.js.
// Gir bitlike tall som JavaScript-målingen (sjekket mot S.simulate + delay_metric.addDay), men mange ganger raskere og parallelt.
// Bruk: const RM = require('./rs_measure'); const r = RM.measure([{ id, sc, t, extra }], { n: 500 });
//   t: ruteplanfila for scenarioet (som JSON.parse(fs.readFileSync(f))[sc]), extra: valg som legges oppå.
//   r[id] = { F: delay_metric.finish(acc), acc, hours (persontimer forsinkelse per dag), freight (snitt min per godstog),
//             lines (per linje: w, d, ok vektet; n turer; hist i hele minutter, antall turer; okPub/nPub: turer i rute mot publisert
//             ankomst, uvektet), sched (planlagt kjøretid per tog), gap, stuck (fastlåste tog i alt), stuckDays (per dag),
//             ttMissing (tog som mangler i den konstruerte ruteplanen), shortTurns ([inn, ut, min] ekspressvendinger under 20 min) }
// Frø: seed0 + 1 ... seed0 + n. Standard 9000 brukes til sluttmålingene (sim_weighted, explore_*, eval). Utvalget av ruteplan
// (select_by_punct.js) bruker en egen serie (SELECT_SEED0 = 20000), så valget og sluttmålingen ikke bruker de samme dagene.
// Optimeringen i Rust bruker frø 301–316 (--seeds 16), kalibreringen 501 og utover, distgrid 1000–1199.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.join(__dirname, '..'), RS = path.join(ROOT, 'railsim-rs'), BIN = process.env.RAILSIM_BIN || path.join(RS, 'target/release/railsim');
const DM = require('./delay_metric');
function opts(sc, t, extra) {
  const o = Object.assign({ scenario: sc, planLoops: sc === 'plan', freightPairs: 7, freightLen: 600, priority: true }, t || {}, (t && t.opts) || {}, extra || {});
  delete o.opts; return o;
}
const EVAL_SEED0 = 9000, SELECT_SEED0 = 20000;
function measure(cases, { n = 500, seed0 = EVAL_SEED0 } = {}) {
  if (!cases.length) return {};
  const tag = process.pid + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  const inF = path.join(os.tmpdir(), 'rsm_in_' + tag + '.json'), outF = path.join(os.tmpdir(), 'rsm_out_' + tag + '.json');
  fs.writeFileSync(inF, JSON.stringify(cases.map(c => ({ id: String(c.id), opts: c.opts || opts(c.sc, c.t, c.extra) }))));
  cp.execFileSync(BIN, ['measure', '--in', inF, '--out', outF, '--n', String(n), '--seed0', String(seed0)], { cwd: RS, stdio: ['ignore', 'ignore', 'inherit'], maxBuffer: 1 << 26 });
  const res = JSON.parse(fs.readFileSync(outF)); fs.unlinkSync(inF); fs.unlinkSync(outF);
  const out = {};
  res.forEach(r => { const A = r.acc; out[r.id] = { F: DM.finish(A), acc: A, hours: A.d / n / 60, freight: r.freight.n ? r.freight.sum / r.freight.n : 0, lines: r.lines, sched: r.sched, gap: r.gap, stuck: r.stuck, stuckDays: r.stuckDays, ttMissing: r.ttMissing, shortTurns: r.shortTurns }; });
  return out;
}
module.exports = { measure, opts, EVAL_SEED0, SELECT_SEED0 };
