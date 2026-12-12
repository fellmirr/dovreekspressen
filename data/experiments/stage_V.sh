#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/U.log 2>/dev/null; do sleep 30; done
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_V.json --tag V > data/experiments/V.log 2>&1
node -e "const fs=require('fs');const f='data/conv_V/best.json';const b=JSON.parse(fs.readFileSync(f));b['base|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js V 500 > data/experiments/V_eval.log 2>&1; SEED0=50000 node scripts/eval_experiment.js V 500 > data/experiments/V_eval_nye.log 2>&1
echo FERDIG >> data/experiments/V.log
