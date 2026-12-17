"""Contact sheet of one raw scene recording: python tools/sheet.py <scratch> <scene> [n=6]"""

import json
import os
import subprocess
import sys

scratch, sid = sys.argv[1], sys.argv[2]
n = int(sys.argv[3]) if len(sys.argv) > 3 else 6
rec = os.path.join(scratch, "rec")
m = json.load(open(os.path.join(rec, sid + ".json")))
off, dur = m["offsetMs"] / 1000, (m["narrationMs"] + m["tailMs"]) / 1000
os.makedirs(os.path.join(scratch, "sheets"), exist_ok=True)
fr = []
for i in range(n):
    t = off + dur * (i + 0.5) / n
    f = os.path.join(scratch, "sheets", f"{sid}_{i}.png")
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loglevel",
            "error",
            "-ss",
            f"{t:.2f}",
            "-i",
            os.path.join(rec, sid + ".webm"),
            "-frames:v",
            "1",
            "-vf",
            "scale=960:540",
            f,
        ],
        check=True,
    )
    fr.append(f)
cols = 2
rows = (n + 1) // 2
out = os.path.join(scratch, "sheets", f"{sid}_sheet.png")
cmd = ["ffmpeg", "-y", "-loglevel", "error"]
for f in fr:
    cmd += ["-i", f]
cmd += [
    "-filter_complex",
    f"xstack=inputs={n}:layout="
    + "|".join(f"{(i % cols) * 960}_{(i // cols) * 540}" for i in range(n)),
    out,
]
subprocess.run(cmd, check=True)
print(out)
