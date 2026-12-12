#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/D.log 2>/dev/null; do sleep 30; done
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_E.json --tag E > data/experiments/E.log 2>&1
node -e "const fs=require('fs');const f='data/conv_E/best.json';const b=JSON.parse(fs.readFileSync(f));b['base|ref']='data/r_base.json';b['moveREsi|ref']=b['moveRE|ref'];fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js E 500 > data/experiments/E_eval.log 2>&1
echo FERDIG >> data/experiments/E.log
