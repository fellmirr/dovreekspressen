# Dovreekspressen

Kan et krengetog kjøre Oslo S–Trondheim S på 5 timer og 30 minutter på Dovrebanen? Dette er Håkon Harnes’ forslag, med rutetabeller, trafikksimulering og en samfunnsøkonomisk analyse.

[Les rapporten](https://dovreekspressen.org/) · [Prøv trafikksimulatoren](https://dovreekspressen.org/sim) · [Se hvordan animasjonen er laget](scripts/dovre/README.md)

![Illustrasjon av et krengetog av type 73A ved Vålåsjø](site/img/vaalasjoe.jpg)

*Vålåsjø på Dovrefjell. Terreng © Kartverket via Mapzen Terrain Tiles. Sportrasé © OpenStreetMap-bidragsytere. [Kilder og vilkår](KILDER.md).*

## Kjør lokalt

Last ned prosjektet eller klon det med Git. Rapporten, videoene og WebAssembly-modulen er ferdig bygd og følger med.

```sh
git clone https://github.com/fellmirr/dovreekspressen.git
cd dovreekspressen
python3 -m http.server 8765 --bind 127.0.0.1 --directory site
```

Åpne [rapporten](http://127.0.0.1:8765/rapport.html) eller [simulatoren](http://127.0.0.1:8765/sim.html). Enkelte kart, skrifter og nettleserbiblioteker hentes over nettet.

## Finn fram i prosjektet

| Del | Filer |
| --- | --- |
| Rapport, tekst, figurer og kilder | [scripts/make_report.js](scripts/make_report.js) og [scripts/build_report.py](scripts/build_report.py) |
| Regnemodell og transportanalyse | [site/model.js](site/model.js) og [site/ntm.js](site/ntm.js) |
| Simulator i nettleseren | [site/sim.html](site/sim.html), [site/sim.js](site/sim.js) og [site/sim.css](site/sim.css) |
| Simuleringsmotor og WebAssembly | [railsim-rs/](railsim-rs/), [railsim-wasm/](railsim-wasm/) og [site/railsim_wasm.js](site/railsim_wasm.js) |
| Grunnlagsdata, forsøk og resultater | [data/](data/), [beleggsdata](data/belegg/README.md) og [site/data/](site/data/) |
| Modell, terreng, lys og snø | [Blender-filen](scripts/dovre/Type73.blend) og [Python og C++](scripts/dovre/) |

## Bygg rapporten

Kjør fra prosjektroten med Node.js og Python 3. Endre teksten i `scripts/make_report.js`. Skriptene overskriver de genererte HTML-filene. De bruker lagrede beregningsresultater, slik at du kan bygge rapporten uten å kjøre simuleringene på nytt.

```sh
node scripts/make_report.js
python3 scripts/build_report.py
```

## Bygg og test simulatoren

[Rust-motoren](railsim-rs/src/lib.rs) bygger infrastrukturen og ruteplanene og simulerer trafikken. [Kommandolinjeverktøyet](railsim-rs/src/main.rs) bruker motoren direkte til optimering og analyse. I nettleseren kjører samme motor som [WebAssembly](railsim-wasm/src/lib.rs). [JavaScript-adapteren](site/railsim_wasm.js) laster modulen og gjør resultatene tilgjengelige for visningen.

Bruk en Rust-verktøykjede som støtter 2024-utgaven. Testen sammenligner Rust-motoren og WebAssembly-modulen med lagrede ankomsttider i 37 tilfeller. Den neste testen kontrollerer togsett, rutetillegg og passasjervekter og sammenligner WebAssembly med rapporten over 500 dager per hovedscenario.

```sh
cargo build --locked --release --manifest-path railsim-rs/Cargo.toml
node scripts/verify_rust.js
node scripts/verify_report.js
```

Ved endringer i motoren bygger du også nettleserversjonen med rustup og zsh før du kjører testen igjen.

```sh
rustup target add wasm32-unknown-unknown
zsh scripts/build_wasm.sh
node scripts/verify_rust.js
```

## Beregn resultatene på nytt

Kjør dette i en egen arbeidskopi etter at du har bygd Rust-motoren. Skriptet overskriver ruteplaner, modellparametere, simuleringsresultater og rapporten.

```sh
zsh scripts/recalculate.sh
```

Skriptet velger referansen og planen fra lagrede ruteforslag i `data/conv_*`. Det simulerer 500 dager for rapporten og 200 dager for fordelingene i nettleseren. Begge bruker [samme passasjertall](site/data/pax_weights.json).

[Supplerende analyser](data/experiments/) av kryssingsspor, forsinkelser og rutetillegg er lagret separat. Kjør `node scripts/sensitivity.js` for å gjenta dem og bygg rapporten på nytt. Skriptet finjusterer to ruteplaner per oppsett og beregner nåverdien separat for hver av dem. [Utvalget av F6-avganger](scripts/select_ord2.js) bruker også tidligere ruteforslag.

## Lisens

Prosjektets egen kode, rapporttekst, modell og egenproduserte deler av animasjonen deles under [MIT-lisensen](LICENSE). **Enkelte bilder har uavklarte rettigheter og er ikke omfattet av MIT.** Se [bilder, data og tredjepartsvilkår](KILDER.md) før viderebruk.
