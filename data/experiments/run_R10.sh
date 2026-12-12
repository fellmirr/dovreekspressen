#!/bin/zsh
cd "$(dirname "$0")/../.."
L=data/experiments/R10.log; : > $L
step() { echo "$(date +%H:%M) $1" >> $L; }
step ruteplaner; rm -rf data/conv_R10; node scripts/converge_timetables.js --spec data/experiments/spec_R9.json --tag R10 --fast > data/experiments/R10_conv.log 2>&1
node scripts/assemble_R10.js >> $L 2>&1
step referanse; node scripts/select_ref.js >> $L 2>&1
step plan; node scripts/select_main.js >> $L 2>&1
step "F6-straff"; node scripts/f6_penalty.js >> $L 2>&1
step resultater; (cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1)
node scripts/pax_weights.js >> $L 2>&1
node scripts/sim_weighted.js 500 > data/experiments/sw_R10.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_R10.log 2>&1
step rapport; node scripts/make_report.js > /dev/null 2> data/experiments/report_R10.err && python3 scripts/build_report.py > /dev/null 2>> data/experiments/report_R10.err
step FERDIG
