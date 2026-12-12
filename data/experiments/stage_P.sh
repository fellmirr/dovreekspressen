#!/bin/zsh
# Gjentak med andre startpunkter (RSEED_OFF) for å skille virkning fra støy i optimeringen
cd "$(dirname "$0")/../.."
for R in 1 2; do
  RSEED_OFF=$((R*100)) RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_P.json --tag P$R > data/experiments/P$R.log 2>&1
  node -e "const fs=require('fs');const f='data/conv_P$R/best.json';const b=JSON.parse(fs.readFileSync(f));b['base|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
  node scripts/eval_experiment.js P$R 500 > data/experiments/P${R}_eval.log 2>&1
done
echo FERDIG >> data/experiments/P2.log
