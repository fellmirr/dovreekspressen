"""Lager en tekstversjon av site/rapport.html med tekst fra figurene, til tallsjekk. Bruk: python3 scripts/qa/extract_text.py UT.txt"""
import re, html, sys
from pathlib import Path
t = (Path(__file__).resolve().parents[2] / 'site/rapport.html').read_text()
t = re.sub(r'<script.*?</script>|<style.*?</style>', ' ', t, flags=re.S)
t = re.sub(r'<svg[^>]*>', '\n[FIGUR-GRAFIKK: ', t); t = re.sub(r'</svg>', ' ]\n', t); t = re.sub(r'</text>', ' | ', t)
t = re.sub(r'<(h2|h3)[^>]*>', r'\n\n## ', t); t = re.sub(r'</(p|li|h2|h3|tr|figcaption|div)>', '\n', t); t = re.sub(r'<li[^>]*>', '- ', t); t = re.sub(r'</t[dh]>', ' | ', t)
t = re.sub(r'<[^>]+>', '', t); t = html.unescape(t).replace('⁠', '').replace(' ', ' ')
t = '\n'.join(' '.join(l.split()) for l in t.split('\n')); t = re.sub(r'\n{2,}', '\n\n', t)
t = t[t.find('Dovreekspressen'):]
Path(sys.argv[1]).write_text('\n'.join(f'{i+1:5d}\t{l}' for i, l in enumerate(t.split('\n'))))
