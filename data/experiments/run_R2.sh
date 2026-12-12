#!/bin/zsh
# Ny kalibrering og alle ruteplaner på nytt. Starter når AC og after_AC er ferdige.
cd "$(dirname "$0")/../.."
cd railsim-rs && RAILSIM_WFREIGHT=0.1 ./target/release/railsim optimize --scenario today --out ../site/data/sim_tuned_today.json --opts '{}' --freight --robust --stops --restarts 1 --cold > /dev/null 2>&1; cd ..
node scripts/recalibrate.js 80 > data/experiments/recal.log 2>&1 && zsh scripts/build_wasm.sh >> data/experiments/recal.log 2>&1
cd railsim-rs && cargo build --release > /dev/null 2>&1 && RAILSIM_WFREIGHT=0.1 ./target/release/railsim optimize --scenario today --out ../site/data/sim_tuned_today.json --opts '{}' --freight --robust --stops --restarts 1 --cold > /dev/null 2>&1; cd ..
node scripts/verify_rust.js > data/experiments/verify_R2.log 2>&1
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_R2.json --tag R2 --fast > data/experiments/R2.log 2>&1
node scripts/assemble_R2.js >> data/experiments/R2.log 2>&1
cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1; cd ..
node scripts/sim_weighted.js 500 > data/experiments/sw_R2.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_R2.log 2>&1
node scripts/make_report.js > /dev/null 2> data/experiments/report_R2.err && python3 scripts/build_report.py > /dev/null 2>&1
echo FERDIG >> data/experiments/R2.log
