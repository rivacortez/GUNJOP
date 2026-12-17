"""Local Kokoro-82M narration, one WAV per sentence (same setup as video-manzanitas).

Nothing leaves this machine. Usage: python tools/tts.py <scenes.json> <out_dir>
Writes <out_dir>/<scene>_<n>.wav and <out_dir>/durations.json.
Only re-synthesizes sentences whose text changed (cache in durations.json).
"""

import json
import os
import sys

import kokoro_onnx
import numpy as np
import soundfile as sf

CACHE = os.path.join(os.path.expanduser("~"), ".cache", "hyperframes", "tts")
MODEL = os.path.join(CACHE, "models", "kokoro-v1.0.onnx")
VOICES = os.path.join(CACHE, "voices", "voices-v1.0.bin")
PAD_S = 0.06


def main() -> None:
    spec_path, out_dir = sys.argv[1], sys.argv[2]
    with open(spec_path, encoding="utf-8") as fh:
        spec = json.load(fh)
    os.makedirs(out_dir, exist_ok=True)
    dur_path = os.path.join(out_dir, "durations.json")
    cache = {}
    if os.path.exists(dur_path):
        with open(dur_path, encoding="utf-8") as fh:
            cache = json.load(fh)

    model = kokoro_onnx.Kokoro(MODEL, VOICES)
    out = {}
    for sc in spec["scenes"]:
        for i, text in enumerate(sc["beats"]):
            key = f"{sc['id']}_{i}"
            wav = os.path.join(out_dir, key + ".wav")
            prev = cache.get(key)
            if prev and prev["text"] == text and os.path.exists(wav):
                out[key] = prev
                continue
            samples, rate = model.create(
                text, voice=spec["voice"], speed=float(spec["speed"]), lang=spec["lang"]
            )
            samples = np.asarray(samples, dtype=np.float32)
            peak = float(np.max(np.abs(samples))) or 1.0
            samples = samples * min(1.0, 0.89 / peak)
            pad = np.zeros(int(PAD_S * rate), dtype=np.float32)
            samples = np.concatenate([pad, samples, pad])
            sf.write(wav, samples, rate)
            out[key] = {
                "text": text,
                "dur": round(len(samples) / rate, 3),
                "rate": rate,
            }
            print(key, out[key]["dur"])
    with open(dur_path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=2, ensure_ascii=False)
    print("total", round(sum(v["dur"] for v in out.values()), 1))


if __name__ == "__main__":
    main()
