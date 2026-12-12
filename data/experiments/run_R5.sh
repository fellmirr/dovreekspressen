#!/bin/zsh
# Etter retting av modellen (ventekostnad, F6-straff uten nattog): nye vekter, resultater og forsøkene med ekstra spor og vekt.
cd "$(dirname "$0")/../.."
node scripts/sim_weighted.js 500 > data/experiments/sw_R5.log 2>&1 && cp data/sim_weighted.json site/data/sim_weighted.json
node scripts/build_sim_dist.js 200 > data/experiments/dist_R5.log 2>&1
rm -rf data/conv_G1_* data/conv_G2_*
node scripts/explore_gods.js 1 2 > data/experiments/explore_gods_1.log 2>&1
REP_OFF=1000 node scripts/explore_gods.js 2 3 '[["Dovre–Dombås"],["Øyer–Tretten"],["Soknedal–Støren"],["Dovre–Dombås","Øyer–Tretten"],["Dovre–Dombås","Soknedal–Støren"],["Øyer–Tretten","Soknedal–Støren"]]' > data/experiments/explore_gods_2.log 2>&1
node scripts/explore_weight.js 2 > data/experiments/explore_weight.log 2>&1
echo FERDIG > data/experiments/R5.done
