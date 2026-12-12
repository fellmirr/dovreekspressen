#!/bin/zsh
cd "$(dirname "$0")/../.."
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_N.json --tag N > data/experiments/N.log 2>&1
node -e "const fs=require('fs');const f='data/conv_N/best.json';const b=JSON.parse(fs.readFileSync(f));b['base|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js N 500 > data/experiments/N_eval.log 2>&1
echo FERDIG >> data/experiments/N.log
