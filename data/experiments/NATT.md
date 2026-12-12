# Nattarbeid 25.11.2026: billige grep for punktligheten

## Morgenoppsummering (oppdatert 08:25)
**Kort:** Vi har ikke funnet noe billig som tar tapet til null. Den beste billige pakken, en vanlig togledelsesregel og 2 min luft for RE10 på Hamar, tar tapet fra −2,2 til rundt −1,2 pp. Bare dobbeltspor Hamar–Lillehammer gir en forbedring mot referansen.

| Variant (vektet etter reisende, 500 dager) | Tap mot referansen | Kostnad |
|---|---|---|
| Planen som i dag (ny kalibrering) | −2,2 pp | – |
| **Ekspressen mister forkjørsretten ved 20 min forsinkelse** | **−1,5 pp** | ingen (togledelse) |
| **+ 2 min luft for RE10 på Hamar** | **−1,2 pp** | ingen; 2 min lengre reise for RE10 forbi Hamar |
| + RE10 flyttes enkeltvis og samtidig innkjøring på seks stasjoner Hamar–Lillehammer | −1,2 til −1,4 pp | rundt 0,55 mrd. kr |
| + dobbeltspor Brumunddal–Moelv (14 km) | −0,9 til −1,1 pp | flere mrd. kr |
| + dobbeltspor Hamar–Moelv (26 km) | −0,6 pp | 5–17 mrd. kr |
| + dobbeltspor hele Hamar–Lillehammer (58 km) | **+0,3 pp** | ambisjonsnivå 2 |

- Tallene for hovedresultatet og 20-minuttersregelen holder på 500 nye, uavhengige dager (−2,2 og −1,5). Usikkerheten mellom dager er ±0,3; optimeringen kan gi rundt ±0,3 i tillegg.
- **Tapet sitter mest i RE10 Hamar–Lillehammer**, som har flest reisende (300 per avgang). En ekspress med absolutt forkjørsrett bryter RE10-mønsteret på enkeltsporet. Forsinkelser fra Oslo forklarer bare rundt 0,5 pp av det.
- **Ikke hjulpet:** F6 foran regiontogene, videre grenser for flytting, andre F6-avganger, andre steder for de lange sporene, RE10/R70 venter ikke på sen ekspress (flytter bare forsinkelsen til ekspressen), luft for ekspressen på Hamar, høyere rutetillegg, skjerming gjennom Oslo, vekter etter reisende i optimeringen, korte dobbeltspor (Rudshøgda–Moelv, Hamar–Brumunddal, Moelv–Brøttum).
- **Rettet i natt:** ruteplanen velges etter vektet punktlighet (ikke optimeringens kostnad); godstogene i dagens ruteplan optimeres, og forsinkelsene er kalibrert på nytt; ekte antall spor på Oppdal, Otta, Støren og Dombås.
- Radene med samtidig innkjøring og dobbeltspor er målt på de samme dagene som ruteplanen ble valgt på, og er trolig 0,2–0,3 pp for gunstige.
- **Til beslutning:** Skal planen ta inn 20 min-regelen og luften for RE10? Ekspressen går fra 81 til rundt 80 % i rute, men flere reisende kommer fram i tide. Rapporten er ikke endret; hovedresultatet i data/sim_results.json er planen uten regelen.
- Tallene i tabellen er målt på 500 uavhengige dager (andre dager enn dem ruteplanen ble valgt på). På de samme dagene som valget så luften for RE10 ut som −1,0; på nye dager −1,2. Mer luft (3–4 min) ga dårligere tall, trolig fordi optimeringen havner i et dårligere lokalt optimum.
- **Anbefalt pakke:** 20 min-regelen og 2 min luft for RE10 på Hamar. Begge er billige og vanlige. Tapet går fra −2,2 til rundt −1,2 pp.

## Logg

Mål: tapet i punktlighet mot referansen, **vektet etter reisende**, nær null eller positivt. Ekspresskonseptet ligger fast.
Vekter (data/pax_weights.json): F6 fra setekart (~174, beholdte avganger ×1,12 i planen), ekspressen 153, RE10 300, R60 60, R70 25, nattog 120.

