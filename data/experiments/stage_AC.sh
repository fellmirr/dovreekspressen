#!/bin/zsh
# Ruteplaner med de faste grepene (lange spor, forkjørsrett, 20 min-regelen) for Trønderbane-variantene, Hamar–Moelv og Hamar–Lillehammer
cd "$(dirname "$0")/../.."
RAILSIM_WFREIGHT=0.1 node scripts/converge_timetables.js --spec data/experiments/spec_AC.json --tag AC > data/experiments/AC.log 2>&1
echo FERDIG >> data/experiments/AC.log
