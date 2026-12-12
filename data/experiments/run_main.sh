#!/bin/zsh
# 1) hovedresultatet med ekte spor, videre søk og parsøk; 2) driftsregler for F6
cd "$(dirname "$0")/../.."
cp -r site/data site/data.bak_$(date +%Y%m%d_%H%M) ; cp data/sim_results.json data/sim_results.bak.json
node scripts/converge_timetables.js > data/conv/run.log 2>&1
cd railsim-rs && ./target/release/railsim results --n 500 > ../data/conv/results.log 2>&1; cd ..
echo HOVED >> data/conv/run.log
node scripts/converge_timetables.js --spec data/experiments/spec_f6.json --tag f6 > data/experiments/f6.log 2>&1
node -e "
const fs=require('fs');const b=JSON.parse(fs.readFileSync('data/conv_f6/best.json'));b['base|ref']='data/r_base.json';b['base|plan']='data/r_base.json';fs.writeFileSync('data/conv_f6/best.json',JSON.stringify(b,null,1));"
node scripts/eval_experiment.js f6 500 > data/experiments/f6_eval.log 2>&1
echo FERDIG >> data/experiments/f6.log