## 00:55 Utgangspunkt
- Hovedresultat før natten (gammel kalibrering, ekte spor, valgt etter punktlighet): referanse 88,4 %, planen 87,0 % vektet, **tap −1,4 pp**. Per tog −2,0 pp.
- Ikke hjulpet: samtidig innkjøring overalt, takt for ekspressen, R70 foran R60, flytte R60, færre tog på Trønderbanen, F6-regler (slipp sen ekspress, buffer), 24 enkeltspor.
- Sanity: dobbeltspor Hamar–Lillehammer og Støren–Trondheim gir 0,0 pp.

## 01:10 Rettet i natt
- Konvergensskriptet velger nå ruteplan etter punktlighet vektet etter reisende (scripts/select_by_punct.js), ikke optimeringens kostnad.
- Dagens situasjon: godstogene optimeres nå som i referansen og planen (site/data/sim_tuned_today.json). Avviket fra ruteplanen gikk fra 42 til 2,5 min.
- Forsinkelsene kalibrert på nytt (færre, men større): F6 78,7 % (Bane NOR 77,8), R70 81,6 % (84,8), RE10 85,3 % (81,7, Asker–Oslo mangler).
- Hovedresultatet optimeres på nytt med ny kalibrering (kjører).

## 01:25 Neste forsøk (bygget inn, JS og Rust like)
- A: F6 foran regiontogene (`prioF6`), og videre grenser for flytting (`optWider`: ekspressen ±60, F6 ±90). Både referansen og planen.
- B: andre F6-avganger beholdes (`keepF6`), tog 44 og 47 fast.
- C: de tre lange kryssingssporene et annet sted (`planLoopsAt`), samme antall og kostnad.

## 02:20 Hovedresultat med ny kalibrering
- Dagens situasjon: F6 76,8 % (Bane NOR 77,8), R70 80,1 % (84,8), RE10 85,1 % (81,7).
- Referansen 85,3 %, planen 83,1 % vektet etter reisende: **tap −2,2 pp** (per tog −2,3 ± 0,3). Ekspressen 80,8 %, F6 78 → 69 %.
- Tapet er større enn med gammel kalibrering (−1,4). Den nye kalibreringen har færre, men større forsinkelser, og da koster forkjørsretten mer: når ekspressen er sen, venter F6 og regiontogene lenger.
- Lagret i data/sim_results.json og site/data (rapporten er ikke endret). Startet forsøk A.

## 02:40 Forsøk A: ingen gevinst
| Variant | Referanse | Planen | Tap (vektet) |
|---|---|---|---|
| Hovedresultat | 85,3 | 83,1 | −2,2 |
| F6 foran regiontogene (begge) | 83,4 | 81,1 | −2,2 (og −4,2 mot hovedreferansen) |
| Videre grenser for flytting | 85,2 | 83,1 | −2,2 |
- F6 foran regiontogene gjør alt verre: regiontogene og godstogene venter mer, og F6 vinner lite. Forkastet.
- Videre grenser endrer ingenting: optimeringen finner ikke bedre minutter lenger ut. Forkastet.
- Startet B (andre F6-avganger), C (lange spor andre steder) og D (ekspressen mister forkjørsretten ved 15/20 min, 3 min luft på Hamar) etter hverandre.

## 03:15 Hvor tapet sitter, vektet etter reisende (hovedresultatet, 150 dager)
| Reisende ikke i rute per dag | Referanse | Planen | Endring |
|---|---|---|---|
| RE10 | 2 994 | 3 352 | **+358** |
| Ekspressen | – | 160 | +160 |
| R70 | 756 | 855 | +99 |
| R60 | 74 | 106 | +32 |
| F6 | 367 | 360 | −7 |
- **RE10 er den største posten** (300 reisende per avgang, 72 avganger). Den uplanlagte ventingen skjer på enkeltsporet Hamar–Lillehammer: Rudshøgda, Moelv, Brumunddal, Bergseng, Jessnes. RE10 venter mer på ekspressen og på andre RE10 (forstyrret møtemønster).
- Nytt grep bygget inn: RE10 kan flyttes enkeltvis ±10 min (`moveRE`), også togene i mønsteret (shift virker nå på mønstertog; JS og Rust like).
- Forsøk E i kø etter D: `moveRE` (referanse og plan), samtidig innkjøring på de seks stasjonene Hamar–Lillehammer som mangler det (bare planen, rundt 0,55 mrd. kr med påslag), og begge.

