"""Review frames from the final mp4: start / middle / end of every scene, 3 scenes per sheet.
Usage: python tools/review.py <scratch-dir>"""

import json
import os
import subprocess
import sys

scratch = sys.argv[1]
mp4 = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "out",
    "brecha-recorrido.mp4",
)
tl = json.load(open(os.path.join(scratch, "timeline.json"), encoding="utf-8"))
d = os.path.join(scratch, "review")
os.makedirs(d, exist_ok=True)
files = []
for sc in tl:
    span = sc["end"] - sc["start"]
    for k, frac in enumerate((0.04, 0.5, 0.96)):
        f = os.path.join(d, f"{sc['id']}_{k}.png")
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-loglevel",
                "error",
                "-ss",
                f"{sc['start'] + span * frac:.2f}",
                "-i",
                mp4,
                "-frames:v",
                "1",
                f,
            ],
            check=True,
        )
        files.append(f)
for g in range(3):
    fr = files[g * 9 : g * 9 + 9]
    cmd = ["ffmpeg", "-y", "-loglevel", "error"]
    for f in fr:
        cmd += ["-i", f]
    layout = "|".join(f"{(i % 3) * 640}_{(i // 3) * 360}" for i in range(9))
    filt = (
        "".join(f"[{i}:v]scale=640:360[s{i}];" for i in range(9))
        + "".join(f"[s{i}]" for i in range(9))
        + f"xstack=inputs=9:layout={layout}"
    )
    cmd += ["-filter_complex", filt, os.path.join(d, f"sheet{g + 1}.png")]
    subprocess.run(cmd, check=True)
print(d)
