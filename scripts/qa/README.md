# Kvalitetssikring med agenter

- Tallsjekk: `python3 scripts/qa/extract_text.py /tmp/rapport_nr.txt`, del linjene i biter og gi hver agent `brief_tall.md` (oppdater fasit-tallene først).
- Visuell sjekk: server `dist/` på port 8765 (`python3 -m http.server 8765` i `dist/`), kjør `node scripts/qa/shoot.mjs UTMAPPE` for skjermbilder på mobil og skrivebord, og gi agentene `brief_visuell.md`.
- Merk: figurtekst i uttrekket står som «etikett» etterfulgt av verdiene for den raden. Haiku leser det ofte forskjøvet; sjekk funn om figurer mot kildekoden.
