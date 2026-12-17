"""Shared fixtures. The only database used by tests is an embedded Postgres (pgserver)
seeded with SYNTHETIC data. The real source is never contacted."""

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pgserver
import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from brecha.config import Settings
from brecha.main import create_app

from .synthetic import Synthetic, generate

P = "/api/v1"
API_ROOT = Path(__file__).resolve().parent.parent
DATASETS = API_ROOT / "data" / "datasets"
REPO_ROOT = API_ROOT.parent

SCHEMA_SQL = """
create table ciclos (
  ciclo_id bigint, camion text, operador text, turno text, pala text, carguio text,
  frente text, descarga text, toneladas double precision, toneladas_reales double precision,
  llega_carguio timestamp, sale_cargado timestamp, llega_descarga timestamp,
  sale_vacio timestamp, fin timestamp
);
create table telemetria (
  camion text, fecha_hora timestamp, x double precision, y double precision,
  cota double precision, velocidad double precision, rumbo double precision,
  caudal double precision, combustible double precision
);
create index telemetria_camion_fecha_hora on telemetria (camion, fecha_hora);
"""


@pytest.fixture(autouse=True)
def _isolated_agent_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    """No test ever sees a real key, starts the agent by accident or writes into api/var."""
    for k in ("OPENAI_API_KEY", "OPENAI_MODEL", "DISCOVERY_AGENT_ENABLED", "BRECHA_LOCAL_TOKEN"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("DISCOVERY_VAR_DIR", str(tmp_path / "var"))


@pytest.fixture(scope="session")
def synthetic() -> Synthetic:
    return generate()


@pytest.fixture(scope="session")
def pg_dsn(tmp_path_factory: pytest.TempPathFactory, synthetic: Synthetic) -> Iterator[str]:
    """DSN (no password) of an embedded Postgres holding the synthetic dataset."""
    server = pgserver.get_server(  # type: ignore[attr-defined]
        tmp_path_factory.mktemp("pg"), cleanup_mode="stop"
    )
    uri = conninfo_to_dict(server.get_uri())
    dsn = make_conninfo(
        host=uri.get("host"), port=uri.get("port"), dbname=uri["dbname"], user=uri["user"]
    )
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute(SCHEMA_SQL)
        cols = (
            "ciclo_id, camion, operador, turno, pala, carguio, frente, descarga, toneladas, "
            "toneladas_reales, llega_carguio, sale_cargado, llega_descarga, sale_vacio, fin"
        )
        with conn.cursor() as cur, cur.copy(f"copy ciclos ({cols}) from stdin") as cp:
            for c in synthetic.cycles:
                cp.write_row([c[k.strip()] for k in cols.split(",")])
        with conn.cursor() as cur, cur.copy("copy telemetria from stdin") as cp:
            for row in synthetic.telemetry:
                cp.write_row(row)
        conn.execute("analyze")
    yield dsn
    server.cleanup()


@pytest.fixture
def live_settings(pg_dsn: str) -> Settings:
    return Settings(source_mode="live", source_dsn=pg_dsn, cache_ttl_s=900)


@pytest.fixture
def snapshot_client() -> Iterator[TestClient]:
    with TestClient(create_app(Settings(source_mode="snapshot"))) as c:
        yield c


def load_json(name: str) -> Any:
    return json.loads((DATASETS / name).read_text(encoding="utf-8"))


@pytest.fixture(scope="session")
def live_client(pg_dsn: str) -> Iterator[TestClient]:
    settings = Settings(source_mode="live", source_dsn=pg_dsn, cache_ttl_s=3600)
    with TestClient(create_app(settings)) as c:
        yield c
