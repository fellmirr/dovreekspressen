#!/bin/zsh
cd "$(dirname "$0")/../.."
L=data/experiments/R9b.log; : > $L
step() { echo "$(date +%H:%M) $1" >> $L; }
step referanse; node scripts/select_ref.js >> $L 2>&1
step plan; node scripts/select_main.js >> $L 2>&1
step "F6-straff"; node scripts/f6_penalty.js >> $L 2>&1
step resultater; (cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1)
node scripts/pax_weights.js >> $L 2>&1
node scripts/sim_weighted.js 500 > data/experiments/sw_R9b.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_R9b.log 2>&1
step rapport; node scripts/make_report.js > /dev/null 2> data/experiments/report_R9b.err && python3 scripts/build_report.py > /dev/null 2>> data/experiments/report_R9b.err
step FERDIG
