#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/X.log 2>/dev/null; do sleep 30; done
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_Y.json --tag Y > data/experiments/Y.log 2>&1
node -e "const fs=require('fs');const f='data/conv_Y/best.json';const b=JSON.parse(fs.readFileSync(f));for(const v of ['dHMe','dMeMa']){b[v+'MotRef|plan']=b[v+'|plan'];b[v+'MotRef|ref']='data/r_base.json';}fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js Y 500 > data/experiments/Y_eval.log 2>&1
SEED0=50000 node scripts/eval_experiment.js Y 500 > data/experiments/Y_eval_nye.log 2>&1
echo FERDIG >> data/experiments/Y.log
