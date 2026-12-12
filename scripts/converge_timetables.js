// Optimerer ruteplanene for referansen og planen i flere runder med ulike startpunkter, og beholder den beste for hver.
// Stopper når to runder på rad ikke gir mer enn 0,5 % lavere kostnad, eller etter et maksimalt antall runder.
// Referansen og planen optimeres like mye, så sammenligningen blir rettferdig.
// Godstogenes venting vektes lavt (RAILSIM_WFREIGHT, standard 0,1 her).
// Kjør: node scripts/converge_timetables.js   (bruker railsim-rs/target/release/railsim, skriver data/r_*.json og site/data/sim_tuned*.json)
const { execFile } = require('child_process');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), RS = path.join(ROOT, 'railsim-rs'), BIN = path.join(RS, 'target/release/railsim');
// Med --spec F --tag T: varianter fra fila, skriver bare til data/conv_T/ (forsøk, rører ikke resultatene i site/data)
const argv = process.argv.slice(2), aget = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const SPEC = aget('--spec'), TAG = aget('--tag');
// --fast (eller CONV_FAST=1): raskere søk. Hver runde er én lokal søking (ikke seks kalde omstarter) med racing (--race, felles frø, parvis
// forkasting etter 4/8 dager). Runde 0 starter fra beste kjente ruteplan; senere runder er iterert lokalt søk fra beste hittil (forstyrret).
// Fra andre runde i hver lokal søking prøves regionminuttene bare innenfor ±REG_WIN (6) av dagens.
// Antall runder: FAST_MAX (standard 4), stopper etter STALE (2) runder uten bedring. Uten --fast: som før.
const FAST = argv.includes('--fast') || !!process.env.CONV_FAST, RACE_Z = process.env.RACE_Z || '1.5', FAST_MAX = +(process.env.FAST_MAX || 4);
const CONV = path.join(ROOT, TAG ? 'data/conv_' + TAG : 'data/conv'); fs.mkdirSync(CONV, { recursive: true });
const TR = ['Støren', 'Hovin', 'Lundamo', 'Ler', 'Søberg', 'Melhus', 'Nypan', 'Heimdal', 'Selsbakk'];
const VARIANTS = SPEC ? JSON.parse(fs.readFileSync(SPEC)) : { base: { opts: {}, max: 6, start: path.join(ROOT, 'data/conv_real/start.json') }, hm: { opts: { dbl: [['Melhus', 'Heimdal']] }, max: 3 }, cheap: { opts: { simEntry: TR, extend: ['Lundamo', 'Hovin', 'Nypan'] }, max: 3 } };
const SC = ['ref', 'plan'];

function optimize(v, sc, round, extra) {
  const out = path.join(CONV, `${v}_${sc}_${round}.json`);
  try { fs.unlinkSync(out); } catch (e) { /* finnes ikke */ }
  const args = ['optimize', '--scenario', sc, '--out', out, '--opts', JSON.stringify(VARIANTS[v].opts), '--freight', '--robust', '--stops', '--restarts', '6', '--rseed', String((typeof round === 'number' ? 1000 + round : 999) + +(process.env.RSEED_OFF || 0))];
  if (FAST && !extra) { args[args.indexOf('--restarts') + 1] = '1'; args.push('--race', RACE_Z, '--reg-win', process.env.REG_WIN || '6'); }
  if (extra) { args[args.indexOf('--opts') + 1] = JSON.stringify(Object.assign({}, VARIANTS[v].opts, extra.opts)); args[args.indexOf('--restarts') + 1] = '1'; args.push('--start', extra.start); }
  else if (round > 0 && (process.env.ILS || FAST)) {   // iterert lokalt søk: start fra beste hittil, litt forstyrret
    const b = BEST[v + '|' + sc], st = path.join(CONV, `${v}_${sc}_ils${round}.json`);
    fs.writeFileSync(st, JSON.stringify({ [sc]: JSON.parse(fs.readFileSync(b.file))[sc] }));
    args[args.indexOf('--opts') + 1] = JSON.stringify(Object.assign({}, VARIANTS[v].opts, { perturb: 7000 + round + +(process.env.RSEED_OFF || 0), perturbSmall: !!process.env.ILS_SMALL || (FAST && !process.env.ILS_BIG) }));
    args[args.indexOf('--restarts') + 1] = '1'; args.push('--start', st);
  }
  else if (round > 0) args.push('--cold');   // runde 0 starter fra beste kjente ruteplan
  else if (VARIANTS[v].start) args.push('--start', VARIANTS[v].start);
  // Målet i optimeringen følger sluttmålingen (OBJ_PAX, standard på): hvert togslag vektes med reisende om bord
  // (data/pax_weights.json, delt på 100), forsinkelse veier 3 ganger planlagt reisetid, og godstogene veier som 17 000 kr per
  // togtime mot 300 kr per persontime, delt på 3 for forsinkelse (57 / 3 / 100 = 0,19). OBJ_PAX=0 gir de gamle standardvektene.
  const env = Object.assign({ RAILSIM_WFREIGHT: '0.1' }, process.env);
  if (OBJ_PAX) {
    const oi = args.indexOf('--opts') + 1, o = JSON.parse(args[oi]);
    if (!o.wCat) o.wCat = wCatFor(sc);
    args[oi] = JSON.stringify(o);
    env.RAILSIM_WDELAY = process.env.OBJ_WDELAY || '3'; env.RAILSIM_WFREIGHT = process.env.OBJ_WFREIGHT || '0.19';
  }
  return new Promise((res, rej) => execFile(BIN, args, { cwd: RS, maxBuffer: 1 << 24, env }, (err, stdout) => {
    if (err) return rej(err);
    const m = /kostnad (\d+)/.exec(stdout); res({ cost: m ? +m[1] : Infinity, file: out });
    const w = /arbeid: dager (\d+) konstruksjoner (\d+) kandidater (\d+)/.exec(stdout); if (w) { WORK.days += +w[1]; WORK.cons += +w[2]; WORK.cand += +w[3]; } WORK.runs++;
  }));
}

