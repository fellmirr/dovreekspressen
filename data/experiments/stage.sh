#!/bin/zsh
# Kjør ett forsøk: node stage.sh <tag>  (spec_<tag>.json), evaluer vektet etter reisende over 500 dager mot egen eller hovedreferanse
cd "$(dirname "$0")/../.."
T=$1
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_$T.json --tag $T > data/experiments/$T.log 2>&1
node -e "const fs=require('fs');const f='data/conv_$T/best.json';const b=JSON.parse(fs.readFileSync(f));b['base|ref']='data/r_base.json';fs.writeFileSync(f,JSON.stringify(b,null,1));"
node scripts/eval_experiment.js $T 500 > data/experiments/${T}_eval.log 2>&1
echo FERDIG >> data/experiments/$T.log
