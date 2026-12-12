// Velger ruteplan etter samlet tid per reisende (planlagt ekstra kjøretid + vektet forsinkelse, scripts/delay_metric.js) blant
// kandidatfilene fra optimeringsrundene. Bruk: const sel = require('./select_by_punct'); await sel([{ key, sc, files: [...] }], N) -> { key: { file, ... } }
// Utvalget bruker egne frø (RM.SELECT_SEED0 = 20000 og utover), ikke de samme dagene som sluttmålingene (9000 og utover).
const fs = require('fs');
const RM = require('./rs_measure');
module.exports = (groups, N = 300) => new Promise(res => {
  const jobs = []; groups.forEach(g => g.files.forEach(f => jobs.push({ id: jobs.length, key: g.key, sc: g.sc, f, N })));
  const out = {}, all = [];
  if (!jobs.length) return res(out);
  const r = RM.measure(jobs.map(j => ({ id: j.id, sc: j.sc, t: JSON.parse(fs.readFileSync(j.f))[j.sc] })), { n: N, seed0: RM.SELECT_SEED0 });
  jobs.forEach(j => {
    const R = r[j.id].F, m = { id: j.id, T: R.T, J: R.J, sched: R.sched, mean: R.mean, w: R.punct, gap: r[j.id].gap, stuck: r[j.id].stuck };
    all.push(Object.assign({}, j, m));
    if (m.stuck || r[j.id].shortTurns.length || r[j.id].ttMissing.length) return;
    // valgt etter samlet tid per reisende (planlagt kjøretid + vektet forsinkelse, lavest er best)
    if (!out[j.key] || m.T < out[j.key].T) out[j.key] = { file: j.f, T: m.T, J: m.J, sched: m.sched, mean: m.mean, w: m.w, gap: m.gap, stuck: m.stuck };
  });
  for (const g of groups) if (!out[g.key]) throw Error('Ingen gyldig ruteplan for ' + g.key);
  res(Object.assign(out, { __all: all }));
});
