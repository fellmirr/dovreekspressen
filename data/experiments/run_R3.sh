#!/bin/zsh
# Nattoget kjører nye fjerntog i 2033: alle ruteplaner på nytt. Først ekstra spor utover godsstrategien, så hovedvariantene.
cd "$(dirname "$0")/../.."
node scripts/verify_rust.js > data/experiments/verify_R3.log 2>&1
rm -rf data/conv_G1_* data/conv_G2_*
node scripts/explore_gods.js 1 2 > data/experiments/explore_gods_1.log 2>&1
REP_OFF=1000 node scripts/explore_gods.js 2 3 '[["Hovin"],["Tretten–Losna"],["Lundamo"],["Hovin","Tretten–Losna"],["Hovin","Dovre–Dombås"],["Tretten–Losna","Lundamo"],["Hovin","Lundamo"]]' > data/experiments/explore_gods_2.log 2>&1
rm -rf data/conv_R2
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_R2.json --tag R2 --fast > data/experiments/R2.log 2>&1
node scripts/assemble_R2.js >> data/experiments/R2.log 2>&1
cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1; cd ..
node scripts/sim_weighted.js 500 > data/experiments/sw_R2.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_R2.log 2>&1
node scripts/make_report.js > /dev/null 2> data/experiments/report_R2.err && python3 scripts/build_report.py > /dev/null 2>&1
echo FERDIG >> data/experiments/R3.log
