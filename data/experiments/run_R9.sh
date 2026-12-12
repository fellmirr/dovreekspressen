#!/bin/zsh
cd "$(dirname "$0")/../.."
L=data/experiments/R9.log; : > $L
step() { echo "$(date +%H:%M) $1" >> $L; }
step bygg; (cd railsim-rs && cargo build --release > /dev/null 2>&1); zsh scripts/build_wasm.sh >> $L 2>&1
step "fasit (220 m fjerntog)"; node scripts/verify_rust.js > data/experiments/verify_R9_before.log 2>&1; node scripts/verify_rust.js --update > /dev/null 2>&1; node scripts/verify_rust.js | tail -1 >> $L
step ruteplaner; rm -rf data/conv_R9; RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_R9.json --tag R9 --fast > data/experiments/R9_conv.log 2>&1
node scripts/assemble_R9.js >> $L 2>&1; node scripts/select_main.js >> $L 2>&1
step "F6-straff"; node scripts/f6_penalty.js >> $L 2>&1
step resultater; (cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1)
node scripts/pax_weights.js >> $L 2>&1
node scripts/sim_weighted.js 500 > data/experiments/sw_R9.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_R9.log 2>&1
step rapport; node scripts/make_report.js > /dev/null 2> data/experiments/report_R9.err && python3 scripts/build_report.py > /dev/null 2>> data/experiments/report_R9.err
step FERDIG
