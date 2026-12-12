// Finjuster rutene for hvert tiltak fra to ulike utgangspunkt. Mål alle
// varianter parvis mot referansen, med samme verdsetting som hovedtallet.
const fs = require('fs'), path = require('path'), {execFile} = require('child_process');
const exec = require('util').promisify(execFile);
const RM = require('./rs_measure'), NS = require('./npv_sum'), M = require('../site/model');
const root = path.join(__dirname, '..'), rs = path.join(root, 'railsim-rs');
const spec = require('../data/experiments/spec_R9.json');
const extensions = ['Dombås','Ringebu','Losna','Hovin','Lundamo','Nypan','Selsbakk'];
const newLoops = ['Fåberg–Øyer','Øyer–Tretten','Tretten–Losna','Vinstra–Kvam','Sjoa–Otta','Sel–Brennhaug','Dovre–Dombås','Dombås–Fokstua','Kongsvoll–Drivstua','Fagerhaug–Ulsberg','Soknedal–Støren'];
const pairs = ['Dombås','Dovre–Dombås','Tretten–Losna','Lundamo'];
const combos = pairs.flatMap((a,i)=>pairs.slice(i+1).map(b=>[a,b]));
const factors = [3,5,8], days = 500;
const jobs = new Map(), groups = {gods:[],weight:[],f6slack:[]};
const folder = path.join(root,'data','sensitivity');
fs.mkdirSync(folder,{recursive:true});
function job(rep,sc,F,meet=0,loops=[],sup=5) {
  const id = [rep,sc,F,meet,sup,...loops].join('_');
  if (!jobs.has(id)) jobs.set(id,{id,sc,rep,F,meet,loops,sup});
  return id;
}
function add(group,rep,F,meet,loops,sup=5) {
  groups[group].push({rep,F,meet,loops,sup,ref:job(rep,'ref',F),plan:job(rep,'plan',F,meet,loops,sup)});
}
for(let rep=0;rep<2;rep++){
  for(const loops of [[],...extensions.concat(newLoops).map(x=>[x]),...combos]) add('gods',rep,3,0,loops);
  for(const F of factors){
    for(const m of [0,3.2,6.4,9.6]) add('weight',rep,F,m,[]);
    for(const m of [0,6.4]) for(const loops of [['Soknedal–Støren'],['Dovre–Dombås','Soknedal–Støren']]) add('weight',rep,F,m,loops);
  }
  for(const sup of [5,8,11,14]) add('f6slack',rep,3,0,[],sup);
}
const file = j=>path.join(folder,j.id+'.json');
async function optimize(j, startIndex = j.rep) {
  const {sc,rep,F,meet,loops,sup}=j;
  const key = sc==='plan'?'mainPlan':'mainRef';
  const start = path.join(root,'data','conv_R11warm',key+'_'+sc+'_'+startIndex+'.json');
  const opts = {...spec[key].opts, localSearch:true, wCat:JSON.parse(fs.readFileSync(start))[sc].opts.wCat};
  if(sc==='plan'){
    opts.expTime = +M.run({...M.preset('lean'),meetAllow:meet}).time.total.toFixed(3);
    opts.extend = opts.extend.concat(loops.filter(x=>extensions.includes(x)));
    opts.newLoops = opts.newLoops.concat(loops.filter(x=>newLoops.includes(x)));
    if(sup!==5) opts.sup={f6:sup/100};
  }
  await exec(path.join(rs,'target/release/railsim'),['optimize','--scenario',sc,'--out',file(j),'--opts',JSON.stringify(opts),'--freight','--robust','--stops','--start',start,'--reg-win','6','--race','1.5'],{cwd:rs,env:{...process.env,RAILSIM_WDELAY:String(F),RAILSIM_WFREIGHT:String(0.57/F)}});
}
async function run(){
  const queue=[...jobs.values()].filter(j=>!process.argv.includes('--measure') && !(process.argv.includes('--resume') && fs.existsSync(file(j))));
  await Promise.all([0,1].map(async()=>{while(queue.length){const j=queue.shift();await optimize(j); console.log(j.id,queue.length,'igjen');}}));
  const PW=JSON.parse(fs.readFileSync(path.join(root,'site/data/pax_weights.json')));
  const measure = (list,n) => RM.measure(list.map(j=>({id:j.id,sc:j.sc,t:JSON.parse(fs.readFileSync(file(j)))[j.sc]})),{n});
  const invalid = x => x.ttMissing.length || x.shortTurns.length;
  const all = [...jobs.values()];
  if (!process.argv.includes('--measure')) {
    const check = measure(all,1);
    for (const j of all.filter(j=>invalid(check[j.id]))) {
      console.log('Nytt utgangspunkt for',j.id);
      await optimize(j,2);
      if (invalid(measure([j],1)[j.id])) throw Error('Ugyldig vending i '+j.id);
    }
  }
  const r = measure(all,days);
  function result({rep,F,meet,loops,sup,ref,plan}){
    const a=r[ref], b=r[plan];
    const exp=Object.keys(b.sched).filter(t=>t.startsWith('Ekspress '));
    const avg=xs=>xs.reduce((v,x)=>v+x,0)/xs.length;
    const expTime=avg(exp.map(id=>b.sched[id])),f6=avg(spec.mainPlan.opts.keepF6.map(id=>b.sched[id]-a.sched[id]));
    const s={...M.preset('lean'),ttOverride:expTime,ordPenalty:f6,meetAllow:meet,loops:loops.length>0,loopCount:Math.max(1,loops.length)};
    const calc=NS.sum(M.run(s).economics,{paxLines:NS.paxLines(a.lines,b.lines,days),freightDelay:b.freight-a.freight,planned:NS.plannedHours(a,b,PW)},F);
    const id=[meet,sup,...loops].join('_');
    if(!Number.isFinite(calc.total)||[a,b].some(x=>invalid(x)||x.stuck)) throw Error('Ugyldig ruteplan '+plan);
    return {rep,id,F,meet,loops,sup,expTime,f6,f6mean:b.lines.f6.d/b.lines.f6.w,dHours:b.hours-a.hours,stuck:[a.stuck,b.stuck],parts:calc.parts,sum:calc.total};
  }
  const outputs = Object.entries(groups).map(([name,list])=>[name,list.map(result)]);
  for(const [name,rows] of outputs) fs.writeFileSync(path.join(root,'data/experiments/explore_'+name+'.json'),JSON.stringify({days,factors,gods:spec.mainRef.opts.extend,godsNew:spec.mainRef.opts.newLoops,rows},null,1));
}
run().catch(e=>{console.error(e);process.exitCode=1});
