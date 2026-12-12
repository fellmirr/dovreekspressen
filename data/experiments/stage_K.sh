#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/J.log 2>/dev/null; do sleep 30; done
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_K.json --tag K > data/experiments/K.log 2>&1
node -e "const fs=require('fs');const f='data/conv_K/best.json';const b=JSON.parse(fs.readFileSync(f));b['base|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js K 500 > data/experiments/K_eval.log 2>&1
echo FERDIG >> data/experiments/K.log
