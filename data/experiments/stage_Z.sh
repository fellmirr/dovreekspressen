#!/bin/zsh
# Alt på nytt etter at tre av sju godstogpar går til Trondheim S
cd "$(dirname "$0")/../.."
cd railsim-rs && RAILSIM_WFREIGHT=0.1 ./target/release/railsim optimize --scenario today --out ../site/data/sim_tuned_today.json --opts '{}' --freight --robust --stops --restarts 1 --cold > ../data/experiments/Z_today.log 2>&1; cd ..
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_Z.json --tag Z > data/experiments/Z.log 2>&1
node -e "
const fs=require('fs');const b=JSON.parse(fs.readFileSync('data/conv_Z/best.json'));
for(const k of ['main','hm','ma','mema','cheap','roros']) b[k+'Plan|ref']=b[k+'Ref|ref'];
fs.writeFileSync('data/conv_Z/best.json',JSON.stringify(b,null,1));
const w=(v,site)=>{const o={note:'data/conv_Z: tre av sju godstogpar til Trondheim S; planen med pakken (forkjørsrett faller ved 20 min, 2 min luft RE10 Hamar). Valgt etter punktlighet vektet etter reisende.'};
 o.ref=JSON.parse(fs.readFileSync(b[v+'Ref|ref'])).ref;o.plan=JSON.parse(fs.readFileSync(b[v+'Plan|plan'])).plan;fs.writeFileSync('data/r_'+(v==='main'?'base':v)+'.json',JSON.stringify(o,null,1));if(site)fs.writeFileSync('site/data/'+site,JSON.stringify(o,null,1));return o;};
w('main','sim_tuned.json');const h=w('hm','sim_tuned_hm.json');fs.writeFileSync('site/data/sim_tuned_best.json',JSON.stringify(h,null,1));w('cheap','sim_tuned_cheap.json');w('ma');w('mema');w('roros');"
cd railsim-rs && ./target/release/railsim results --n 500 > ../data/conv/results.log 2>&1; cd ..
node scripts/eval_experiment.js Z 500 > data/experiments/Z_eval.log 2>&1
SEED0=50000 node scripts/eval_experiment.js Z 500 > data/experiments/Z_eval_nye.log 2>&1
echo FERDIG >> data/experiments/Z.log
