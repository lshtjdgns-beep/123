#!/usr/bin/env bash
# script.json 수정 후 실행하면 더빙 → 음악 → 영상까지 다시 만들어 out.mp4 로 저장
set -euo pipefail; cd "$(dirname "$0")"
[ -d node_modules ] || npm install --silent
[ -d .venv ] || { python3 -m venv .venv; .venv/bin/pip -q install supertonic faster-whisper scipy soundfile; }
.venv/bin/python voice.py
.venv/bin/python - <<'P'
import soundfile as sf,numpy as np,json
w,sr=sf.read('voice.wav');n=sr//30
e=np.array([np.sqrt((w[i:i+n]**2).mean()) for i in range(0,len(w),n)]);e=np.convolve(e,[.25,.5,.25],'same');json.dump([round(float(min(1,x/.17)),3) for x in e],open('env.json','w'))
P
.venv/bin/python music.py & m=$!; pids=(); for i in 0 1 2 3; do node render.mjs part $i 4 p$i.mp4 & pids+=($!); done; wait $m; for p in "${pids[@]}"; do wait $p; done
printf "file p%d.mp4\n" 0 1 2 3 > parts.txt
ffmpeg -y -loglevel error -f concat -safe 0 -i parts.txt -i mix.wav -map 0:v -map 1:a -c:v libx264 -preset faster -crf 22 -pix_fmt yuv420p -af loudnorm=I=-14:TP=-1.2:LRA=11,aresample=48000 -c:a aac -b:a 192k -movflags +faststart out.mp4
rm -f p[0-3].mp4 parts.txt; echo "완료: $(pwd)/out.mp4"
