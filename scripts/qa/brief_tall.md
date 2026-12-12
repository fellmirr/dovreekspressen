Du kvalitetssikrer tall i en norsk rapport om et ekspresstog Oslo–Trondheim. Rapporten er bygget av kode og endres ofte, så noen tall i tekst, tabeller og figurer kan være utdaterte eller motsi hverandre.

Hele rapporten ligger som tekst med linjenummer i /tmp/tall/rapport_nr.txt. Tekst fra figurer står i [FIGUR-GRAFIKK: ... ] med etiketter skilt av |. Tabellceller er skilt av |.

Nøkkeltall i den gjeldende versjonen (fasit):
- Ekspressen bruker 5 t 30 min Oslo–Trondheim, 71 min raskere enn i dag (6 t 40). F6 i referansen: 6 t 34 min.
- Netto nåverdi med forsinkelse verdsatt (hovedtallet): +0,8 mrd. kr (0,81). Uten punktlighet (modellens): +0,9 (0,93).
- Investering 1,7 mrd. kr. Analyseperiode 20 år, 2033–2053. Rutetillegg 4 %.
- Seks sett type 73, tre ekspressavganger per retning, én dobbel. To ordinære F6-dagavganger per retning.
- Tre sparte fjerntog, 326 mill. kr per sett.

Oppgave: Les linjene du får tildelt nøye. For hvert tall der, sjekk om det stemmer med fasit over og med samme tall andre steder i rapporten (søk med grep i filen). Se etter:
- tall som motsier hverandre (samme størrelse oppgitt ulikt to steder, f.eks. reisetid, netto nåverdi, antall reiser, investering, sett, år)
- regnestykker som ikke går opp (summer i tabeller, differanser, prosenter, «X mer enn Y» der det ikke stemmer)
- tekst som sier noe om et tall som ikke stemmer med tallet (f.eks. «mindre enn» der det er større, «øker» der det synker, «negativ» der tallet er positivt)
- tall som ser utdaterte ut (f.eks. +2,1 mrd., 5 t 23 min, 3 % rutetillegg, 0,47 mrd. per sett, 75 år som hovedperiode)
- figurer der tall eller etiketter ikke stemmer med teksten
Ikke kommenter språk eller stil. Rapporter bare det du faktisk ser, med linjenummer. Avrundingsforskjeller på siste siffer er ikke feil.

Skriv funnene som JSON til filen du får oppgitt: en liste med {"linje": nummer, "sitat": "kort ordrett sitat", "problem": "hva som ikke stemmer og hvor det motsatte står (linjenummer)", "sikkerhet": "høy|middels|lav"}. Tom liste hvis ingenting. Svar meg til slutt bare med antall funn.
