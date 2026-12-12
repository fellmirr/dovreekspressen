#!/bin/zsh
# Ny grunnlinje med ekte spor, så screening av sportiltak (startet etter Trønderbane-forsøket)
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/tr.log 2>/dev/null; do sleep 30; done
node scripts/converge_timetables.js --spec data/experiments/spec_real.json --tag real > data/experiments/real.log 2>&1
node -e "
const fs=require('fs');const b=JSON.parse(fs.readFileSync('data/conv_real/best.json'));
const o={ref:JSON.parse(fs.readFileSync(b['real|ref'])).ref,plan:JSON.parse(fs.readFileSync(b['real|plan'])).plan};
fs.writeFileSync('data/conv_real/start.json',JSON.stringify(o));
fs.mkdirSync('data/conv_realpair',{recursive:true});fs.writeFileSync('data/conv_realpair/best.json',JSON.stringify({'real|ref':b['real|ref'],'realpair|plan':b['realpair|plan']}));"
node scripts/eval_experiment.js real 500 > data/experiments/real_eval.log 2>&1
node scripts/eval_experiment.js realpair 500 > data/experiments/realpair_eval.log 2>&1
echo GRUNNLINJE >> data/experiments/real.log
cd railsim-rs && RAILSIM_WFREIGHT=0.1 ./target/release/railsim sweep --spec ../data/experiments/spec_infra.json --out ../data/experiments/sweep_infra.json --n 300 --restarts 1 --start ../data/conv_real/start.json --base '{"planSimEntry":false,"optWide":true,"realTracks":true}' > ../data/experiments/sweep_infra.log 2>&1
echo FERDIG >> ../data/experiments/real.log
