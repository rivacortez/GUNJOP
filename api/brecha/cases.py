"""Case metadata (read-only, static JSON)."""

import json
from pathlib import Path

from .schemas import CaseOut


def load_cases(path: Path) -> list[CaseOut]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [CaseOut.model_validate(c) for c in raw["cases"]]
