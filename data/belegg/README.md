# Belegg på F6 Oslo S–Trondheim S, 30. september–28. oktober 2026

`f6_belegg_2026-09-30_2026-10-28.json` har belegget per avgang for F6-togene 40–51 og nattogene 405/406 i fire uker høsten
2026, hentet fra setekartene i Entur. Tallene er gode nok til å se mønstre, men de er ikke offisiell statistikk.

## Datagrunnlag

- **Kilde:** seat finder (dovrebanen.app) henter setekartene for hver F6-avgang i begge retninger fra Entur
  (salgssystemet), på faste tidspunkter fra 14 dager til 2 minutter før avgang. 15 minutter før avgang hentes også ett
  setekart per strekning mellom to stopp. Hvert sete har tilstanden ledig, kan ikke velges, solgt eller stengt.
- **Periode med gode data:** avgangene 30. september–28. oktober 2026. Etter det stoppet innsamlingen like før avgang,
  så senere avganger er ikke med.
- **Omfang:** 308 avganger. 302 er fullstendige (`fullstendig: true`).
- **Hull:** ingen hele dager mangler. Seks avganger mangler setekart per strekning: 49 6. oktober, 43 og 47
  10. oktober, og 51, 405 og 406 28. oktober (listen `hull`). De har tall for hele strekningen, men er holdt utenfor
  sammendragene.
- **Rutetabell i perioden:** 12 avganger mandag–fredag og 10 på søndag (ikke 40 og 45). Lørdag var det fire: 42, 43, 47
  og 48, og ingen nattog.

## Metode

1. **Kapasitet (`seter`, `plus_seter`):** alle seter i setekartene for vognene toget hadde den dagen. Plus er seter merket
   som premium i setekartet. Et type 73-sett har 197 seter (39 Plus). Lok og B5 har 195 seter i grunnstammen (27 Plus) og
   forsterkes på 44 og 47 til 261–399.
2. **Belegg (`solgt_travleste_strekning`):** for hver strekning mellom to stopp, antall seter som var solgt 15 minutter
   før avgang. Tallet er summert over vognene, og den høyeste strekningen er togets belegg. Vogner som ikke fikk eget
   strekningskart, hadde samme antall ledige seter som i kartet for hele strekningen. For dem brukes det kartet.
3. **Salgsstopp:** like før avgang går noen seter fra «kan ikke velges» til «solgt» fordi salget stenger, ikke fordi
   de blir kjøpt. Et sete som har endret seg slik i løpet av de siste 20 minuttene, regnes ikke som solgt.
4. **Sammendrag (`per_tog`):** snitt, median og 90-persentil per tog, i alt og per dagtype. Dagtypene er hverdag
   (mandag–torsdag), fredag, lørdag, søndag og `type73_dag`. Med andel over 80 % og 95 %, avganger over 230 seter og
   antall seter som dekker 90-persentilen.
5. **Per vogn (`vogner`, `vogntyper`):** tall fra kartet for hele strekningen. Se forbeholdene.

## Struktur i JSON-filen

| Felt | Innhold |
|---|---|
| `source`, `periode`, `laget` | Kilde, periode og dato filen ble laget |
| `definisjoner` | Hva hvert felt betyr |
| `avganger_i_planen` | Togene ved avgangstidene planen beholder: Oslo S 08.02 = 43, 14.02 = 47, 18.02 = 51; Trondheim S 09.52 = 44, 13.06 = 46, 15.27 = 48 |
| `hull` | Avganger uten setekart per strekning |
| `per_tog` | Sammendrag per tog |
| `vogntyper` | Seter, Plus-seter og andel solgt per vogntype |
| `avganger` | Én post per avgang: materiell, seter, travleste strekning, solgt per strekning (`solgt_per_strekning`) og per vogn |

## Hovedfunn

- **44 (Trondheim S 09.52) og 47 (Oslo S 14.02)** er de eneste avgangene som i dag trenger mer enn ~230 seter.
  Belegget var over 230 seter på 13 av 25 avganger for 44 og 16 av 28 for 47, med p90 385 og 387 seter. 42 på lørdager
  var også over 230 alle fire gangene.
- **De andre avgangene** går stort sett med 191–197 seter (43 og 48 noen få ganger med 207–231) og kan ikke vise mer
  enn det. 230 seter er nok for det som selges i
  dag, men de er ofte utsolgt på fredager og søndager (93–99 % på travleste strekning).
- **Travleste strekning** er nesten alltid strekningen mellom Hamar og Oslo S.
- **Fredager og søndager** er de travle dagene. Type 73-dagene var ikke travlere for reisende enn andre hverdager.

## Forbehold

- **Bare reserverte seter:** setekartet viser seter solgt med plassreservasjon. Reisende uten setereservasjon ser vi
  ikke, og heller ikke avbestillinger rett før avgang eller reisende som ikke møter opp.
- **Hele strekningen undervurderer belegget:** i kartet for hele strekningen ser et sete som er solgt for bare en del av
  den, ut til å vises som «kan ikke velges», ikke som «solgt». Derfor er `solgt_helt_kart` og tallene per vogn for lave.
  Bruk dem til sammenligning, ikke som belegg.
- **Fulle tog viser ikke etterspørselen:** når toget er utsolgt, er beleggstallet lik kapasiteten. For tog med
  `seter_for_p90_er_minimum: true` er `seter_for_p90` et minimum.
- **Grove strekninger sør for Hamar:** strekningskartene skiller ikke stoppene mellom Hamar og Oslo S (Eidsvoll,
  Oslo lufthavn, Lillestrøm). Strekningen Hamar–Oslo S er derfor én strekning.
- **Nattog (405/406):** bare sitteplasser, ikke sovekupeer.
- **Plus:** basert på premium-feltet i setekartet. At det er SJ Plus, er antatt.
- **Kort periode:** fire uker om høsten, med høstferie i begynnelsen av oktober. Jul, påske, sommer og vintersesong er
  ikke med.
