#!/bin/zsh
# Etter gjennomgangen: kalibrering mot publisert rute, nye målinger og modell. Alt på nytt.
cd "$(dirname "$0")/../.."
L=data/experiments/R8.log; : > $L
step() { echo "$(date +%H:%M) $1" >> $L; }
step "dagens godstog"; (cd railsim-rs && cargo build --release > /dev/null 2>&1 && RAILSIM_WFREIGHT=0.1 ./target/release/railsim optimize --scenario today --out ../site/data/sim_tuned_today.json --opts '{}' --freight --robust --stops --restarts 1 --cold > /dev/null 2>&1)
step kalibrering; node scripts/recalibrate.js 200 --b 1 --a 0.9,1,1.1,1.15,1.2,1.25,1.3,1.4 > data/experiments/recal_R8.log 2>&1; grep -E "BEST|ADVARSEL|kant" data/experiments/recal_R8.log >> $L
step bygg; (cd railsim-rs && cargo build --release > /dev/null 2>&1); zsh scripts/build_wasm.sh >> $L 2>&1
step "dagens godstog igjen"; (cd railsim-rs && RAILSIM_WFREIGHT=0.1 ./target/release/railsim optimize --scenario today --out ../site/data/sim_tuned_today.json --opts '{}' --freight --robust --stops --restarts 1 --cold > /dev/null 2>&1)
step "fasit (ny kalibrering)"; node scripts/verify_rust.js > data/experiments/verify_R8_before.log 2>&1; node scripts/verify_rust.js --update > /dev/null 2>&1; node scripts/verify_rust.js | tail -1 >> $L; echo "kode $?" >> $L
step ruteplaner; rm -rf data/conv_R4; RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_R4.json --tag R4 --fast > data/experiments/R8_conv.log 2>&1
node scripts/assemble_R4.js >> $L 2>&1
step "F6-straff"; node scripts/f6_penalty.js >> $L 2>&1
step resultater; (cd railsim-rs && ./target/release/railsim results --n 500 > /dev/null 2>&1)
node scripts/pax_weights.js >> $L 2>&1
node scripts/sim_weighted.js 500 > data/experiments/sw_R8.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_R8.log 2>&1
step "ekstra spor"; rm -rf data/conv_G1_* data/conv_G2_*; node scripts/explore_gods.js 1 2 > data/experiments/explore_gods_1.log 2>&1
REP_OFF=1000 node scripts/explore_gods.js 2 3 '[["Nypan"],["Dovre–Dombås"],["Kongsvoll–Drivstua"],["Nypan","Dovre–Dombås"],["Nypan","Kongsvoll–Drivstua"],["Dovre–Dombås","Kongsvoll–Drivstua"]]' > data/experiments/explore_gods_2.log 2>&1
step vekt; node scripts/explore_weight.js 2 > data/experiments/explore_weight.log 2>&1
step "F6 luft"; node scripts/explore_f6slack.js 2 > data/experiments/explore_f6slack.log 2>&1
step Dombås; node scripts/explore_dombas.js 3 > data/experiments/explore_dombas.log 2>&1
step rapport; node scripts/make_report.js > /dev/null 2> data/experiments/report_R8.err && python3 scripts/build_report.py > /dev/null 2>&1
step FERDIG
