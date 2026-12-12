// Kontroller publiserte nøkkeltall fra Rust mot avgangene i nettlesermotoren.
const assert = require('node:assert/strict');
const W = require('../site/railsim_wasm'), D = require('../site/data/sim.json');
const T = {...require('../site/data/sim_tuned'), ...require('../site/data/sim_tuned_today')};
const PW = require('../site/data/pax_weights'), SW = require('../data/sim_weighted');
const { EVAL_SEED0 } = require('./rs_measure');
for (const [key,row] of Object.entries(SW.rows)) assert.equal(row.stuck, 0, key);
for (const sc of ['today','ref','plan']) {
  const o = { planLoops:sc==='plan', ...T[sc], ...T[sc].opts, scenario:sc, freightPairs:7, freightLen:600, priority:true };
  const timetable = W.construct(D,o), row = SW.rows[sc], lines = {};
  let w = 0, d = 0, j = 0;
  for (let i=1; i<=SW.N; i++) {
    const s = W.simulate(D,{...o,timetable,random:{},seed:EVAL_SEED0+i});
    W.summarize(s);
    assert.equal(s.stuck.length,0);
    if (i===1 && sc==='plan') {
      const exp = s.trains.filter(t=>t.cat==='exp');
      assert.equal(exp.length,6);
      assert.equal(s.trains.filter(t=>t.cat==='f6').length,4);
      for (const t of exp) {
        const sets = ['Ekspress Oslo S 06:08','Ekspress Trondheim S 17:51'].includes(t.id) ? 2 : 1;
        assert.equal(t.len,108*sets);
        assert.equal(t.sup,0.04);
        assert.equal(PW.plan[t.id],PW.cat.exp*0.75*sets);
      }
    }
    for (const t of s.trains) {
      if (t.cat==='freight') continue;
      const k = t.cat==='reg' ? t.line : t.cat;
      const pax = PW[sc==='plan'?'plan':'ref'][t.id] ?? PW.cat[k] ?? PW.cat.R70;
      const delay = Math.max(0,t.arrDelay);
      w += pax;
      d += pax*delay;
      j += pax*delay*(1+delay/60);
      if (sc==='today' && ['f6','R70','re'].includes(k)) {
        const l = lines[k] ??= {ok:0,n:0};
        l.n++;
        if (t.arr-t.arrPub<t.T.punct) l.ok++;
      }
    }
  }
  for (const k of ['f6','R70','re']) if (sc==='today') {
    assert.equal(lines[k].n,SW.N*row.lines[k].trips);
    assert.equal(lines[k].ok/lines[k].n,row.lines[k].publishedPunct);
  }
  assert.ok(Math.abs(d/w-row.mean)<1e-8,sc+' snitt '+d/w+' mot '+row.mean);
  assert.ok(Math.abs(j/w-row.J)<1e-8,sc+' vektet forsinkelse');
  console.log(sc, SW.N, 'dager OK');
}
