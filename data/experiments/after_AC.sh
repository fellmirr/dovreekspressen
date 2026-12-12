#!/bin/zsh
# Etter AC: samle ruteplaner, lag tallene til rapporten og fordelingene til simulatoren, bygg rapporten
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/AC.log 2>/dev/null; do sleep 20; done
node scripts/assemble_AC.js && cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1; cd ..
node scripts/sim_weighted.js 500 > data/experiments/sw2.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist.log 2>&1
node scripts/make_report.js > /dev/null && python3 scripts/build_report.py > /dev/null 2>&1
echo FERDIG >> data/experiments/after_AC.log
