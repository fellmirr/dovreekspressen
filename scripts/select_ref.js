// Velger referanseruteplanen på samme måte som planen (scripts/select_main.js): blant alle kandidatene fra optimeringene
// (data/conv_R10, conv_R9, conv_R4 og conv_WARM, referansen) velges den med lavest samfunnsøkonomisk kostnad etter samme mål som
// hovedtallet (scripts/npv_sum.js), målt på egne frø (SELECT_SEED0, 300 dager). Skriver referansen i data/r_base.json,
// site/data/sim_tuned.json og variantene som deler hovedreferansen. Kjør før scripts/select_main.js.
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const RM = require('./rs_measure');
const cands = [];
[['conv_R10', /^mainRef_ref_\d+\.json$/], ['conv_R9', /^mainRef_ref_\d+\.json$/], ['conv_R4', /^mainRef_ref_\d+\.json$/], ['conv_WARM', /^ref_ref_\d+\.json$/]].forEach(([d, re]) => {
  const D = path.join(ROOT, 'data', d); if (!fs.existsSync(D)) return;
  fs.readdirSync(D).filter(f => re.test(f)).forEach(f => { const t = JSON.parse(fs.readFileSync(path.join(D, f))).ref; if (t) cands.push({ id: d + '/' + f, t }); });
});
const N = 300, R = RM.measure(cands.map(c => ({ id: c.id, sc: 'ref', t: c.t })), { n: N, seed0: RM.SELECT_SEED0 });
// Samme mål som hovedtallet (scripts/npv_sum.js), som kostnad for referansen alene (mrd. kr i nåverdi, lavest er best):
// forsinkelse for de reisende (3 × tidsverdi), planlagt kjøretid for de reisende på F6, nattog og regiontog, godstogenes
// forsinkelse og planlagte kjøretid, og driftskostnaden for persontogenes planlagte kjøretid. Uten ekspress er modellens del lik for alle.
const NS = require('./npv_sum'), M = require(path.join(ROOT, 'site/model.js')), PW = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pax_weights.json')));
const H = M.DEFAULTS.horizon || 75, fv = NS.pvF(M.GROWTH.value, H), f0 = NS.pvF(0, H), VOT = M.MARKET.vot;
const cost = m => {
  let c = 0; for (const l in m.lines) c += m.lines[l].d / N / 60 * 3 * VOT * (NS.DAYS[l] || 300) * fv;
  const W = { RE10: [PW.cat.re, 300], R70: [PW.cat.R70, 300], R60: [PW.cat.R60, 300] };
  for (const id in m.sched) { const k = id.split(' ')[0], x = m.sched[id] / 60;
    if (W[k]) c += x * (W[k][0] * VOT * fv + NS.OP_HOUR * f0) * W[k][1];
    else if (k === 'F6') c += x * ((PW.ref[id] || PW.cat.f6) * VOT * fv + NS.OP_HOUR * f0) * 365;
    else if (k === 'Godstog') c += x * NS.FREIGHT_HOUR * 300 * fv; }
  return (c + m.freight * NS.FREIGHT_TRAINS / 60 * NS.FREIGHT_HOUR * 300 * fv) / 1e9;
};
const rows = cands.map(c => ({ c, T: cost(R[c.id]), h: R[c.id].hours, stuck: R[c.id].stuck })).filter(r => !r.stuck).sort((a, b) => a.T - b.T);
rows.slice(0, 6).forEach(r => console.log(r.c.id.padEnd(30), 'kostnad', r.T.toFixed(3), 'mrd. kr, forsinkelse t/dag', r.h.toFixed(0)));
const best = rows[0]; console.log('valgt referanse', best.c.id, 'av', cands.length);
const W = (f, refT) => { const p = path.join(ROOT, f); if (!fs.existsSync(p)) return; const o = JSON.parse(fs.readFileSync(p)); o.ref = refT; o.refSource = best.c.id; fs.writeFileSync(p, JSON.stringify(o, null, 1)); };
['data/r_base.json', 'data/r_base_d20.json', 'data/r_meet64.json', 'data/r_dHM.json', 'data/r_dML.json', 'data/r_dHL.json'].forEach(f => W(f, best.c.t));
fs.copyFileSync(path.join(ROOT, 'data/r_base.json'), path.join(ROOT, 'site/data/sim_tuned.json'));
