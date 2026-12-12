#!/bin/zsh
cd "$(dirname "$0")/../.."
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_W.json --tag W > data/experiments/W.log 2>&1
node -e "const fs=require('fs');const f='data/conv_W/best.json';const b=JSON.parse(fs.readFileSync(f));const v=JSON.parse(fs.readFileSync('data/conv_V/best.json'));b['roros5|plan']=v['roros5|plan'];b['roros5|ref']=b['roros5ref|ref'];b['pakke|plan']='data/r_base.json';b['pakke|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js W 500 > data/experiments/W_eval.log 2>&1
SEED0=50000 node scripts/eval_experiment.js W 500 > data/experiments/W_eval_nye.log 2>&1
echo FERDIG >> data/experiments/W.log
