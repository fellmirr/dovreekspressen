#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/E.log 2>/dev/null; do sleep 30; done
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_F.json --tag F > data/experiments/F.log 2>&1
node -e "const fs=require('fs');const f='data/conv_F/best.json';const b=JSON.parse(fs.readFileSync(f));const e=JSON.parse(fs.readFileSync('data/conv_E/best.json'));b['base|ref']='data/r_base.json';b['d20moveRE|ref']=e['moveRE|ref'];b['d20moveREsi|ref']=e['moveRE|ref'];fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js F 500 > data/experiments/F_eval.log 2>&1
echo FERDIG >> data/experiments/F.log
