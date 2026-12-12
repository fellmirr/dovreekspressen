#!/bin/zsh
# Iterert lokalt søk for referansen og planen med pakken; evaluert på valgdagene og på to sett nye dager
cd "$(dirname "$0")/../.."
ILS=1 ILS_SMALL=1 STALE=4 RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_S.json --tag S > data/experiments/S.log 2>&1
node -e "const fs=require('fs');const f='data/conv_S/best.json';const b=JSON.parse(fs.readFileSync(f));b['ilsPlan|ref']=b['ilsRef|ref'];b['base|ref']=b['ilsRef|ref'];b['base|plan']='data/r_base.json';b['pakke|plan']=JSON.parse(fs.readFileSync('data/conv_P1/best.json'))['reH2|plan'];fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js S 500 > data/experiments/S_eval.log 2>&1
SEED0=50000 node scripts/eval_experiment.js S 500 > data/experiments/S_eval_nye.log 2>&1
echo FERDIG >> data/experiments/S.log
