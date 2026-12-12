// F6-straffen i økonomien (ordPenalty i site/model.js) fra trafikksimuleringen: snittet av planlagt kjøretid for de fire
// beholdte ordinære F6-dagavgangene i hovedruteplanen, planen minus referansen. Nattogene er ikke med.
// Verdien kan være negativ hvis F6 blir raskere med planen; da gir den en gevinst i modellen.
// Planlagt kjøretid (sched) avhenger ikke av de tilfeldige forstyrrelsene, så få dager holder.
// Kjør: node scripts/f6_penalty.js [--dry] [--days N] [--file site/data/sim_tuned.json] [--model site/model.js] [--out data/experiments/f6_penalty.json]
//   --dry: skriv bare ut, ikke endre filene. Uten --dry skrives ordPenalty i model.js og detaljene per avgang i --out (brukes av rapporten).
const fs = require('fs'), path = require('path'); const ROOT = path.join(__dirname, '..');
const RM = require('./rs_measure');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DRY = process.argv.includes('--dry'), DAYS = +arg('--days', 3);
const FILE = path.resolve(ROOT, arg('--file', 'site/data/sim_tuned.json')), MODEL = path.resolve(ROOT, arg('--model', 'site/model.js'));
const OUT = path.resolve(ROOT, arg('--out', 'data/experiments/f6_penalty.json'));
const NIGHT = ['F6 Oslo S 22:50', 'F6 Trondheim S 23:17'];
const R0 = JSON.parse(fs.readFileSync(FILE));
const R = RM.measure([{ id: 'ref', sc: 'ref', t: R0.ref }, { id: 'plan', sc: 'plan', t: R0.plan }], { n: DAYS });
const kept = Object.keys(R.ref.sched).filter(id => /^F6 /.test(id) && !NIGHT.includes(id) && R.plan.sched[id] !== undefined).sort();
if (kept.length !== 4) console.warn(`ADVARSEL: fant ${kept.length} beholdte F6-dagavganger, ventet 4: ${kept.join(', ')}`);
if (!kept.length) { console.error('Ingen F6-avganger å sammenligne.'); process.exit(1); }
const rows = kept.map(id => ({ id, ref: R.ref.sched[id], plan: R.plan.sched[id], d: R.plan.sched[id] - R.ref.sched[id] }));
rows.forEach(r => console.log(r.id.padEnd(24), 'referanse', r.ref.toFixed(2), 'planen', r.plan.toFixed(2), 'endring', (r.d >= 0 ? '+' : '') + r.d.toFixed(2), 'min'));
const mean = rows.reduce((a, r) => a + r.d, 0) / rows.length, lo = Math.min(...rows.map(r => r.d)), hi = Math.max(...rows.map(r => r.d));
const val = Math.round(mean * 10) / 10 || 0;   // én desimal; unngå −0
console.log(`snitt ${mean.toFixed(2)} min (spenn ${lo.toFixed(2)} til ${hi.toFixed(2)}), ordPenalty = ${val}`);
if (DRY) { console.log('--dry: ingen filer endret'); process.exit(0); }
const date = new Date().toISOString().slice(0, 10).split('-').reverse().map(Number).join('.');
const nb = x => String(x).replace('.', ',').replace('-', '−');
const line = `    ordPenalty: ${val},${' '.repeat(Math.max(1, 8 - String(val).length))}// min endring i ruteplanen for ordinære F6 med planen, negativ = raskere [M, scripts/f6_penalty.js ${date}, ${path.relative(ROOT, FILE)}: snitt ${nb(mean.toFixed(1))} for de ${rows.length} beholdte dagavgangene, ${nb(lo.toFixed(1))} til ${nb(hi.toFixed(1))} min]`;
let t = fs.readFileSync(MODEL, 'utf8');
const re = /^    ordPenalty: [^\n]*$/m;
if (!re.test(t)) { console.error('Fant ikke ordPenalty-linjen i ' + MODEL); process.exit(1); }
t = t.replace(re, line);
// Rutetidene i økonomien skal være de samme som i den simulerte ruteplanen: ekspressens planlagte kjøretid (snitt av avgangene)
// og F6-dagavgangenes i referansen (snitt av alle dagavgangene), som tillegg til modellens egne rutetider.
// Simulatoren har 3 % rutetillegg for ekspressen. Tillegget sammenlignes med modellen ved 3 %, så modellens eget tillegg (slack) kommer i tillegg.
const Mo = require(MODEL), lean = Mo.preset('lean'), tm = Mo.run(Object.assign(Mo.preset('lean'), { slack: 3 })), refS = Mo.preset('today'); refS.icHamar = lean.icHamar;
const exps = Object.keys(R.plan.sched).filter(id => /^Ekspress/.test(id)), expT = exps.reduce((a, id) => a + R.plan.sched[id], 0) / exps.length;
const refDay = Object.keys(R.ref.sched).filter(id => /^F6 /.test(id) && !NIGHT.includes(id)), refT = refDay.reduce((a, id) => a + R.ref.sched[id], 0) / refDay.length;
const expAdj = Math.round((expT - tm.time.total) * 100) / 100, refAdj = Math.round((refT - Mo.travelTime(refS).total) * 100) / 100;
console.log(`ekspressen ${expT.toFixed(2)} min i ruteplanen (modellen ${tm.time.total.toFixed(2)}): simExpAdj = ${expAdj}; F6 i referansen ${refT.toFixed(2)} (${refDay.length} dagavganger, modellen ${Mo.travelTime(refS).total.toFixed(2)}): simRefAdj = ${refAdj}`);
const rx = (k, v, note) => { const r = new RegExp('^    ' + k + ': [^\\n]*$', 'm'); if (!r.test(t)) { console.error('Fant ikke ' + k); process.exit(1); } t = t.replace(r, `    ${k}: ${v},${' '.repeat(Math.max(1, 9 - String(v).length))}// ${note} [M, scripts/f6_penalty.js ${date}]`); };
rx('simExpAdj', expAdj, `min: ekspressens planlagte kjøretid i den simulerte ruteplanen (${nb(expT.toFixed(1))}) minus modellens rutetid`);
rx('simRefAdj', refAdj, `min: snittet av planlagt kjøretid for de ${refDay.length} F6-dagavgangene i den simulerte referansen (${nb(refT.toFixed(1))}) minus modellens referansetid`);
fs.writeFileSync(MODEL, t);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ file: path.relative(ROOT, FILE), date, mean, lo, hi, value: val, rows }, null, 1));
console.log('skrev ordPenalty i ' + path.relative(ROOT, MODEL) + ' og ' + path.relative(ROOT, OUT));
