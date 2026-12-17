"""The package against the reference implementation.

Runs the ORIGINAL pipeline (sql/*.sql + analysis/01..03 + build_app_data.py + verify.py) on
the synthetic source, in a temporary copy of the repo layout, and compares its outputs with
what the API computes through its own adapted queries and pure functions.
Skipped when the repo's analysis/ and sql/ folders are not next to api/ (e.g. in Docker).
"""

import csv
import json
import re
import shutil
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import psycopg
import pytest

from brecha.analytics import verifier
from brecha.config import Settings
from brecha.service import DataService
from brecha.source import SourceDB

from .conftest import REPO_ROOT
from .synthetic import Synthetic

pytestmark = pytest.mark.skipif(
    not (REPO_ROOT / "analysis" / "verify.py").is_file() or not (REPO_ROOT / "sql").is_dir(),
    reason="reference scripts not available",
)

CYCLE_COLS = [
    "ciclo_id",
    "camion",
    "operador",
    "turno",
    "pala",
    "carguio",
    "frente",
    "descarga",
    "toneladas",
    "toneladas_reales",
    "llega_carguio",
    "sale_cargado",
    "llega_descarga",
    "sale_vacio",
    "fin",
]
COPY_RE = re.compile(r"\\copy \((.*)\) to '[^']*' csv header", re.DOTALL)


def _run_sql_file(dsn: str, sql_file: Path, out: Path) -> None:
    """Run the `\\copy (...) to ... csv header` of a reference SQL file as COPY TO STDOUT."""
    m = COPY_RE.search(sql_file.read_text(encoding="utf-8"))
    assert m, sql_file
    with (
        psycopg.connect(dsn) as conn,
        conn.cursor() as cur,
        cur.copy(f"copy ({m.group(1)}) to stdout with csv header") as cp,
    ):
        data = b"".join(bytes(chunk) for chunk in cp)
    out.write_bytes(data.replace(b"\r\n", b"\n"))


def _write_ciclos(path: Path, synthetic: Synthetic) -> None:
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(CYCLE_COLS)
        for c in synthetic.cycles:
            w.writerow(["" if c[k] is None else c[k] for k in CYCLE_COLS])


def _py(root: Path, *args: str) -> None:
    res = subprocess.run(  # noqa: S603
        [sys.executable, "-I", *args], cwd=root, capture_output=True, text=True, check=False
    )
    assert res.returncode == 0, f"{args}\n{res.stdout[-800:]}\n{res.stderr[-2000:]}"


@pytest.fixture(scope="module")
def reference(tmp_path_factory: pytest.TempPathFactory, pg_dsn: str, synthetic: Synthetic) -> Path:
    root = tmp_path_factory.mktemp("repo")
    for d in ("analysis", "data/raw", "data/derived", "app/src/data"):
        (root / d).mkdir(parents=True, exist_ok=True)
    for name in (
        "01_register_and_impact.py",
        "02_fuel_time_speed.py",
        "03_shift_change_quality_ranking.py",
        "build_app_data.py",
        "verify.py",
    ):
        shutil.copy(REPO_ROOT / "analysis" / name, root / "analysis" / name)
    sql = REPO_ROOT / "sql"
    _write_ciclos(root / "data" / "raw" / "ciclos.csv", synthetic)
    _run_sql_file(
        pg_dsn, sql / "01_cycle_telemetry_features.sql", root / "data/raw/ciclos_telemetria.csv"
    )
    _run_sql_file(
        pg_dsn, sql / "02_gap_engine_state.sql", root / "data/derived/gaps_engine_state.csv"
    )
    _run_sql_file(
        pg_dsn, sql / "03_telemetry_quality.sql", root / "data/derived/telemetry_quality.csv"
    )
    _py(root, "analysis/01_register_and_impact.py")
    _py(root, "analysis/02_fuel_time_speed.py")
    _py(root, "analysis/03_shift_change_quality_ranking.py")
    _py(root, "analysis/build_app_data.py")
    return root


@pytest.fixture(scope="module")
def live_bundle(pg_dsn: str) -> Iterator[DataService]:
    settings = Settings(source_mode="live", source_dsn=pg_dsn)
    svc = DataService(settings, SourceDB(pg_dsn, 60))
    yield svc
    svc.close()


def test_app_data_equals_reference(reference: Path, live_bundle: DataService) -> None:
    expected = json.loads((reference / "app/src/data/app-data.json").read_text(encoding="utf-8"))
    got = live_bundle.app_data()
    got.pop("meta")
    assert list(got) == list(expected)
    assert all(expected.values()), [k for k, v in expected.items() if not v]  # not vacuous
    for table in expected:
        assert got[table] == expected[table], table


def test_kpis_equal_reference(reference: Path, live_bundle: DataService) -> None:
    out = reference / "kpis.json"
    _py(
        reference,
        "analysis/verify.py",
        "--csv",
        "data/raw/ciclos.csv",
        "--telemetry",
        "data/derived/telemetry_kpis.json",
        "--out",
        str(out),
    )
    expected = json.loads(out.read_text(encoding="utf-8"))
    got = live_bundle.kpis()
    for k in ("period", "overall", "weekly", "telemetry_per_truck", "catalogue"):
        assert got[k] == expected[k], k


def test_verifier_equals_reference(reference: Path, live_bundle: DataService) -> None:
    out = reference / "compare.json"
    _py(
        reference,
        "analysis/verify.py",
        "--csv",
        "data/raw/ciclos.csv",
        "--compare-cutoff",
        "2026-08-31",
        "--out",
        str(out),
    )
    expected: dict[str, Any] = json.loads(out.read_text(encoding="utf-8"))["results"]
    demo = live_bundle.demo_loop()
    by_metric = {r["metric"]: r for r in demo["results"].values()}
    assert set(by_metric) == set(expected) == set(verifier.METRICS)
    for metric, ref in expected.items():
        assert by_metric[metric] == json.loads(json.dumps(ref)), metric
