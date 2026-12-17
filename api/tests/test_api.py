"""Contract checks: the committed openapi.json is current and describes a read-only API."""

import json

from fastapi.testclient import TestClient

from brecha.config import Settings
from brecha.main import create_app

from .conftest import API_ROOT, P


def test_committed_openapi_is_current() -> None:
    spec = create_app(Settings(source_mode="snapshot", enable_docs=True)).openapi()
    committed = json.loads((API_ROOT / "openapi.json").read_text(encoding="utf-8"))
    assert committed == spec, "run: python scripts/export_openapi.py"


def test_contract_paths(snapshot_client: TestClient) -> None:
    paths = set(snapshot_client.get("/openapi.json").json()["paths"])
    assert paths == {
        f"{P}/health",
        f"{P}/data/app",
        f"{P}/data/kpis",
        f"{P}/data/demo-loop",
        f"{P}/verify",
        f"{P}/verify/windows",
        f"{P}/verify/range",
        f"{P}/datasets",
        f"{P}/datasets/{{name}}",
        f"{P}/cases",
        f"{P}/cases/{{case_id}}",
        f"{P}/discoveries",
        f"{P}/discoveries/runs",
        f"{P}/discoveries/ask",
        f"{P}/discoveries/lineage/{{topic}}",
        f"{P}/discoveries/ask/{{thread_id}}",
        f"{P}/discoveries/ask/{{thread_id}}/{{seq}}/payload",
        f"{P}/discoveries/runs/{{run_id}}",
        f"{P}/discoveries/{{discovery_id}}",
        f"{P}/discoveries/{{discovery_id}}/payload",
        f"{P}/discoveries/{{discovery_id}}/feedback",
    }


def test_no_database_of_its_own() -> None:
    # The API has no database of its own: no DATABASE_URL setting.
    assert not hasattr(Settings(), "database_url")
