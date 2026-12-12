#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/R3.log 2>/dev/null; do sleep 30; done
rm -rf data/conv_G2_*
REP_OFF=1000 node scripts/explore_gods.js 2 3 '[["Dovre–Dombås"],["Øyer–Tretten"],["Soknedal–Støren"],["Dovre–Dombås","Øyer–Tretten"],["Dovre–Dombås","Soknedal–Støren"],["Øyer–Tretten","Soknedal–Støren"]]' > data/experiments/explore_gods_2.log 2>&1
