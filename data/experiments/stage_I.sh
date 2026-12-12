#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/H.log 2>/dev/null; do sleep 30; done
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_I.json --tag I > data/experiments/I.log 2>&1
node -e "const fs=require('fs');const f='data/conv_I/best.json';const b=JSON.parse(fs.readFileSync(f));const e=JSON.parse(fs.readFileSync('data/conv_E/best.json'));b['base|ref']='data/r_base.json';for(const v of ['best0','best1','best2'])b[v+'|ref']=e['moveRE|ref'];fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js I 500 > data/experiments/I_eval.log 2>&1
echo FERDIG >> data/experiments/I.log
