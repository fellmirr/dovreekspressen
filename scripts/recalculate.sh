#!/bin/zsh
# Bruk lagrede kandidater. Kjør fra en ren arbeidskopi med den bygde Rust-motoren.
set -eu
cd "$(dirname "$0")/.."
node scripts/assemble_routes.js
node scripts/select_ref.js
node scripts/select_main.js
node scripts/f6_penalty.js
(cd railsim-rs && ./target/release/railsim results --n 500)
node scripts/pax_weights.js
node scripts/sim_weighted.js 500
node scripts/build_sim_dist.js 200
node scripts/make_report.js
python3 scripts/build_report.py
