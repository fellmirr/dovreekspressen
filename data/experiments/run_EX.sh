#!/bin/zsh
cd "$(dirname "$0")/../.."
until grep -q FERDIG data/experiments/R2.log 2>/dev/null; do sleep 30; done
node scripts/explore_loops.js > data/experiments/explore.log 2>&1
echo FERDIG >> data/experiments/explore.log
