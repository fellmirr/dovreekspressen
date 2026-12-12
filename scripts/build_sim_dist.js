// Forhåndsutregner fordelingene i trafikksimulatoren («Fordeling over mange dager») for alle kombinasjoner av av/på-valgene og dag i Oslo.
// Oppsettet bygges som baseOpts/pickTuned i site/sim.js. Regnes med railsim-rs (distgrid), 200 dager, frø 1000 + i som i simulatoren.
// Skriver site/data/sim_dist.json. Kjør: node scripts/build_sim_dist.js [N]
const fs = require('fs'), path = require('path'), cp = require('child_process'); const ROOT = path.join(__dirname, '..');
const N = +(process.argv[2] || 200);
const L = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data', f)));
const TS = { base: L('sim_tuned.json'), hm: L('sim_tuned_hm.json'), best: L('sim_tuned_best.json'), cheap: L('sim_tuned_cheap.json'), ma: L('sim_tuned_ma.json'), mema: L('sim_tuned_mema.json') };
['none', 'hm', 'ma', 'mema', 'cheap', 'cheaphm'].forEach(k => { TS['hl_' + k] = L('sim_tuned_hl_' + k + '.json'); });
const TODAY = L('sim_tuned_today.json').today;
const TRP = ['Støren', 'Hovin', 'Lundamo', 'Ler', 'Søberg', 'Melhus', 'Nypan', 'Heimdal', 'Selsbakk'];
const OSLO = { normal: {}, good: { pOslo: 0.2, mOslo: 3, osloLink: 0.5 }, bad: { pOslo: 0.95, mOslo: 12, osloLink: 3 } };
const pick = s => { const n = s.dbT && s.dbMa ? 'mema' : s.dbMa ? 'ma' : s.trp && s.dbT ? 'best' : s.trp ? 'cheap' : s.dbT ? 'hm' : 'base'; return TS[s.dbH ? 'hl_' + ({ base: 'none', best: 'cheaphm' }[n] || n) : n]; };
// infrastruktur og ekspressens rutetid følger ruteplanen som er valgt for valgene (godsstrategien, dobbeltspor, møtetid); ERTMS legges oppå
const infra = o => { const x = Object.assign({}, o || {}); delete x.perturb; delete x.perturbSmall; return x; }
// alle valgte tiltak, som withAll i site/sim.js: med Heimdal–Marienborg og samtidig innkjøring legges pakken oppå ruteplanen for dobbeltsporet
const TRP_EXTEND = ['Lundamo', 'Hovin', 'Nypan'];
const withAll = (o, s) => { if (!s.trp || (o.simEntry && o.simEntry.length)) return o; const x = Object.assign({}, o);
  x.extend = (x.extend || []).concat(TRP_EXTEND.filter(n => !(x.extend || []).includes(n))); x.simEntry = TRP.slice(); return x; };
function baseOpts(s, scen) {
  const T = pick(s);
  if (scen === 'today') return { scenario: 'today', freightPairs: 7, freightLen: 600, priority: s.priority, reg: {}, shift: TODAY.shift, simEntry: [], extend: [], dbl: [] };
  return Object.assign({ scenario: scen, freightPairs: 7, freightLen: 600, planLoops: false, priority: s.priority }, withAll(infra(T[scen].opts), s),
    { reg: Object.assign({}, T[scen].reg), shift: T[scen].shift || {}, ertms: !!s.ertms });
}
// nøkkel som simulatoren også lager (dkey i site/sim.js)
const KEYS = ['dbT', 'dbMa', 'trp', 'dbH', 'ertms'];
const dkey = (pair, s) => [pair].concat(KEYS.map(k => s[k] ? 1 : 0), s.oslo).join('|');
const scen = {}, cfg = {}, list = [];
const sid = o => { const k = JSON.stringify(o); if (!scen[k]) { scen[k] = 's' + list.length; list.push({ id: scen[k], opts: o }); } return scen[k]; };
for (let m = 0; m < 1 << KEYS.length; m++) for (const oslo of ['normal', 'good', 'bad']) {
  const s = { oslo, priority: true }; KEYS.forEach((k, i) => { s[k] = !!(m & 1 << i); });   // de faste grepene alltid på
  for (const pair of [['today', 'ref'], ['ref', 'plan']]) {
    const ids = pair.map(p => sid(Object.assign(baseOpts(s, p), { random: Object.assign({}, OSLO[oslo]) })));
    cfg[dkey(pair.join('-'), s)] = ids;
  }
}
const tmp = path.join(ROOT, 'railsim-rs/target/distgrid_in.json'), outp = path.join(ROOT, 'railsim-rs/target/distgrid_out.json');
fs.writeFileSync(tmp, JSON.stringify(list));
console.log(Object.keys(cfg).length, 'kombinasjoner,', list.length, 'ulike scenarier');
cp.execFileSync(path.join(ROOT, 'railsim-rs/target/release/railsim'), ['distgrid', '--in', tmp, '--out', outp, '--n', String(N)], { cwd: path.join(ROOT, 'railsim-rs'), stdio: 'inherit' });
const res = JSON.parse(fs.readFileSync(outp)), S = {};
res.forEach(r => { S[r.id] = { w: +r.w.toFixed(1), d: +r.d.toFixed(1), j: +r.j.toFixed(1), ok: +r.ok.toFixed(1), hist: r.hist }; });
fs.writeFileSync(path.join(ROOT, 'site/data/sim_dist.json'), JSON.stringify({ N, note: 'Generert av scripts/build_sim_dist.js (railsim-rs distgrid).', scen: S, cfg }));
console.log('skrev site/data/sim_dist.json', (fs.statSync(path.join(ROOT, 'site/data/sim_dist.json')).size / 1e6).toFixed(1), 'MB');
