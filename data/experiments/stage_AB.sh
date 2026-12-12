#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/AA.log 2>/dev/null; do sleep 30; done
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_AB.json --tag AB > data/experiments/AB.log 2>&1
node -e "const fs=require('fs');const f='data/conv_AB/best.json';const b=JSON.parse(fs.readFileSync(f));b['heiPlan|ref']=b['heiRef|ref'];b['pakke|plan']='data/r_base.json';b['pakke|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js AB 500 > data/experiments/AB_eval.log 2>&1
echo FERDIG >> data/experiments/AB.log