## 03:30 Forsøk B, C og D (tap vektet etter reisende mot hovedreferansen 85,3 %; hovedresultatet −2,2)
| Forsøk | Tap | Ekspressen | Kommentar |
|---|---|---|---|
| **Ekspressen mister forkjørsretten ved 20 min forsinkelse** | **−1,5** | 79 % | beste hittil |
| Samme ved 15 min | −1,5 | 77 % | |
| Lange spor Dombås, Kongsvoll, Berkåk | −2,0 | 80 % | som hovedresultatet, innenfor støyen |
| 3 min luft for ekspressen på Hamar | −2,1 | 83 % | ekspressen bedre, de andre ikke |
| Beholde F6 Oslo 16.02 i stedet for 18.02 | −2,4 | | |
| Beholde F6 Trondheim 08.17 i stedet for 13.06 | −2,5 | | |
| Lange spor Otta, Hjerkinn, Oppdal | −2,6 | 76 % | |
| Lange spor Dombås, Ulsberg, Hovin | −2,7 | | |
| Beholde F6 Oslo 10.02 i stedet for 08.02 | −3,3 | | |
- Å la ekspressen slippe forkjørsretten når den er 15–20 min forsinket gir rundt 0,7 pp. Det er vanlig togledelse og koster ingenting. Ekspressen faller bare litt (81 → 79 %), fordi de som ellers ville ventet på den, er flere.
- Dagens valg av F6-avganger og lange spor (Dombås, Fokstua, Berkåk) står seg.
- Neste: E (RE10 flyttes enkeltvis, samtidig innkjøring Hamar–Lillehammer) kjører nå. Så kombinasjoner med forkjørsrett som faller ved 20 min.

## 04:00 Forsøk E: ingen gevinst
| Forsøk | Tap |
|---|---|
| RE10 flyttes enkeltvis ±10 min (referanse og plan) | −2,5 |
| Samtidig innkjøring på seks stasjoner Hamar–Lillehammer (planen) | −2,1 |
| Begge | −2,2 |
- Det er ikke møtestedene som er problemet, men at ekspressen ofte kommer sent fra Oslo-området (27 % av avgangene, i snitt 20 min) og bryter RE10-mønsteret. Derfor hjelper det at forkjørsretten faller ved 20 min.
- Nytt grep bygget inn: `expYield` — et togslag holdes ikke igjen for en ekspress som er mer enn X min forsinket (JS og Rust like).
- F kjører (forkjørsrett faller ved 20 min, kombinert med RE10-grepene; og grensene 10 og 30 min). G i kø: RE10 (og R70) venter ikke på en forsinket ekspress, med 20-minuttersregelen i bunnen.

## 04:25 Forsøk F
| Forsøk | Tap | Ekspressen |
|---|---|---|
| **Forkjørsrett faller ved 20 min + RE10 flyttes enkeltvis + samtidig innkjøring på 6 stasjoner Hamar–Lillehammer** | **−1,2** | 76 % |
| Forkjørsrett faller ved 30 min | −1,6 | 81 % |
| Forkjørsrett faller ved 20 min + RE10 flyttes | −1,7 | 79 % |
| Forkjørsrett faller ved 10 min | −2,1 | 73 % |
- 20–30 min er riktig grense; 10 min koster for mye for ekspressen.
- Den beste kombinasjonen gir −1,2, men krever samtidig innkjøring for rundt 0,55 mrd. kr. Usikkerheten er rundt ±0,3.
- G kjører (RE10/R70 venter ikke på sen ekspress). H i kø: korte dobbeltspor Hamar–Lillehammer (Rudshøgda–Moelv, Brumunddal–Moelv), hele Hamar–Lillehammer og Støren–Trondheim, for å se hvor gevinsten ligger og hva den koster.

