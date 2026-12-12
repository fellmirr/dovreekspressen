#!/bin/zsh
# Hovedresultatet på nytt med ny kalibrering; ruteplan valgt etter punktlighet vektet etter reisende
cd "$(dirname "$0")/../.."
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js > data/conv/run.log 2>&1
cd railsim-rs && RAILSIM_WFREIGHT=0.1 ./target/release/railsim optimize --scenario today --out ../site/data/sim_tuned_today.json --opts '{}' --freight --robust --stops --restarts 1 --cold > /dev/null 2>&1
./target/release/railsim results --n 500 > ../data/conv/results.log 2>&1; cd ..
mkdir -p data/conv_main && node -e "
const fs=require('fs');fs.writeFileSync('data/conv_main/best.json',JSON.stringify({'base|ref':'data/r_base.json','base|plan':'data/r_base.json'}));"
node scripts/eval_experiment.js main 500 > data/experiments/main_eval.log 2>&1
echo FERDIG >> data/conv/run.log
