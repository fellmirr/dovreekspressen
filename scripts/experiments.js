// Eksperimenter med trafikksimulatoren: kryssingsspor, tillegg, forsinkelser og togledelse.
// Hver variant: konstruer ruteplan uten forstyrrelser, kjør N dager med kalibrerte tilfeldige forsinkelser, mål punktlighet og forsinkelse.
// Kjør: node scripts/experiments.js <gruppe> [N]   → data/experiments/<gruppe>.json
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const S = require(path.join(ROOT, 'site/railsim_wasm.js'));
const D = JSON.parse(fs.readFileSync(path.join(ROOT, 'site/data/sim.json')));
const T = JSON.parse(fs.readFileSync(path.join(ROOT, process.env.TUNED || 'site/data/sim_tuned.json')));
const TF = f => JSON.parse(fs.readFileSync(path.join(ROOT, f)));
const group = process.argv[2] || 'base', N = +(process.argv[3] || 100);
const PAX = ['exp', 'f6', 'night', 're', 'reg'];

function base(sc, extra) { return Object.assign({ scenario: sc, planLoops: sc === 'plan', freightPairs: 7, freightLen: 600, priority: true }, T[sc] || {}, extra || {}); }
function run(name, o, rnd, events) {
  const tt = o.scenario === 'today' ? null : S.construct(D, o), agg = {}, perTrain = {};
  let stuck = 0, paxDelay = 0, paxN = 0, paxPunct = 0;
  for (let s = 1; s <= N; s++) {
    const r = S.simulate(D, Object.assign({}, o, { timetable: tt, random: rnd || {}, seed: 7000 + s, events: events || [] }));
    stuck += r.stuck.length; S.summarize(r);
    r.trains.forEach(t => {
      if (t.state !== 'done') return;
      const a = agg[t.cat] || (agg[t.cat] = { n: 0, p: 0, d: 0, d15: 0 });
      a.n++; if (t.arrDelay < t.T.punct) a.p++; a.d += Math.max(0, t.arrDelay); if (t.arrDelay >= 15) a.d15++;
      if (PAX.includes(t.cat)) { paxN++; paxDelay += Math.max(0, t.arrDelay); if (t.arrDelay < t.T.punct) paxPunct++; }
    });
  }
  const out = { name, stuck, pax: { punct: paxPunct / paxN, delay: paxDelay / paxN }, cats: {} };
  Object.entries(agg).forEach(([k, a]) => { out.cats[k] = { punct: a.p / a.n, delay: a.d / a.n, over15: a.d15 / a.n }; });
  const fmt = k => out.cats[k] ? `${k} ${(out.cats[k].punct * 100).toFixed(0)}%/${out.cats[k].delay.toFixed(1)}` : '';
  console.log(name.padEnd(42), 'persontog', (out.pax.punct * 100).toFixed(1) + '%', out.pax.delay.toFixed(2) + 'min |', ['exp', 'f6', 're', 'reg', 'freight'].map(fmt).filter(Boolean).join(' '), stuck ? 'FASTLÅST ' + stuck : '');
  return out;
}

