// Samler ruteplanene fra data/conv_AC til data/r_*.json og site/data/sim_tuned_*.json (de faste grepene alltid på).
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_AC/best.json')));
const J = f => JSON.parse(fs.readFileSync(f)), W = (f, o) => fs.writeFileSync(path.join(ROOT, f), JSON.stringify(o, null, 1));
const note = 'Lange kryssingsspor, forkjørsrett og forkjørsrett som faller ved 20 min er alltid med. data/conv_AC, valgt etter vektet forsinkelse per reisende.';
// Trønderbane-variantene: referansen fra data/r_*.json (uendret), planen ny
for (const k of ['hm', 'ma', 'mema', 'cheap']) { const o = J(path.join(ROOT, 'data/r_' + k + '.json')); o.plan = J(b[k + 'Plan|plan']).plan; o.note = note; W('data/r_' + k + '.json', o); }
W('data/r_cheaphm.json', { note, ref: J(b['cheaphmRef|ref']).ref, plan: J(b['cheaphmPlan|plan']).plan });
W('data/r_dHMo.json', { note, plan: J(b['dHMoPlan|plan']).plan });
for (const k of ['none', 'hm', 'ma', 'mema', 'cheap', 'cheaphm']) W('data/r_hl_' + k + '.json', { note, ref: J(b['hl_' + k + 'Ref|ref']).ref, plan: J(b['hl_' + k + 'Plan|plan']).plan });
// simulatoren
const site = { hm: 'sim_tuned_hm.json', ma: 'sim_tuned_ma.json', mema: 'sim_tuned_mema.json', cheap: 'sim_tuned_cheap.json', cheaphm: 'sim_tuned_best.json' };
for (const k in site) fs.copyFileSync(path.join(ROOT, 'data/r_' + k + '.json'), path.join(ROOT, 'site/data', site[k]));
for (const k of ['none', 'hm', 'ma', 'mema', 'cheap', 'cheaphm']) fs.copyFileSync(path.join(ROOT, 'data/r_hl_' + k + '.json'), path.join(ROOT, 'site/data/sim_tuned_hl_' + k + '.json'));
console.log('ferdig');
