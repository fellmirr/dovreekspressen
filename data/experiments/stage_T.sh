#!/bin/zsh
cd "$(dirname "$0")/../.."
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_T.json --tag T > data/experiments/T.log 2>&1
node -e "const fs=require('fs');const f='data/conv_T/best.json';const b=JSON.parse(fs.readFileSync(f));b['base|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js T 500 > data/experiments/T_eval.log 2>&1; SEED0=50000 node scripts/eval_experiment.js T 500 > data/experiments/T_eval_nye.log 2>&1
echo FERDIG >> data/experiments/T.log
