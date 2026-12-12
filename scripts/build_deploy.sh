#!/bin/zsh
# Bygger publiseringsmappen dist/ fra site/: rapporten blir forsiden (/), trafikksimulatoren /sim. Gamle lenker til /kart sendes til /sim.
# Publiser: npx wrangler deploy  (wrangler.jsonc peker på dist/)
set -e
cd "$(dirname "$0")/.."
node scripts/make_report.js > /dev/null && python3 scripts/build_report.py
rm -rf dist && mkdir dist
cp -R site/img site/data dist/
cp site/*.js site/*.css site/*.wasm dist/   # railsim.wasm: Rust-motoren for /sim (scripts/build_wasm.sh)
cp site/rapport.html dist/index.html
printf '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/sim"><title>Trafikksimulator</title><a href="/sim">Trafikksimulator</a>\n' > dist/kart.html
cp site/sim.html dist/sim.html
# lenker mellom sidene: rapport.html → /, sim.html → /sim
for f in dist/*.html; do
  sed -i '' -e 's|href="rapport.html"|href="/"|g' -e 's|href="sim.html"|href="/sim"|g' "$f"
done
echo "dist/ klar: $(du -sh dist | cut -f1)"
