"""Copy the aggregate JSON files from the frontend into api/data/datasets.

Render only deploys the `api` root directory, so the files must live inside it.
Run this after the frontend regenerates its aggregates.
"""

import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "app" / "src" / "data"
DST = ROOT / "data" / "datasets"
NAMES = ("app-data.json", "kpis_baseline.json", "demo_loop.json")

DST.mkdir(parents=True, exist_ok=True)
for name in NAMES:
    shutil.copyfile(SRC / name, DST / name)
    print("copied", name)