## 04:50 Forsøk G (alle med forkjørsrett som faller ved 20 min)
| Forsøk | Tap | Ekspressen | RE10 |
|---|---|---|---|
| RE10 og R70 venter ikke på en forsinket ekspress | −1,4 | 67 % | 86 % |
| RE10 venter ikke | −1,4 | 77 % | 85 % |
| Ingen persontog venter på ekspress >5 min forsinket | −1,5 | 69 % | 85 % |
| RE10 venter ikke på ekspress >5 min forsinket | −1,6 | 77 % | 85 % |
- RE10 kommer nesten tilbake til referansen (86 %), men ekspressen faller like mye. Netto som 20-minuttersregelen alene. Driftsregler flytter forsinkelsen mellom togene; rundt −1,5 ser ut til å være gulvet for slike regler.
- H kjører (korte dobbeltspor). I i kø: de beste kombinasjonene med én optimeringsrunde ekstra.

## 05:05 Forsøk H: dobbeltspor (med forkjørsrett som faller ved 20 min)
| Dobbeltspor | Tap (vektet) | RE10 | Lengde |
|---|---|---|---|
| **Hele Hamar–Lillehammer** | **+0,3** | 88 % | 58 km |
| Støren–Trondheim | −0,9 | 84 % | 50 km |
| Brumunddal–Moelv | −1,1 | 86 % | 14 km |
| Rudshøgda–Moelv | −2,2 | 84 % | 8 km |
- Bare dobbeltspor Hamar–Lillehammer gir forbedring mot referansen. Det er i Jernbanedirektoratets ambisjonsnivå 2 og koster titalls milliarder, langt fra billig.
- Brumunddal–Moelv gir rundt halve gevinsten. Ett kort parti (Rudshøgda–Moelv) gir ingenting: det er ikke ett møtested som er flaskehalsen.
- Grovt kostnadsanslag: modellens byggekloss 0,15 mrd/km før påslag (lett terreng). Langs Mjøsa er det trolig dyrere; Jernbanedirektoratets eget anslag for nivå 2 er rundt 0,66 mrd/km.
- I kjører (beste kombinasjoner med ekstra runde). J i kø: Hamar–Brumunddal, Moelv–Brøttum, Hamar–Moelv, og Brumunddal–Moelv med RE10-grep og samtidig innkjøring.

## 05:45 Forsøk I: kombinasjoner med ekstra runde
| Kombinasjon | Tap | Ekspressen |
|---|---|---|
| 20 min + RE10 flyttes + samtidig innkjøring Hamar–Lillehammer + ingen venter på ekspress >5 min | −1,4 | 72 % |
| 20 min + RE10 flyttes | −1,7 | 79 % |
| 25 min + RE10 flyttes + samtidig innkjøring | −1,7 | 79 % |
- −1,2 fra F var trolig litt heldig. **Billige grep gir et gulv på rundt −1,4 til −1,5 ± 0,3** mot −2,2 uten.
- Ny følsomhet bygget inn: `expShield` — hva om ekspressen ikke arver forsinkelsene fra Oslo-området (skjermes gjennom Oslo-tunnelen)? Sier hvor mye av tapet som skyldes det, og om det er en forutsetning å kreve.
- J kjører (biter av dobbeltspor Hamar–Lillehammer). K i kø: skjermet ekspress, og 20-minuttersregelen med fire runder for et sikrere tall.

