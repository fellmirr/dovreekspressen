#!/bin/zsh
cd "$(dirname "$0")/../.."
L=data/experiments/fix13.log; : > $L
step() { echo "$(date +%H:%M) $1" >> $L; }
set -e
step referanse; node scripts/select_ref.js >> $L 2>&1
step plan; node scripts/select_main.js >> $L 2>&1
step "F6-straff"; node scripts/f6_penalty.js >> $L 2>&1
step resultater; (cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1)
node scripts/pax_weights.js >> $L 2>&1
step sim_weighted; node scripts/sim_weighted.js 500 > data/experiments/sw_fix13.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_fix13.log 2>&1
step FERDIG
