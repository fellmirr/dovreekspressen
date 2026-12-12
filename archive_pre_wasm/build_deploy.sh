#!/bin/zsh
# Bygger publiseringsmappen dist/ fra site/: rapporten blir forsiden (/), kartsimuleringen blir /kart, trafikksimulatoren /sim.
# Publiser: npx wrangler deploy  (wrangler.jsonc peker på dist/)
set -e
cd "$(dirname "$0")/.."
node scripts/make_report.js > /dev/null && python3 scripts/build_report.py
rm -rf dist && mkdir dist
cp -R site/img site/data dist/
cp site/*.js site/*.css dist/
cp site/rapport.html dist/index.html
cp site/index.html dist/kart.html
cp site/sim.html dist/sim.html
# lenker mellom sidene: rapport.html → /, index.html → /kart, sim.html → /sim
for f in dist/*.html; do
  sed -i '' -e 's|href="rapport.html"|href="/"|g' -e 's|href="index.html"|href="/kart"|g' -e 's|href="sim.html"|href="/sim"|g' "$f"
done
echo "dist/ klar: $(du -sh dist | cut -f1)"
