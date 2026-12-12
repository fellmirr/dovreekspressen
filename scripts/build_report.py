"""Bygger site/rapport.html fra report/rapport.body.html (kilden, i Artifact-format uten <html>/<body>).
Kjør: python3 scripts/build_report.py
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
body = (ROOT / "report" / "rapport.body.html").read_text()
body = body.replace('<span class="snm"', '\u2060<span class="snm"')   # fotnotemerket brytes aldri bort fra ordet foran
body = body.replace("<!--simlink-->", '<a class="simlink" href="sim.html">Trafikksimulator →</a>')
head = '<!doctype html>\n<html lang="nb">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n</head>\n<body>\n'
import re
moved = []
def grab(m):
    moved.append(m.group(0)); return ""
# tittel, metadata og stilark hører hjemme i <head>; bare starten av dokumentet før innholdet flyttes
pre, sep, rest = body.partition('<div')
pre = re.sub(r"<title>.*?</title>|<meta[^>]*>|<link[^>]*>|<style>.*?</style>", grab, pre, flags=re.S)
body = pre + sep + rest

# Ikke-brytende mellomrom i tall og mellom tall og enhet, så «140 000», «5 t 23 min» og «1,5 mrd. kr» aldri brytes over to linjer.
# Gjelder bare tekst mellom tagger (ikke attributter), og hopper over <script>, <style> og <svg> (der mellomrom kan være kode eller koordinater).
NB = "\u00a0"
UNITS = r"(?:%|‰|min|t|s|km|m|kg|t/dag|kr|mrd\.|mill\.|mrd|mill|millioner|milliarder|reiser|år|dager|tog|sett|avganger|seter|°C|km/t|m/s²|kW|minutter|minuttene|minutt|timer|time|prosent|prosentpoeng|kroner|sekunder|ganger|stopp|reisende)"
def nbsp_text(t):
    t = re.sub(r"(?<=\d) (?=\d{3}(?!\d))", NB, t)                          # tusenskille: 140 000
    t = re.sub(r"(?<=\d) (?=" + UNITS + r"(?![\wæøåÆØÅ]))", NB, t)          # tall og enhet: 23 min, 1,5 mrd.
    t = re.sub(r"(?<=\d)" + NB + r"(t) (?=\d)", NB + r"\1" + NB, t)          # 5 t 23 min
    t = re.sub(r"(mrd\.|mill\.) (?=kr)", r"\1" + NB, t)                        # mrd. kr
    t = re.sub(r"(?<=[+−-]) (?=\d)", NB, t)
    t = re.sub(r"(?<=\d)–(?=\d)", "\u2060–\u2060", t)                           # tallområder: 40–45, 0–5 %
    t = re.sub(r"(?<=\d) → (?=\d)", NB + "→" + NB, t)                          # 151 000 → 163 000
    return t
def nbsp_html(h):
    parts = re.split(r"(<script\b.*?</script>|<style\b.*?</style>|<svg\b.*?</svg>|<[^>]+>)", h, flags=re.S)
    return "".join(p if (i % 2 == 1) else nbsp_text(p) for i, p in enumerate(parts))
body = nbsp_html(body)
head = head.replace("</head>", "".join(m + "\n" for m in moved) + "</head>")
(ROOT / "site" / "rapport.html").write_text(head + body + "\n</body>\n</html>\n")
print("skrev site/rapport.html")