## 06:05 Forsøk J: deler av Hamar–Lillehammer (med forkjørsrett som faller ved 20 min)
| Dobbeltspor | Tap (vektet) | Lengde |
|---|---|---|
| **Hamar–Moelv** | **−0,6** | 26 km |
| Brumunddal–Moelv + RE10 flyttes + samtidig innkjøring på resten | −0,9 | 14 km |
| Hamar–Brumunddal | −1,8 | 12 km |
| Moelv–Brøttum | −1,8 | 12 km |
| (H) Hele Hamar–Lillehammer | +0,3 | 58 km |
- Gevinsten kommer av lengre sammenhengende dobbeltspor fra Hamar. Korte biter hjelper lite.
- Grovt: Hamar–Moelv 26 km er 3,9 mrd. kr før påslag med modellens byggekloss (0,15 mrd/km), 5,5 mrd. med påslag; med Jernbanedirektoratets nivå 2-pris per km (rundt 0,66) rundt 17 mrd. Ikke billig. Brumunddal–Moelv er der planen alt har kurveutretting som mulig tillegg (1,0 mrd.), så en dobbeltsporløsning der kunne vurderes sammen.
- K kjører (skjermet ekspress, 20-minuttersregelen med fire runder).

## 06:30 Forsøk K
| Forsøk | Tap (vektet) | Ekspressen |
|---|---|---|
| Forkjørsrett faller ved 20 min, fire runder | −1,5 | 79 % |
| Ekspressen skjermet gjennom Oslo (følsomhet) | −1,7 | 83 % |
| Skjermet + 20 min | −1,7 | 81 % |
- 20-minuttersregelen holder seg på −1,5 med flere runder.
- Forsinkelsene fra Oslo forklarer bare rundt 0,5 pp. Resten er at en ekspress med forkjørsrett bryter møtemønsteret på enkeltsporet også ved små forsinkelser.

## 06:30 Funnet: optimeringen vekter togslagene annerledes enn vi måler
- Kostnadsfunksjonen gir ekspressen og F6 vekt 3, RE10 og R70 vekt 2. Hovedmålet vekter etter reisende: RE10 300, F6 174, ekspressen 153, R70 25. Optimeringen har dermed beskyttet ekspressen og F6 på bekostning av RE10, der flest reisende er.
- Bygget inn vekter etter reisende i optimeringen (`wCat`). Forsøk M optimerer både referansen og planen på nytt med dem (og planen med 20-minuttersregelen). L (mer luft for ekspressen) kjører før M.

## 06:35 Forsøk L: mer luft for ekspressen (med 20 min-regelen)
| Forsøk | Tap (vektet) | Ekspressen |
|---|---|---|
| 4,5 % rutetillegg for ekspressen | −1,5 | 79 % (uendret; tillegget ser ikke ut til å slå inn for ekspressens konstruerte rute, sjekkes) |
| 5 min luft på Hamar | −1,7 | 82 % |
- Ingen gevinst. M (optimering med vekter etter reisende) kjører.

## 07:15 Forsøk M og N, og kontroll
- M (vekter etter reisende i optimeringen): referansen 84,8 %, planen 82,8 % (−1,9), med 20 min-regelen 83,5 %. Mot beste referanse (85,3) ingen gevinst. Optimeringen minimerer minutter venting og forsinkelse, ikke andel i rute, så vektene alene flytter lite.
- Kontroll på 500 nye, uavhengige dager: hovedresultatet −2,2, 20 min-regelen −1,5. Valget av ruteplan har ikke gitt et for optimistisk tall.
- N (2 min luft for RE10 sørover på Hamar) ga første gang samme tall som uten, fordi ekstra opphold ikke virket på mønstertogene. Rettet i begge motorene (JS og Rust like) og kjørt på nytt.

## 07:30 Forsøk N: 2 min luft for RE10 på Hamar — beste hittil
| Variant | Referanse | Planen | Tap (vektet) |
|---|---|---|---|
| Luft i begge | 85,3 | 84,3 | −1,0 |
| Luft bare i planen | 85,3 (hovedreferansen) | 84,3 | **−1,0** |
- Med 20 min-regelen i bunnen. Referansen blir ikke bedre av luften; det er ekspressen som gjør at RE10 trenger den. F6 bedres også (71 → 76 %).
- Kostnad: 2 min lengre reise for RE10-reisende forbi Hamar (gjelder begge retninger med opphold på Hamar).
- Forsøk O kjører: 3 og 4 min på Hamar, 2 min på Hamar + 1 min på Moelv, og 2 min med RE10-grepene og samtidig innkjøring.

