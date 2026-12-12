#!/bin/bash
# Kjør fra prosjektmappen med Blender, clang++, ffmpeg og Python med numpy, scipy, Pillow og opencv-python-headless.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
work=/tmp/dovre
mkdir -p "$work"
python_bin=${PYTHON:-python3}
if [[ ${1:-} != --compose || ! -f $work/ridge.raw ]]; then
    "$python_bin" scripts/dovre/terrain.py
fi
if [[ ${1:-} != --compose ]]; then
    RIG_ONLY=1 blender -b --python-exit-code 1 -P scripts/dovre/train.py
    blender -b "$work/Type73.blend" --python-exit-code 1 -P scripts/dovre/contact.py
    GLAZING=1 blender -b -t 3 --python-exit-code 1 -P scripts/dovre/train.py
    blender -b -t 8 --python-exit-code 1 -P scripts/dovre/train.py
fi
"$python_bin" scripts/dovre/drifts.py
"$python_bin" scripts/dovre/light.py
"$python_bin" scripts/dovre/light.py --portrait
"$python_bin" scripts/dovre/inbetween.py
clang++ -O3 -std=c++17 scripts/dovre/snow.cpp -o "$work/snow"
clang++ -O3 -std=c++17 -DPORTRAIT scripts/dovre/snow.cpp -o "$work/phone"
cp "$work/Type73.blend" scripts/dovre/Type73.blend
cd "$work"
input=(-loglevel error -f rawvideo -s 1920x960 -framerate 60 -pix_fmt rgb24 -i -)
./snow 0 1 3 | ffmpeg "${input[@]}" -frames:v 1 -q:v 2 -y vaalasjoe.jpg
./snow 0 800 3 | ffmpeg "${input[@]}" -an -c:v libx264 -threads 4 -crf 19 -preset medium -pix_fmt yuv420p -movflags +faststart -y vaalasjoe.mp4
input=(-loglevel error -f rawvideo -s 960x1152 -framerate 60 -pix_fmt rgb24 -i -)
./phone 0 1 3 | ffmpeg "${input[@]}" -frames:v 1 -q:v 2 -y vaalasjoe-mobil.jpg
# Begge mobilfilene bruker samme bildestrøm. Android får i tillegg
# ettsekundsfragmenter med nøkkelbilde først og uten bildeomordning.
mobile=(-an -c:v libx264 -threads 4 -crf 20 -preset medium -pix_fmt yuv420p)
./phone 0 800 3 | ffmpeg "${input[@]}" \
    "${mobile[@]}" -movflags +faststart -y vaalasjoe-mobil.mp4 \
    "${mobile[@]}" -bf 0 -g 60 -sc_threshold 0 -profile:v high -level:v 4.2 \
    -movflags +frag_keyframe+empty_moov+default_base_moof -y vaalasjoe-android.mp4
cp vaalasjoe-android.mp4 vaalasjoe-mobil.{jpg,mp4} vaalasjoe.{jpg,mp4} "$root/site/img/"