const OBJ_PAX = process.env.OBJ_PAX !== '0';
function wCatFor(sc) {
  const PW = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/pax_weights.json'))), c = PW.cat;
  // F6: snitt over avgangene i scenariet (planen har færre avganger med flere reisende hver)
  const day = o => Object.keys(o).filter(id => !/22:50|23:17/.test(id) && o[id] > 0).map(id => o[id]);
  const f6 = day(sc === 'plan' ? PW.plan : PW.ref), f6avg = f6.length ? f6.reduce((a, v) => a + v, 0) / f6.length : c.f6;
  return { exp: c.exp / 100, f6: f6avg / 100, night: c.night / 100, re: c.re / 100, R70: c.R70 / 100, R60: c.R60 / 100 };
}
let BEST = {};
// arbeidsenheter (fra «arbeid:»-linja til railsim optimize) og veggtid; skrives til work.json
const WORK = { days: 0, cons: 0, cand: 0, runs: 0, selDays: 0, selCons: 0, t0: Date.now() };
const PAR = +(process.env.CONV_PAR || 3);   // optimeringer samtidig
(async () => {
  const best = BEST, log = [];
  for (const v of Object.keys(VARIANTS)) for (const sc of VARIANTS[v].sc || SC) best[v + '|' + sc] = { cost: Infinity, file: null, stale: 0, done: false };
  for (let round = 0; ; round++) {
    const jobs = [];
    for (const v of Object.keys(VARIANTS)) for (const sc of VARIANTS[v].sc || SC) {
      const b = best[v + '|' + sc];
      if (b.done || round >= (FAST ? FAST_MAX : VARIANTS[v].max)) { b.done = true; continue; }
      jobs.push([v, sc]);
    }
    if (!jobs.length) break;
    // tre om gangen (CONV_PAR), så maskinen ikke overbelastes
    for (let i = 0; i < jobs.length; i += PAR) {
      const res = await Promise.all(jobs.slice(i, i + PAR).map(([v, sc]) => optimize(v, sc, round).then(r => [v, sc, r])));
      res.forEach(([v, sc, r]) => {
        const b = best[v + '|' + sc], better = r.cost < b.cost * 0.995;
        if (r.cost < b.cost) { b.cost = r.cost; b.file = r.file; }
        b.stale = better ? 0 : b.stale + 1;
        if (b.stale >= +(process.env.STALE || 2)) b.done = true;
        log.push({ round, v, sc, cost: r.cost, best: b.cost });
        console.log(`runde ${round} ${v} ${sc}: kostnad ${r.cost}, beste ${b.cost}${b.done ? ' (konvergert)' : ''}`);
      });
      fs.writeFileSync(path.join(CONV, 'log.json'), JSON.stringify(log, null, 1));
    }
  }
  // til slutt: parsøk for planen fra beste ruteplan (flytter ekspress og F6 samtidig, så møtene kan legges på bedre kryssingsspor)
  if (!SPEC || process.env.PAIR) {
    const pj = Object.keys(VARIANTS).filter(v => (VARIANTS[v].sc || SC).includes('plan')).map(v => {
      const b = best[v + '|plan'], st = path.join(CONV, `${v}_start.json`); fs.writeFileSync(st, JSON.stringify({ plan: JSON.parse(fs.readFileSync(b.file)).plan }));
      return optimize(v, 'plan', 'par', { opts: { pairSearch: true }, start: st }).then(r => { const ok = r.cost < b.cost; console.log(`parsøk ${v} plan: kostnad ${r.cost}, beste før ${b.cost}${ok ? ' (bedre)' : ''}`); if (ok) { b.cost = r.cost; b.file = r.file; } log.push({ round: 'par', v, sc: 'plan', cost: r.cost, best: b.cost }); });
    });
    await Promise.all(pj); fs.writeFileSync(path.join(CONV, 'log.json'), JSON.stringify(log, null, 1));
  }
  // velg til slutt blant alle rundene etter punktlighet vektet etter reisende (hovedmålet), ikke etter optimeringens kostnad
  const files = {}; log.forEach(l => { const f = path.join(CONV, `${l.v}_${l.sc}_${l.round}.json`); if (fs.existsSync(f)) (files[l.v + '|' + l.sc] = files[l.v + '|' + l.sc] || new Set()).add(f); });
  const selGroups = Object.keys(files).map(k => ({ key: k, sc: k.split('|')[1], files: [...files[k]] })), SELN = +(process.env.SELN || 300);
  WORK.tOpt = (Date.now() - WORK.t0) / 1000;
  const sel = await require('./select_by_punct')(selGroups, SELN);
  selGroups.forEach(g => { WORK.selDays += g.files.length * SELN; WORK.selCons += g.files.length; });
  WORK.wall = (Date.now() - WORK.t0) / 1000; fs.writeFileSync(path.join(CONV, 'work.json'), JSON.stringify(WORK, null, 1));
  console.log(`arbeid: optimering ${WORK.days} dager, ${WORK.cons} konstruksjoner, ${WORK.cand} kandidater i ${WORK.runs} kjøringer (${WORK.tOpt.toFixed(0)} s); utvalg ${WORK.selDays} dager, ${WORK.selCons} konstruksjoner; totalt ${WORK.wall.toFixed(0)} s`);
  for (const k of Object.keys(best)) if (sel[k]) { console.log(`valgt ${k}: ${path.basename(sel[k].file)}, vektet forsinkelse ${sel[k].J.toFixed(2)} min, snitt ${sel[k].mean.toFixed(2)} min, i rute ${(sel[k].w * 100).toFixed(1)} %`); best[k].file = sel[k].file; best[k].w = sel[k].w; }
  fs.writeFileSync(path.join(CONV, 'select.json'), JSON.stringify(sel.__all.map(a => ({ key: a.key, file: path.basename(a.f), J: a.J, mean: a.mean, w: a.w, gap: a.gap })), null, 1));
  if (SPEC) { const o = {}; for (const k in best) o[k] = best[k].file; fs.writeFileSync(path.join(CONV, 'best.json'), JSON.stringify(o, null, 1)); console.log('forsøk ferdig'); return; }
  // samle beste ref og plan per variant
  const name = { base: 'sim_tuned.json', hm: 'sim_tuned_hm.json', cheap: 'sim_tuned_cheap.json' };
  for (const v of Object.keys(VARIANTS)) {
    const o = { note: 'Generert av scripts/converge_timetables.js: ruteplanen med best punktlighet vektet etter reisende blant flere runder med optimering, for referansen og planen hver for seg.' };
    for (const sc of VARIANTS[v].sc || SC) o[sc] = JSON.parse(fs.readFileSync(best[v + '|' + sc].file))[sc];
    fs.writeFileSync(path.join(ROOT, `data/r_${v}.json`), JSON.stringify(o, null, 1));
    fs.writeFileSync(path.join(ROOT, 'site/data', name[v]), JSON.stringify(o, null, 1));
    if (v === 'hm') fs.writeFileSync(path.join(ROOT, 'site/data/sim_tuned_best.json'), JSON.stringify(o, null, 1));
  }
  console.log('lagret beste ruteplaner');
})();
