// Tilfellene som Rust-motoren og wasm-modulen sammenlignes med JavaScript-motoren på (verify_rust.js, verify_wasm.js).
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
// fast kopi av ruteplanen fasiten (data/verify_golden.json) ble laget med, så testen ikke endres når site/data/sim_tuned.json lages på nytt
const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/verify_tuned.json')));
const TR = ['Støren', 'Hovin', 'Lundamo', 'Ler', 'Søberg', 'Melhus', 'Nypan', 'Heimdal', 'Selsbakk'];
const base = (sc, x) => Object.assign({ scenario: sc, planLoops: sc === 'plan', freightPairs: 7, freightLen: 600, priority: true }, sc === 'today' ? {} : { reg: T[sc].reg, shift: T[sc].shift }, x || {});
const cases = module.exports = [
  ['i dag', base('today'), false], ['ref', base('ref'), false], ['plan', base('plan'), false],
  ['plan konstruert', base('plan'), true], ['ref konstruert', base('ref'), true],
  ['plan konstruert, tilfeldig frø 3', base('plan', { random: {}, seed: 3 }), true],
  ['ref konstruert, tilfeldig frø 9001', base('ref', { random: {}, seed: 9001 }), true],
  ['plan HM, frø 5', base('plan', { dbl: [['Melhus', 'Heimdal']], random: {}, seed: 5 }), true],
  ['plan billig pakke, frø 7', base('plan', { simEntry: TR, extend: ['Lundamo', 'Hovin', 'Nypan'], random: {}, seed: 7 }), true],
  ['plan 5:30, frø 11', base('plan', { expTime: 330, random: {}, seed: 11 }), true],
  ['plan hendelse og sperring', base('plan', { events: [{ id: 'Ekspress Oslo S 06:08', delay: 20 }], blocks: [{ link: 30, t0: 700, dur: 60 }] }), false],
  ['plan dårlig Oslo, frø 2', base('plan', { random: { pOslo: 0.95, mOslo: 12, osloLink: 3 }, seed: 2 }), true],
  ['plan F6 7 timer, frø 4', base('plan', { f6Time: 420, random: {}, seed: 4 }), true],
  ['plan uten forkjørsrett, buffer', base('plan', { priority: false, addDwell: { exp: { Hamar: 4, 'Dombås': 4 } } }), true],
  ['plan R70 foran R60, frø 6', base('plan', { prioR70: true, planSimEntry: false, random: {}, seed: 6 }), true],
  ['ref R70 foran R60, frø 8', base('ref', { prioR70: true, random: {}, seed: 8 }), true],
  ['plan R70 én i timen, Støren annenhver, frø 12', base('plan', { regExtra: false, storenEvery: 2, random: {}, seed: 12 }), true],
  ['ref R70 én i timen, frø 13', base('ref', { regExtra: false, random: {}, seed: 13 }), true],
  ['plan F6 slipper sen ekspress, frø 17', base('plan', { f6Drop: 5, random: {}, seed: 17 }), true],
  ['plan gamle spor, samtidig innkjør, frø 18', base('plan', { realTracks: false, planSimEntry: true, random: {}, seed: 18 }), true],
  ['plan F6 foran regiontog, andre spor og avganger, frø 19', base('plan', { prioF6: true, planLoopsAt: ['Otta', 'Hjerkinn', 'Oppdal'], keepF6: ['F6 Oslo S 10:02', 'F6 Oslo S 14:02', 'F6 Oslo S 18:02', 'F6 Trondheim S 09:52', 'F6 Trondheim S 13:06', 'F6 Trondheim S 15:27'], random: {}, seed: 19 }), true],
  ['plan RE10 flyttet enkeltvis, frø 20', base('plan', { reg: { reN: 7, reS: 25, regN: 8, regS: 45 }, shift: { 'RE10 Oslo S 08:07': 4, 'RE10 Lillehammer 10:25': -3, 'R70 Støren 09:53': 5 }, random: {}, seed: 20 }), true],
  ['plan RE10 og R70 venter ikke på sen ekspress, frø 21', base('plan', { expYield: { re: 0, reg: 5 }, prioDrop: 20, random: {}, seed: 21 }), true],
  ['plan ekspressen skjermet gjennom Oslo, frø 22', base('plan', { expShield: true, random: {}, seed: 22 }), true],
  ['plan RE10 luft på Hamar, frø 23', base('plan', { addDwell: { re: { Hamar: 2 } }, random: {}, seed: 23 }), true],
  ['plan to godstogpar over Rørosbanen, frø 24', base('plan', { rorosFreight: 2, random: {}, seed: 24 }), true],
  ['plan RE10 snur på Hamar nær ekspressen, frø 25', base('plan', { reCutNear: 20, random: {}, seed: 25 }), true],
  ['plan godstog Heimdal (gammelt), frø 26', base('plan', { freightTrd: 0, random: {}, seed: 26 }), true],
  ['plan godstog over Røros og til Trondheim S, frø 27', base('plan', { rorosFreight: 5, random: {}, seed: 27 }), true],
  ['plan R60 i R70-mønsteret, frø 28', base('plan', { r60Slot: true, reg: { reN: 7, reS: 25, regN: 8, regS: 45 }, random: {}, seed: 28 }), true],
  ['plan ekte spor, frø 14', base('plan', { realTracks: true, random: {}, seed: 14 }), true],
  ['ref ekte spor og ekstra spor, frø 15', base('ref', { realTracks: true, addTrack: ['Berkåk', 'Hovin'], random: {}, seed: 15 }), true],
  ['plan ekte spor, ekstra spor, frø 16', base('plan', { realTracks: true, addTrack: ['Ulsberg', 'Lundamo'], extend: ['Kongsvoll'], random: {}, seed: 16 }), true],
  ['ref godsstrategien med nytt spor, frø 17', base('ref', { extend: ['Øyer', 'Vinstra', 'Fokstua', 'Kongsvoll', 'Ulsberg', 'Berkåk', 'Soknedal'], newLoops: ['Drivstua–Oppdal'], random: {}, seed: 17 }), true],
  ['plan godsstrategien og to nye spor, frø 18', base('plan', { extend: ['Øyer', 'Vinstra', 'Fokstua', 'Kongsvoll', 'Ulsberg', 'Berkåk', 'Soknedal'], newLoops: ['Drivstua–Oppdal', 'Dombås–Fokstua', 'Sel–Brennhaug'], random: {}, seed: 18 }), true],
  ['ref med ERTMS, frø 19', base('ref', { ertms: true, random: {}, seed: 19 }), true],
  ['plan med ERTMS, frø 20', base('plan', { ertms: true, random: {}, seed: 20 }), true],
];