## 07:55 Forsøk O: mer luft for RE10 (med 20 min-regelen)
| Luft for RE10 | Tap (vektet) |
|---|---|
| 2 min Hamar (N) | −1,0 |
| 2 min Hamar + 1 min Moelv | −1,1 |
| 3 min Hamar | −1,4 |
| 2 min Hamar + RE10 flyttes + samtidig innkjøring | −1,4 |
| 4 min Hamar | −1,9 |
- Mer luft burde ikke gjøre det verre, så forskjellene er i stor grad støy fra optimeringen (lokale optimum), trolig ±0,4 pp.
- Forsøk P kjører: 20 min-regelen og 2 min luft på Hamar optimeres på nytt to ganger med andre startpunkter, for å skille virkning fra støy.

## 08:25 Forsøk P: gjentak og kontroll
- Optimering på nytt med andre startpunkter ga samme ruteplan (første runde, som starter fra hovedruteplanen, vinner hver gang). Tallene er reproduserbare.
- På 500 nye dager: 20 min-regelen −1,5, med 2 min luft for RE10 på Hamar −1,2. Gevinsten fra luften er rundt 0,3 pp.

## 08:45 Forsøk Q og kontroll av pakken
| Variant (20 min-regelen i bunnen) | Tap, valgdagene | Tap, nye dager |
|---|---|---|
| 1 min luft RE10 Hamar | −1,4 | −1,5 |
| 2 min Hamar + 1 min Brumunddal | −1,7 | −1,8 |
| 2 min RE10 + 2 min ekspress på Hamar | −1,4 | −1,4 |
- Tredje, uavhengige sett dager: 20 min-regelen −1,6, med 2 min luft for RE10 −1,2. Forskjellen på rundt 0,4 pp holder over tre sett dager.
- Ruteplanen med 2 min luft er altså reelt bedre. Andre mengder luft ga dårligere ruteplaner fordi optimeringen havnet i dårligere lokale optimum, ikke fordi luft skader. Pakken bør derfor tas inn som den konkrete ruteplanen i data/conv_P1/ (reH2), ikke som en generell regel om «mer luft».

## 08:55 Forsøk R: iterert lokalt søk (kjører)
- Optimeringen har sittet fast i lokale optimum hele natten: nye tilfeldige startpunkter taper alltid mot å starte fra beste kjente ruteplan. Nytt: hver runde starter fra beste ruteplan hittil, med en tredel av flyttingene forstyrret ±5–15 min (`perturb`, `ILS=1`).
- Kjøres for både referansen og planen med pakken (20 min-regelen + 2 min luft for RE10 på Hamar), opptil fem runder hver, så sammenligningen blir rettferdig. Evalueres på valgdagene og på nye dager.

## 08:50 Forsøk R: iterert lokalt søk
- Forstyrrelsene (±5–15 min på en tredel av togene) ga dårligere ruteplaner i alle runder, for både referansen og planen. Søket stoppet etter to runder.
- Pakken står seg: tap −0,9 på valgdagene, −1,25 på nye dager (planen uten pakken: −2,2 og −2,3). Ruteplanen ligger i data/conv_P1/ (reH2) og er lik den søket startet fra.
- Forsøk S kjører: mindre forstyrrelser (±2–5 min på 15 % av togene), opptil åtte runder, stopper etter fire uten forbedring.

## 08:55 Forsøk S: iterert søk med små forstyrrelser
- Fire runder med ±2–5 min på 15 % av togene ga ingen bedre ruteplan målt i vektet punktlighet, verken for referansen eller planen. Ruteplanene fra kveldens hovedkjøring og pakken er et stabilt lokalt optimum.
- Status uendret: planen −2,2/−2,3, pakken (20 min-regelen + 2 min luft for RE10 på Hamar) −0,9/−1,25 (valgdagene/nye dager).
- Flere ideer som gjenstår, alle mer kostbare: dobbeltspor Hamar–Moelv (−0,6) eller hele Hamar–Lillehammer (+0,3). Ingen nye billige grep i kø.

