"""Re-time one raw scene recording when an act overran (e.g. waiting for the agent's answer).

Usage: python tools/retime.py <scratch> <scene> '<edits-json>'
Edits are in scene time (seconds after the sync flash), measured on the raw recording:
  {"cut": [a, b]}      drop the dead span a..b
  {"hold": [t, d]}     freeze the frame at t for d seconds
Writes <scratch>/rec/<scene>.edit.mkv, which build.py prefers over <scene>.webm.
"""

import json
import os
import subprocess
import sys

from build import flash_offset

scratch, sid, edits = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
rec = os.path.join(scratch, "rec")
src = os.path.join(rec, sid + ".webm")
meta = json.load(open(os.path.join(rec, sid + ".json")))
off = flash_offset(src, meta["offsetMs"] / 1000.0)
end = off + (meta["narrationMs"] + meta["tailMs"]) / 1000.0 + 8

segs, cur = [], off - 0.15  # keep the flash so build.py can still find it
for e in sorted(edits, key=lambda e: (e.get("cut") or e.get("hold"))[0]):
    if "cut" in e:
        a, b = e["cut"]
        segs.append((cur, off + a, 0.0))
        cur = off + b
    else:
        t, d = e["hold"]
        segs.append((cur, off + t, d))
        cur = off + t
segs.append((cur, end, 0.0))

chains, labels = [], []
for i, (a, b, hold) in enumerate(segs):
    pad = f",tpad=stop_mode=clone:stop_duration={hold}" if hold else ""
    chains.append(f"[0:v]fps=30,trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS{pad}[v{i}]")
    labels.append(f"[v{i}]")
graph = ";".join(chains) + ";" + "".join(labels) + f"concat=n={len(labels)}:v=1:a=0[v]"
out = os.path.join(rec, sid + ".edit.mkv")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-filter_complex", graph, "-map", "[v]",
                "-c:v", "libx264", "-crf", "10", "-preset", "fast", "-pix_fmt", "yuv420p", out], check=True)
print(out)
