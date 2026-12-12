// Punktlighet vektet etter reisende for rapporten: referansen, planen og alternativene, 500 parvise dager.
// Skriver data/sim_weighted.json. Kjør: node scripts/sim_weighted.js [N]
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const N = +(process.argv[2] || 500);
const jobs = [
  { key: 'today', f: 'site/data/sim_tuned_today.json', sc: 'today', label: 'I dag' },
  { key: 'ref', f: 'site/data/sim_tuned.json', sc: 'ref', label: 'Referansen' },
  { key: 'plan', f: 'site/data/sim_tuned.json', sc: 'plan', label: 'Planen' },
  { key: 'd20', f: 'data/r_base_d20.json', sc: 'plan', label: 'Planen med forkjørsrett som faller ved 20 min' },
  { key: 'meet64', f: 'data/r_meet64.json', sc: 'plan', label: 'Planen med 6,4 min til møter i ruteplanen' },
  { key: 'dHM', f: 'data/r_dHM.json', sc: 'plan', label: 'Dobbeltspor Hamar–Moelv (30 km)' },
  { key: 'dML', f: 'data/r_dML.json', sc: 'plan', label: 'Dobbeltspor Moelv–Lillehammer (28 km)' },
  { key: 'dHL', f: 'data/r_dHL.json', sc: 'plan', label: 'Dobbeltspor Hamar–Lillehammer (58 km)' },
  // ERTMS og uten godsstrategiens grunnalternativ: egen referanse med samme forutsetning
  { key: 'ertmsRef', f: 'data/r_ertms.json', sc: 'ref', label: 'ERTMS Oslo S–Hamar og Støren–Trondheim' },
  { key: 'ertmsPlan', f: 'data/r_ertms.json', sc: 'plan', label: 'ERTMS Oslo S–Hamar og Støren–Trondheim' },
  { key: 'noGodsRef', f: 'data/r_noGods.json', sc: 'ref', label: 'Uten godsstrategiens grunnalternativ' },
  { key: 'noGodsPlan', f: 'data/r_noGods.json', sc: 'plan', label: 'Uten godsstrategiens grunnalternativ' },
  // Trønderbanen: referanse og plan med samme spor
  { key: 'hmRef', f: 'site/data/sim_tuned_hm.json', sc: 'ref', label: 'Melhus–Heimdal (9,7 km)' },
  { key: 'hmPlan', f: 'site/data/sim_tuned_hm.json', sc: 'plan', label: 'Melhus–Heimdal (9,7 km)' },
  { key: 'maRef', f: 'site/data/sim_tuned_ma.json', sc: 'ref', label: 'Heimdal–Marienborg (8,6 km)' },
  { key: 'maPlan', f: 'site/data/sim_tuned_ma.json', sc: 'plan', label: 'Heimdal–Marienborg (8,6 km)' },
  { key: 'memaRef', f: 'site/data/sim_tuned_mema.json', sc: 'ref', label: 'Melhus–Marienborg (18,3 km)' },
  { key: 'memaPlan', f: 'site/data/sim_tuned_mema.json', sc: 'plan', label: 'Melhus–Marienborg (18,3 km)' },
  { key: 'cheapRef', f: 'site/data/sim_tuned_cheap.json', sc: 'ref', label: 'Samtidig innkjøring Støren–Heimdal, lange spor Lundamo, Hovin, Nypan' },
  { key: 'cheapPlan', f: 'site/data/sim_tuned_cheap.json', sc: 'plan', label: 'Samtidig innkjøring Støren–Heimdal, lange spor Lundamo, Hovin, Nypan' },
].map(j => Object.assign(j, { f: path.isAbsolute(j.f) ? j.f : path.join(ROOT, j.f), N }));
const RM = require('./rs_measure'), res = {};
const R = RM.measure(jobs.map(j => {
  const t = JSON.parse(fs.readFileSync(j.f));
  return { id: j.key, opts: j.sc === 'today' ? { scenario: 'today', freightPairs: 7, freightLen: 600, shift: t.today.shift } : RM.opts(j.sc, t[j.sc]) };
}), { n: N });
jobs.forEach(j => { const x = R[j.key];
  res[j.key] = { key: j.key, stuck: x.stuck, stuckDays: x.stuckDays.filter(Boolean).length, gap: x.gap, R: x.F, freight: x.freight, sched: x.sched, lines: Object.fromEntries(Object.entries(x.lines).map(([k, v]) => [k, { pax: v.w / N, trips: v.n / N, publishedPunct: v.nPub ? v.okPub / v.nPub : null, mean: v.d / v.w, punct: v.ok / v.w, hist: v.hist }])) }; });
finish();
function finish() {
  const M = require('./delay_metric'), ref = res.ref.R;
  const out = { N, note: 'Generert av scripts/sim_weighted.js. Forsinkelse per reisende ved ankomst (min), vektet etter reisende om bord (site/data/pax_weights.json). J er vektet forsinkelse d + d²/60. exceed[m] er andel reisende forsinket minst m min. Forskjeller er mot referansen (eller egen referanse for Trønderbane-variantene), parvise dager, 95 % intervall.', rows: {} };
  const own = { hmPlan: 'hmRef', maPlan: 'maRef', memaPlan: 'memaRef', cheapPlan: 'cheapRef', ertmsPlan: 'ertmsRef', noGodsPlan: 'noGodsRef' };
  jobs.forEach(j => { const r = res[j.key].R, base = res[own[j.key] || 'ref'].R;
    const row = { label: j.label, sc: j.sc, mean: r.mean, J: r.J, punct: r.punct, p50: r.p50, p90: r.p90, p99: r.p99, over15: r.over15, exceed: r.exceed, stuck: res[j.key].stuck, stuckDays: res[j.key].stuckDays, gap: res[j.key].gap, lines: res[j.key].lines, freight: res[j.key].freight, sched: res[j.key].sched };
    if (j.key !== 'today' && j.key !== 'ref' && !/Ref$/.test(j.key)) { row.dMean = M.pairDiff(base, r, 'd'); row.dJ = M.pairDiff(base, r, 'j'); row.dPunct = M.pairDiff(base, r, 'ok'); row.vsRef = own[j.key] ? { dMean: M.pairDiff(ref, r, 'd').mean, dPunct: M.pairDiff(ref, r, 'ok').mean } : null; }
    out.rows[j.key] = row;
    console.log(j.key.padEnd(10), 'snitt', r.mean.toFixed(2), 'J', r.J.toFixed(2), 'p90', r.p90, '>15', (r.over15 * 100).toFixed(1) + '%', 'i rute', (r.punct * 100).toFixed(1), row.dMean ? 'Δsnitt ' + row.dMean.mean.toFixed(2) + ' ΔJ ' + row.dJ.mean.toFixed(2) : '');
  });
  fs.writeFileSync(process.env.SW_OUT || path.join(ROOT, 'data/sim_weighted.json'), JSON.stringify(out, null, 1));
}
