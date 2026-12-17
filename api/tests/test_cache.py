"""TTL cache, refresh throttle and single computation, with a fake source and clock."""

import threading
from datetime import datetime, timedelta
from typing import Any

import pytest

from brecha.analytics.common import Row
from brecha.config import Settings
from brecha.service import DataService
from brecha.source import SourceData


class FakeDB:
    def __init__(self) -> None:
        self.loads = 0

    def load(self) -> SourceData:
        self.loads += 1
        t0 = datetime(2026, 8, 15, 8)
        cycles: list[Row] = []
        for i in range(40):
            a = t0 + timedelta(hours=i)
            cycles.append(
                {
                    "ciclo_id": i,
                    "camion": "CA01",
                    "turno": "A",
                    "pala": "PH01",
                    "carguio": "T",
                    "frente": "F",
                    "descarga": "BOT_1",
                    "toneladas": 210.0,
                    "toneladas_reales": 230.0,
                    "llega_carguio": a,
                    "sale_cargado": a + timedelta(minutes=6),
                    "llega_descarga": a + timedelta(minutes=12),
                    "sale_vacio": a + timedelta(minutes=14),
                    "fin": a + timedelta(minutes=20),
                    "has_operador": True,
                }
            )
        return SourceData(cycles, {}, [], [], query_ms=42)

    def close(self) -> None:
        pass

    def ping(self) -> bool:
        return True


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def setup(monkeypatch: pytest.MonkeyPatch, pg_dsn: str) -> tuple[DataService, FakeDB, Clock]:
    clock = Clock()
    monkeypatch.setattr("brecha.service.time.monotonic", clock)
    db = FakeDB()
    svc = DataService(
        Settings(source_mode="live", source_dsn=pg_dsn, cache_ttl_s=900, refresh_min_interval_s=60),
        db,  # type: ignore[arg-type]
    )
    return svc, db, clock


def test_computed_once_and_cached(setup: tuple[DataService, FakeDB, Clock]) -> None:
    svc, db, _ = setup
    first = svc.app_data()
    svc.kpis()
    svc.app_data()
    assert db.loads == 1
    assert first["meta"]["query_ms"] == 42 and first["meta"]["source"] == "live"


def test_expires_after_ttl(setup: tuple[DataService, FakeDB, Clock]) -> None:
    svc, db, clock = setup
    svc.app_data()
    clock.now += 899
    svc.app_data()
    assert db.loads == 1
    clock.now += 2
    svc.app_data()
    assert db.loads == 2


def test_refresh_is_throttled_to_once_a_minute(setup: tuple[DataService, FakeDB, Clock]) -> None:
    svc, db, clock = setup
    svc.app_data()
    clock.now += 30
    out = svc.app_data(refresh=True)
    assert db.loads == 1 and out["meta"]["refresh_throttled"] is True
    clock.now += 31  # 61 s since the last computation
    out = svc.app_data(refresh=True)
    assert db.loads == 2 and "refresh_throttled" not in out["meta"]
    clock.now += 10
    svc.app_data(refresh=True)
    assert db.loads == 2  # throttled again


def test_concurrent_first_requests_compute_once(setup: tuple[DataService, FakeDB, Clock]) -> None:
    svc, db, _ = setup
    results: list[Any] = []
    threads = [threading.Thread(target=lambda: results.append(svc.kpis())) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert db.loads == 1 and len(results) == 6


def test_verify_results_are_cached_per_bundle(setup: tuple[DataService, FakeDB, Clock]) -> None:
    svc, _, _ = setup
    args = ("hygiene_share_pct", ("2026-08-15", "2026-08-16"), ("2026-08-16", "2026-08-17"))
    a, _ = svc.verify(*args)
    b, _ = svc.verify(*args)
    assert a is b
    with pytest.raises(KeyError):
        svc.verify("ore_gap_pct", *args[1:])
