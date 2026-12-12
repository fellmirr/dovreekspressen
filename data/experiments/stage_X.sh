#!/bin/zsh
cd "$(dirname "$0")/../.."
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_X.json --tag X > data/experiments/X.log 2>&1
node -e "const fs=require('fs');const f='data/conv_X/best.json';const b=JSON.parse(fs.readFileSync(f));b['pakke|plan']='data/r_base.json';b['pakke|ref']='data/r_base.json';b['dHMaMotRef|plan']=b['dHMa|plan'];b['dHMaMotRef|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js X 500 > data/experiments/X_eval.log 2>&1
SEED0=50000 node scripts/eval_experiment.js X 500 > data/experiments/X_eval_nye.log 2>&1
echo FERDIG >> data/experiments/X.log