const I = S.buildInfra(D, {});
const shortLoops = I.res.filter(n => !n.dbl && n.kind === 'loop' && n.len < 650 && !D.planLoops.includes(n.name)).map(n => n.name);
const G = {
  base: () => [run('Referanse', base('ref')), run('Planen', base('plan')), run('I dag (Entur)', { scenario: 'today', freightPairs: 7, freightLen: 600 })],
  loops: () => {
    const res = [run('Planen uten lange spor', base('plan', { planLoops: false })), run('Planen (Dombås, Fokstua, Berkåk)', base('plan'))];
    shortLoops.forEach(n => res.push(run('Planen + ' + n, base('plan', { extend: [n] }))));
    res.push(run('Planen + alle korte spor', base('plan', { extend: shortLoops })));
    return res;
  },
  supall: () => {
    const out = [];
    [0.05, 0.08, 0.10, 0.12, 0.15].forEach(x => {
      const sup = { f6: x, re: x, reg: x, night: x };
      out.push(run(`Referanse, persontog ${Math.round(x * 100)} %`, base('ref', { sup })));
      [0.03, 0.05, 0.07, 0.10].forEach(e => out.push(run(`Planen, persontog ${Math.round(x * 100)} %, ekspress ${Math.round(e * 100)} %`, base('plan', { sup: Object.assign({ exp: e }, sup) }))));
    });
    return out;
  },
  sup: () => [0.03, 0.05, 0.07, 0.10].flatMap(x => [run(`Planen, ekspress ${x * 100} % tillegg`, base('plan', { sup: { exp: x } }))]).concat(
    [0.03, 0.05, 0.08].map(x => run(`Planen, regiontog ${x * 100} % tillegg`, base('plan', { sup: { re: x, reg: x } })))),
  freight: () => [500, 600, 650].flatMap(L => [run(`Referanse, godstog ${L} m`, base('ref', { freightLen: L })), run(`Planen, godstog ${L} m`, base('plan', { freightLen: L }))]).concat(
    [0, 4, 7].flatMap(n => [run(`Planen, ${n} godstogpar`, base('plan', { freightPairs: n }))])),
  oslo: () => {
    const B = S.DELAY, bad = { pOslo: 0.95, mOslo: 12, osloLink: 8 }, good = { pOslo: 0.4, mOslo: 3, osloLink: 1 };
    return [run('Referanse, normal', base('ref')), run('Planen, normal', base('plan')),
      run('Referanse, dårlig dag i Oslo', base('ref'), bad), run('Planen, dårlig dag i Oslo', base('plan'), bad),
      run('Referanse, god dag i Oslo', base('ref'), good), run('Planen, god dag i Oslo', base('plan'), good)];
  },
  buffer: () => [0, 2, 4, 6].flatMap(m => [run(`Planen, ekspress buffer ${m} min på Hamar og Dombås`, base('plan', { addDwell: { exp: { Hamar: m, 'Dombås': m } } })),
    run(`Planen, dårlig Oslo, buffer ${m} min`, base('plan', { addDwell: { exp: { Hamar: m, 'Dombås': m } } }), { pOslo: 0.95, mOslo: 12, osloLink: 8 })]),
  dbl: () => [run('Referanse', base('ref')), run('Planen', base('plan')),
    run('Planen + dobbeltspor Heimdal–Marienborg', base('plan', { dbl: [['Heimdal', 'Marienborg']] })),
    run('Planen + dobbeltspor Melhus–Marienborg', base('plan', { dbl: [['Melhus', 'Marienborg']] })),
    run('Planen + dobbeltspor Hamar–Lillehammer', base('plan', { dbl: [['Hamar', 'Lillehammer']] })),
    run('Planen + begge', base('plan', { dbl: [['Hamar', 'Lillehammer'], ['Melhus', 'Marienborg']] })),
    run('Referanse + dobbeltspor Melhus–Marienborg', base('ref', { dbl: [['Melhus', 'Marienborg']] }))],
  dbl2: () => [run('Planen', base('plan')),
    run('Planen + dobbeltspor Heimdal–Melhus', base('plan', { dbl: [['Melhus', 'Heimdal']] })),
    run('Planen + lange spor Nypan, Lundamo, Hovin', base('plan', { extend: ['Nypan', 'Lundamo', 'Hovin'] })),
    run('Planen + Heimdal–Melhus + Lundamo, Hovin', base('plan', { dbl: [['Melhus', 'Heimdal']], extend: ['Lundamo', 'Hovin'] })),
    run('Planen + dobbeltspor Hamar–Brumunddal', base('plan', { dbl: [['Hamar', 'Brumunddal']] })),
    run('Planen + dobbeltspor Moelv–Lillehammer', base('plan', { dbl: [['Moelv', 'Lillehammer']] })),
    run('Planen + Melhus–Marienborg + buffer 4', base('plan', { dbl: [['Melhus', 'Marienborg']], addDwell: { exp: { Hamar: 4, 'Dombås': 4 } } })),
    run('Planen + begge + buffer 4 + 8 %', base('plan', { dbl: [['Hamar', 'Lillehammer'], ['Melhus', 'Marienborg']], addDwell: { exp: { Hamar: 4, 'Dombås': 4 } }, sup: { f6: .08, re: .08, reg: .08, night: .08 } }))],
  tuned: () => ['site/data/sim_tuned.json', 'data/tuned_freight.json', 'data/tuned_robust.json'].filter(f => fs.existsSync(path.join(ROOT, f))).flatMap(f => {
    const t = TF(f); return [run(f + ' ref', Object.assign(base('ref'), t.ref)), run(f + ' plan', Object.assign(base('plan'), t.plan))];
  }),
  prio: () => {
    const bad = { pOslo: 0.95, mOslo: 12, osloLink: 3 };
    return [run('Planen, absolutt forkjørsrett', base('plan')), run('Planen, ingen forkjørsrett', base('plan', { priority: false }))]
      .concat([5, 10, 20].map(x => run(`Planen, forkjørsrett til ${x} min forsinket`, base('plan', { prioDrop: x }))))
      .concat([run('Dårlig Oslo, absolutt', base('plan'), bad)], [5, 10, 20].map(x => run(`Dårlig Oslo, forkjørsrett til ${x} min`, base('plan', { prioDrop: x }), bad)));
  },
  expdelay: () => {
    const ids = D.trains.filter(t => t.cat === 'exp' && !t.opt4).map(t => t.id), out = [run('Planen, ingen hendelse', base('plan'), { pPax: 0, pOslo: 0, pFr: 0, pDwell: 0, pLinkKm: 0 })];
    [10, 20, 30, 45].forEach(m => ids.filter(id => id.includes('Oslo')).forEach(id => out.push(run(`${id} +${m} min`, base('plan'), { pPax: 0, pOslo: 0, pFr: 0, pDwell: 0, pLinkKm: 0 }, [{ id, delay: m }]))));
    return out;
  }
};
const res = G[group]();
fs.writeFileSync(path.join(ROOT, 'data/experiments', group + '.json'), JSON.stringify(res, null, 1));
