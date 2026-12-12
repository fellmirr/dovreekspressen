// Samler ruteplanene fra data/conv_R10 (hovedoppsettet: godsstrategiens grunnalternativ i begge, møtetid 0, ingen ekstra spor
// for ekspressen) til data/r_*.json og site/data/sim_tuned_*.json.
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const b = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/conv_R10/best.json')));
const J = f => JSON.parse(fs.readFileSync(path.resolve(ROOT, f))), W = (f, o) => fs.writeFileSync(path.join(ROOT, f), JSON.stringify(o, null, 1));
const note = 'Godsstrategiens grunnalternativ i referansen og planen, møtetid 0, ingen ekstra kryssingsspor, forkjørsrett (ekspressen slipper RE10 når den er forsinket), to ordinære F6-dagavganger per retning. data/conv_R10 (mål vektet etter reisende); hovedplanen valgt med scripts/select_main.js.';
const R = k => J(b[k + 'Ref|ref']).ref, P = k => J(b[k + 'Plan|plan']).plan;
W('site/data/sim_tuned.json', { note, ref: R('main'), plan: P('main') });
W('data/r_base_d20.json', { note, ref: R('main'), plan: P('d20') });
W('data/r_meet64.json', { note, ref: R('main'), plan: P('meet64') });
for (const k of ['dHM', 'dML', 'dHL']) W('data/r_' + k + '.json', { note, ref: R('main'), plan: P(k) });
for (const k of ['ertms', 'noGods']) W('data/r_' + k + '.json', { note, ref: R(k), plan: P(k) });
for (const k of ['hm', 'ma', 'mema', 'cheap', 'cheaphm']) {
  const name = k === 'cheaphm' ? 'best' : k;
  W('site/data/sim_tuned_' + name + '.json', { note, ref: R(k), plan: P(k) });
}
for (const k of ['none', 'hm', 'ma', 'mema', 'cheap', 'cheaphm']) {
  W('site/data/sim_tuned_hl_' + k + '.json', { note, ref: R('hl_' + k), plan: P('hl_' + k) });
}
