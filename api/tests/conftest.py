import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from brecha.config import Settings
from brecha.main import create_app

ORIGIN = "https://brecha.example"
TOKEN = "test-admin-token"
P = "/api/v1"


@pytest.fixture
def data_dir(tmp_path: Path) -> Path:
    d = tmp_path / "datasets"
    d.mkdir()
    (d / "app-data.json").write_text(json.dumps({"ok": True}), encoding="utf-8")
    (tmp_path / "secret.json").write_text("{}", encoding="utf-8")  # outside the data dir
    (d / "not-listed.json").write_text("{}", encoding="utf-8")  # inside, but not allow-listed
    return d


def make_settings(tmp_path: Path, data_dir: Path, **over: object) -> Settings:
    base: dict[str, object] = {
        "database_url": f"sqlite:///{tmp_path / 'test.db'}",
        "cors_origins": ORIGIN,
        "admin_token": TOKEN,
        "data_dir": data_dir,
        "dataset_allowlist": "app-data.json,missing.json",
        "rate_limit_writes": 1000,
    }
    base.update(over)
    return Settings(**base)  # type: ignore[arg-type]


@pytest.fixture
def client(tmp_path: Path, data_dir: Path) -> Iterator[TestClient]:
    with TestClient(create_app(make_settings(tmp_path, data_dir))) as c:
        yield c
