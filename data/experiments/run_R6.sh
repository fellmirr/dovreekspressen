#!/bin/zsh
# Hovedoppsettet med møtetid 0: alle varianter på nytt, så resultater, vekter, fordelinger og rapport.
cd "$(dirname "$0")/../.."
rm -rf data/conv_R4
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_R4.json --tag R4 --fast > data/experiments/R6.log 2>&1
node scripts/assemble_R4.js >> data/experiments/R6.log 2>&1
cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1; cd ..
node scripts/sim_weighted.js 500 > data/experiments/sw_R6.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_R6.log 2>&1
node scripts/make_report.js > /dev/null 2> data/experiments/report_R6.err && python3 scripts/build_report.py > /dev/null 2>&1
echo FERDIG >> data/experiments/R6.log
