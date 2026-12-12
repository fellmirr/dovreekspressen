#!/bin/zsh
# Hovedoppsettet: godsstrategiens grunnalternativ i begge, møtetid 6,4, ingen ekstra spor. Alle varianter, også ERTMS.
cd "$(dirname "$0")/../.."
rm -rf data/conv_R4
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_R4.json --tag R4 --fast > data/experiments/R4.log 2>&1
node scripts/assemble_R4.js >> data/experiments/R4.log 2>&1
echo FERDIG >> data/experiments/R4.log
