#!/bin/zsh
cd "$(dirname "$0")/../.."
echo GRUNNLINJE >> data/experiments/real.log
cd railsim-rs && RAILSIM_WFREIGHT=0.1 ./target/release/railsim sweep --spec ../data/experiments/spec_infra.json --out ../data/experiments/sweep_infra.json --n 300 --restarts 1 --start ../data/conv_real/start.json --base '{"planSimEntry":false,"optWide":true,"realTracks":true}' > ../data/experiments/sweep_infra.log 2>&1
echo FERDIG >> ../data/experiments/real.log
