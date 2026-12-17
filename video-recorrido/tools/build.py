"""Assemble the walkthrough: trim each recorded scene, concat, mux narration, loudnorm, SRT.

Usage: python tools/build.py <scratch-dir>
Inputs : <scratch>/rec/<scene>.webm + .json (tools/record.mjs), <scratch>/voice/*.wav + durations.json
Outputs: video-recorrido/out/brecha-recorrido.mp4 and .srt  (+ scene timeline in <scratch>/timeline.json)

All scenes are trimmed and joined in a single ffmpeg filter graph (one encode, straight cuts), each
scene lasting a whole number of frames, so the narration offsets stay exact.
"""

import json
import math
import os
import subprocess
import sys

import numpy as np
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "out")
GAP = 0.25  # must match record.mjs
SR = 24000
FPS = 30


def run(*cmd):
    subprocess.run(cmd, check=True)


def srt_time(t):
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def flash_offset(webm, guess):
    """Time (s) where the scene starts: first magenta frame + 150 ms (see record.mjs). Falls back to the guess."""
    rate = 50
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", webm, "-vf", f"fps={rate},scale=32:18", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
        check=True,
        capture_output=True,
    ).stdout
    frames = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 18 * 32, 3).astype(np.float32)
    mean = frames.mean(axis=1)
    hit = np.where((mean[:, 0] > 200) & (mean[:, 2] > 200) & (mean[:, 1] < 60))[0]
    if len(hit) == 0:
        print("  ! no flash found, using wall-clock estimate")
        return guess
    return hit[0] / rate + 0.15


def main():
    scratch = sys.argv[1]
    rec = os.path.join(scratch, "rec")
    voice = os.path.join(scratch, "voice")
    work = os.path.join(scratch, "build")
    os.makedirs(work, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    spec = json.load(open(os.path.join(HERE, "scenes.json"), encoding="utf-8"))

    inputs, chains, labels = [], [], []
    audio_parts, cues, timeline = [], [], []
    t = 0.0
    for n, sc in enumerate(spec["scenes"]):
        meta = json.load(open(os.path.join(rec, sc["id"] + ".json")))
        frames = math.ceil((meta["narrationMs"] + meta["tailMs"]) / 1000.0 * FPS)
        total = frames / FPS
        src = os.path.join(rec, sc["id"] + ".edit.mkv")  # tools/retime.py output, if any
        if not os.path.exists(src):
            src = os.path.join(rec, sc["id"] + ".webm")
        off = flash_offset(src, meta["offsetMs"] / 1000.0)
        print(sc["id"], "scene start in raw video:", round(off, 3), "s; wall-clock estimate", meta["offsetMs"] / 1000.0)
        inputs += [
            "-ss",
            f"{off:.3f}",
            "-i",
            src,
        ]
        chains.append(
            f"[{n}:v]fps={FPS},scale=1920:1080:flags=lanczos,tpad=stop_mode=clone:stop_duration=2,"
            f"trim=end_frame={frames},setpts=PTS-STARTPTS,format=yuv420p[v{n}]"
        )
        labels.append(f"[v{n}]")
        # Scene audio: sentences separated by GAP, padded to the scene length.
        parts, cursor = [], 0.0
        for i, text in enumerate(sc["beats"]):
            w, sr = sf.read(os.path.join(voice, f"{sc['id']}_{i}.wav"), dtype="float32")
            assert sr == SR, sr
            d = len(w) / sr
            cues.append((t + cursor, t + cursor + d, text))
            parts += [w, np.zeros(int(GAP * SR), dtype=np.float32)]
            cursor += d + GAP
        a = np.concatenate(parts)
        need = int(round(total * SR))
        a = np.pad(a, (0, max(0, need - len(a))))[:need]
        audio_parts.append(a)
        timeline.append(
            {
                "id": sc["id"],
                "title": sc["title"],
                "start": round(t, 2),
                "end": round(t + total, 2),
            }
        )
        t += total

    graph = (
        ";".join(chains) + ";" + "".join(labels) + f"concat=n={len(labels)}:v=1:a=0[v]"
    )
    video = os.path.join(work, "video.mkv")
    run(
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        *inputs,
        "-filter_complex",
        graph,
        "-map",
        "[v]",
        "-c:v",
        "libx264",
        "-preset",
        "slow",
        "-crf",
        "17",
        "-r",
        str(FPS),
        video,
    )

    narr = os.path.join(work, "narration.wav")
    sf.write(narr, np.concatenate(audio_parts), SR)

    srt = os.path.join(OUT, "brecha-recorrido.srt")
    with open(srt, "w", encoding="utf-8") as fh:
        for n, (a, b, text) in enumerate(cues, 1):
            fh.write(f"{n}\n{srt_time(a)} --> {srt_time(b)}\n{text}\n\n")

    mp4 = os.path.join(OUT, "brecha-recorrido.mp4")
    run(
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-i",
        video,
        "-i",
        narr,
        "-i",
        srt,
        "-af",
        "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000",
        "-map",
        "0:v",
        "-map",
        "1:a",
        "-map",
        "2:0",
        "-c:v",
        "copy",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-c:s",
        "mov_text",
        "-metadata:s:s:0",
        "language=spa",
        "-metadata:s:a:0",
        "language=spa",
        "-movflags",
        "+faststart",
        mp4,
    )
    json.dump(
        timeline,
        open(os.path.join(scratch, "timeline.json"), "w", encoding="utf-8"),
        indent=1,
        ensure_ascii=False,
    )
    print("duration", round(t, 1))
    for r in timeline:
        print(r)


if __name__ == "__main__":
    main()
