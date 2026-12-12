# Bilder, data og tredjepartsvilkår

[MIT-lisensen](LICENSE) gjelder det Håkon Harnes selv har rett til å lisensiere. Tredjepartsinnhold beholder sine egne vilkår.

## Bilder

Disse tre bearbeidingene er **unntatt fra MIT**. Tillatelse til publisering og viderebruk er foreløpig ikke avklart. Inkludering her gir ingen tillatelse til å bruke dem videre.

| Fil | Originalfoto ifølge prosjektets bildekreditering |
| --- | --- |
| `site/img/anlegg.jpg` | Njål Svingheim, Jernbanedirektoratet |
| `site/img/avslutning.jpg` | Geir A. Granviken |
| `site/img/hero.jpg` | Simon Skjelvik Brandseth, NRK. Tidligere forsidebilde |

Øvrige illustrasjoner i rapporten har egne krediteringer.

- `site/img/dombas.jpg` er en akvarell etter [Jan-Tore Egges fotografi](https://commons.wikimedia.org/wiki/File:Tunneler_nord_for_Domb%C3%A5s_stasjon.jpg). Bearbeidingen deles under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- `site/img/hjerkinn.jpg` er en akvarell etter [Morten Jensens fotografi](https://commons.wikimedia.org/wiki/File:Hjerkinn_2009_(9050540644).jpg). Krediter fotografen og oppgi at bildet er bearbeidet, i samsvar med [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
- `site/img/kontorvogn.jpg` er delt under [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
- Filene med navn som begynner med `vaalasjoe` og filmen i `preview/` er laget for prosjektet. Se [animasjonens dokumentasjon](scripts/dovre/README.md) for referansebilder, terreng og sportrasé.

## Data

- Kartgrunnlag og sportrasé i `data/raw/` og `site/data/route.json` bygger på © [OpenStreetMap-bidragsytere](https://www.openstreetmap.org/copyright) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [Byggeskriptet](scripts/build_route.py) viser bearbeidingen.
- Høydedata for Vålåsjø er fra © Kartverket via [Mapzen Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- Rutetidene i `data/entur/` er fra Entur AS, hentet gjennom Journey Planner. Se [Enturs vilkår for åpne data](https://developer.entur.org/pages-intro-setup-and-access/) og [Norsk lisens for offentlige data](https://data.norge.no/nlod/no/2.0).
- Tallene i `data/belegg/` er egne opptellinger fra setekart. Se [metode og begrensninger](data/belegg/README.md). Tallene er ikke offisiell statistikk.
- Se også [metode og forutsetninger i rapporten](https://dovreekspressen.org/#metode).

## Programvare

Rust-avhengighetene er angitt i [Cargo.lock](railsim-wasm/Cargo.lock). Se [lisensene for avhengighetene](third_party/). Eksterne karttjenester, skrifter og biblioteker som nettsidene henter ved visning, har egne vilkår.