## 09:30 Rettelse: vekten for R70
- data/pax_weights.json hadde R70 = 70 hele natten (en avvist endring ble likevel skrevet). Riktig er 25 (sørlige del). Rettet og regnet på nytt (scripts/sim_weighted.js, 500 dager):
| Variant | R70 = 70 | R70 = 25 |
|---|---|---|
| Planen med pakken | −1,0 | −1,0 |
| Bare 20 min-regelen | −1,5 | −1,5 |
| Planen uten pakken | −2,2 | −2,2 |
| Dobbeltspor Hamar–Moelv | −0,6 | −0,4 |
| Dobbeltspor Hamar–Lillehammer | +0,3 | +0,6 |
| Dobbeltspor Støren–Trondheim | −0,9 | −1,8 |
- Konklusjonene står. Valget av ruteplan i nattens forsøk brukte vekten 70.

## 09:30 Pakken er skrevet inn i rapporten
- Hovedresultatet (data/r_base.json, site/data/sim_tuned.json) er nå planen med pakken; planen uten ligger i data/r_base_utenpakke.json.
- Rapporten: ny del «Reisende i rute» og «Slik holdes punktligheten oppe» i Punktlighet, forkjørsrett med 20 min-unntak i kapitlet om spor, vedtak 2 og planlisten, kilder (Bane NOR 2.12 og stasjonsdata, KVU Kongsvingerbanen, JD Trønderbanen, Vy).
- Trønderbane-variantene (Heimdal–Melhus, billig pakke) i rapporten er ennå uten pakken; optimeres på nytt.

## 12:15 Forsøk T: kreative varianter (pakken i bunnen; tap vektet, valgdagene / nye dager)
| Forsøk | Tap |
|---|---|
| Bare pakken | −1,0 / −1,25 |
| **4 av 7 godstogpar over Rørosbanen** (bruker bare Støren–Heimdal av Dovrebanen) | **−0,5 / −0,4** |
| RE10 snur på Hamar når ekspressen er innen 15 min | −0,6 / −0,2 (for gunstig: Brumunddal og Moelv mister avganger, som målet ikke fanger) |
| 2 godstogpar over Rørosbanen | −1,3 / −1,2 |
| Godstog kan flyttes ±4 timer | −1,0 / −1,3 |
- Godstog over Rørosbanen er det beste nye grepet. Ingen ny infrastruktur på Dovrebanen, men Rørosbanen er uelektrifisert, lengre og har korte kryssingsspor, så det koster for godsoperatørene.
- V i kø etter U: 3, 5 og 7 par over Rørosbanen.

## 12:35 Forsøk V: flere godstog over Rørosbanen (pakken i bunnen; tap vektet, valgdagene / nye dager)
| Godstogpar over Rørosbanen | Tap |
|---|---|
| 0 | −1,0 / −1,25 |
| 2 | −1,3 / −1,2 |
| 3 | −0,9 / −1,0 |
| 4 | −0,5 / −0,4 |
| **5** | **0,0 / +0,1** |
| 7 | 0,0 / 0,0 |
- Med fem av sju par over Rørosbanen er planen på nivå med referansen. Men referansen har alle sju parene på Dovrebanen; færre godstog hjelper også uten ekspressen. W kjører: referansen med fem par over Rørosbanen, for en rettferdig sammenligning.

## 12:45 Forsøk W: rettferdig sammenligning med godstog over Rørosbanen
| | Referansen | Planen (pakken) | Forskjell (valgdagene / nye dager) |
|---|---|---|---|
| Alle godstog på Dovrebanen | 85,4 % | 84,4 % | −1,0 / −1,3 |
| Fem av sju par over Rørosbanen i begge | 85,0 % | 85,4 % | +0,4 / +0,5 |
- Referansen får ikke noe ut av omleggingen (85,0 mot 85,4, innenfor støyen). Planen får mye: med ekspressens forkjørsrett er det godstogene som skaper konflikter.
- Lagt inn i rapporten som et alternativ som bør utredes med godsoperatørene, ikke som en del av planen (Rørosbanen er uelektrifisert, lengre, korte spor, ikke modellert).

