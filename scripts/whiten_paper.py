"""Gjør papiret rundt akvarellene helt hvitt, så kantene glir inn i rapportens hvite bakgrunn.

To trinn:
1. De lyseste tonene strekkes: for hver kanal flyttes [papir − 40, papir] til [papir − 40, 255]. Mørkere toner er uendret.
2. Papiret utenfor maleriet (lyse, nesten grå piksler som henger sammen med bildekanten) settes til hvitt,
   med en myk overgang på noen piksler mot malingen. Selve maleriet røres ikke.
Kjør: python3 scripts/whiten_paper.py KILDE.png site/img/MÅL.jpg
"""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
a = np.asarray(im).astype(np.float32)
h, w, _ = a.shape

# 1. papirfargen langs kantene (bare lyse piksler, ikke maling som når ut til kanten)
edge = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)])
edge = edge[edge.min(axis=1) > 235]
paper = np.percentile(edge, 25, axis=0) if len(edge) else np.array([250, 250, 250])
SPAN = 40
for c in range(3):
    t = paper[c] - SPAN
    ch = a[..., c]
    a[..., c] = np.where(ch <= t, ch, np.minimum(255, t + (ch - t) * (255 - t) / max(1, paper[c] - t)))

# 2. papir som henger sammen med kanten: lyst og nesten uten farge
cand = (a.min(axis=2) >= 222) & ((a.max(axis=2) - a.min(axis=2)) <= 20)
mask = Image.fromarray((cand * 255).astype(np.uint8))
draw = ImageDraw.Draw(mask)
step = 4
for x in range(0, w, step):
    for y in (0, h - 1):
        if mask.getpixel((x, y)) == 255: ImageDraw.floodfill(mask, (x, y), 128)
for y in range(0, h, step):
    for x in (0, w - 1):
        if mask.getpixel((x, y)) == 255: ImageDraw.floodfill(mask, (x, y), 128)
paperMask = Image.fromarray(((np.asarray(mask) == 128) * 255).astype(np.uint8))
# myk overgang: utvid litt og gjør kanten myk, så det ikke blir en hard kontur mot malingen
alpha = np.asarray(paperMask.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(2.5))).astype(np.float32)[..., None] / 255
a = a * (1 - alpha) + 255 * alpha

Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8)).save(dst, quality=88, optimize=True, progressive=True)
print(dst, 'papir', paper.round().tolist(), f'papirflate {np.asarray(paperMask).mean() / 255:.0%}')
