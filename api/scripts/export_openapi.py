"""Write the OpenAPI spec to api/openapi.json (no database needed)."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from brecha.config import Settings  # noqa: E402
from brecha.main import create_app  # noqa: E402

app = create_app(Settings(database_url="sqlite:///:memory:", enable_docs=True))
spec = app.openapi()
(ROOT / "openapi.json").write_text(
    json.dumps(spec, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
)
print(f"wrote openapi.json ({len(spec['paths'])} paths)")
