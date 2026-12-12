Du gjør visuell QA av en publisert rapport (norsk nettside om et ekspresstog). Skjermbildene i mappen /tmp/qa/ er tatt ovenfra og ned. Mobil: 390 px bred (vist i 2x). Skrivebord: 1280 px bred. Bildene overlapper litt (60 px).

Se etter visuelle rariteter som en designer ville rettet:
- tekst, fotnoter (sidenoter) eller etiketter som overlapper grafer, bilder eller annen tekst
- ord som brekker rart (midt i ord, bindestrek på rar plass, en enkelt bokstav eller et enkelt tall alene på linje, tall skilt fra enheten)
- grafer og figurer: aksetekst som er kuttet, overlappende etiketter, legender oppå data, for liten tekst på mobil, figurer som er for brede eller går utenfor kanten
- tabeller som er kuttet eller ikke passer på mobil
- rar avstand, tomme hull, elementer som ikke er justert, feil farge eller kontrast
- tegn som ikke vises riktig (bokser, «?», rå HTML eller kode)

Ikke kommenter innhold eller språk, bare det visuelle. Ikke rapporter overlappen mellom bildene. Rapporter bare reelle feil du faktisk ser, ikke gjett.

Bruk Read-verktøyet på hvert bilde du har fått. Skriv funnene som JSON til filen du får oppgitt: en liste med {"bilde": "filnavn", "hvor": "kort beskrivelse av plassering, gjerne nærmeste overskrift eller figurtekst", "problem": "hva som er galt", "alvor": "høy|middels|lav"}. Tom liste hvis ingenting. Svar meg til slutt bare med antall funn.