## 13:05 Godstog til Trondheim S
- Simuleringen lot alle godstog starte og slutte på Heimdal. Nå går tre av sju par til og fra Trondheim S (`freightTrd`, standard 3 i sim.json; JS og Rust like).
- Kilde: Godsstrategien til NTP 2029–2040 (Jernbanedirektoratet 2026) dimensjonerer for 9 kombitogpar Oslo–Trondheim og 5 Oslo–Trondheim–Bodø; Brattøra skal avvikles til fordel for Heggstadmoen (rundt 2031–2036). Bodø-togene går gjennom Trondheim S. 5 av 14 ≈ 2,5 av 7.
- Alt optimeres på nytt (Z: referanse og plan for som i dag, Heimdal–Melhus, Heimdal–Marienborg, Melhus–Marienborg, billig Trønderbane-pakke, fem par over Rørosbanen; AA: planen uten grep, bare 20 min-regelen, Hamar–Moelv, Hamar–Lillehammer).

## 13:25 Godsterminalen Heggstadmoen
- Bane NOR, Supplerende utredning Heggstadmoen, fagrapport spor og terminal (PTF-00-A-00194, 2020): terminalen nås via Heimdal stasjon. Utvidelsen gir to nye godsspor 4 og 5 (746/747 m, 60 km/t) med adgang til alle terminalspor; spor 1–3 (plattform) uendret. Tog sørfra kjører rett inn; ankomst nordfra og avgang sørover bruker lokrundgang på godssporene. To 650 m godstog samtidig.
- Simuleringen har godstogene på Heimdal stasjons tre spor, delt med persontogene. Med utvidelsen får godset egne spor, så simuleringen er litt streng for alle scenarioer. Utvidelsen er tidfestet rundt 2031–2036.
- Ikke modellert i detalj (lite å hente for persontogene). Følsomhet AB i kø: Heimdal med ett ekstra spor i referansen og planen.

## 25.11 kveld: forenkling og opprydding
- **Planen har alltid forkjørsrett** (uten 20-minuttersunntak) og lange kryssingsspor. 20 min-regelen og 2 min luft for RE10 er omtalt som prøvd og ikke tatt med. Simulatoren har ikke lenger disse valgene, og heller ikke tidsbuffer for ekspressen eller kjøretidstillegg.
- **Valg av ruteplan** bruker nå planlagt ekstra kjøretid (utover togets egen rutetid, for F6, nattog og ekspress) + vektet forsinkelse per reisende. Ellers kunne ruteplaner med lange planlagte stopp se punktlige ut.
- **F6-straffen** i modellen er satt til 7 min (simulering: −2 til +26 min for de seks beholdte avgangene; Oslo 14.02 og 18.02 får 20–25 min planlagt venting). Netto nåverdi går fra +0,41 til +0,11 mrd. kr.
- **Rapporten rettet** etter faktasjekk og konsistenssjekk (Haiku-agenter): punktlighet 2025 til og med oktober; togets andel (alle reiser vs. tog og fly); elastisitet ved dagens vs. planens reisetid; ambisjonsnivå 2 gjelder ordinære fjerntog; 197 seter i dagens setekart; én kontorvogn per sett; billetter fra Hamar og Lillehammer bare nordover; type 73 tre steder; Dombås er planens tillegg til godsstrategien; dobbeltsporlengder (9,7 / 8,6 / 18,3 / 30 / 58 km); «bare Hamar–Lillehammer» → Hamar–Moelv også; Oslo-tabellen og lange spor i minutter; godstog «øker fra 20,0 til 19,1» rettet; Vinstra/Øyer-setningen oppdatert.
- **Ikke rettet ennå:** kalibreringen. Dagens situasjon gir 71 % i rute for F6 mot 77,8 % hos Bane NOR, etter at godstog til Trondheim S ble lagt inn. Forsinkelsene bør skrus ned rundt 15 % (gir F6 77,5 %, R70 86,7 %), og så må alle ruteplanene optimeres på nytt (2–3 timer). Planlagt etter AC.
- Kunne ikke sjekkes: seks type 73-sett på Dovrebanen (kildene sier ikke antallet), Prop. 1 S om krengetogene, Trafikkpakke Nord-tidslinjen.
