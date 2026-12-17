"""Live-mode code path against the SYNTHETIC embedded Postgres."""

import json
import re
from typing import Any

import psycopg
import pytest
from fastapi.testclient import TestClient

from brecha.config import Settings
from brecha.main import create_app
from brecha.source import SourceDB

from .conftest import P, load_json
from .synthetic import OPERATORS

DEMO_Q = {
    "base_start": "2026-08-15",
    "base_end": "2026-08-30",
    "new_start": "2026-08-31",
    "new_end": "2026-09-14",
}
FORBIDDEN_KEYS = {"operador", "operator", "x", "y", "ciclo_id", "fecha_hora"}


def shape(v: Any) -> Any:
    """Structure of a JSON value: keys and primitive kinds (None matches anything)."""
    if isinstance(v, dict):
        return {k: shape(x) for k, x in v.items() if not re.fullmatch(r"CA\d+_cycles.*", k)}
    if isinstance(v, list):
        return [shape(v[0])] if v else []
    if isinstance(v, bool):
        return "bool"
    if isinstance(v, int | float):
        return "num"
    if isinstance(v, str):
        return "str"
    return None


def assert_same_shape(got: Any, want: Any, path: str = "$") -> None:
    if got is None or want is None:
        return
    if isinstance(want, dict):
        assert isinstance(got, dict), path
        assert list(got) == list(want), f"{path}: keys {list(got)} != {list(want)}"
        for k in want:
            assert_same_shape(got[k], want[k], f"{path}.{k}")
    elif isinstance(want, list):
        assert isinstance(got, list), path
        if want:
            assert got, f"{path}: empty in live output"
            assert_same_shape(got[0], want[0], f"{path}[0]")
    else:
        assert got == want, f"{path}: {got} != {want}"


def keys_of(obj: Any) -> set[str]:
    if isinstance(obj, dict):
        out = {str(k).lower() for k in obj}
        for v in obj.values():
            out |= keys_of(v)
        return out
    if isinstance(obj, list):
        out = set()
        for v in obj:
            out |= keys_of(v)
        return out
    return set()


# ---- parity with the published JSON -----------------------------------------------
def test_live_app_data_has_the_published_structure(live_client: TestClient) -> None:
    body = live_client.get(P + "/data/app").json()
    assert body.pop("meta")["source"] == "live"
    assert_same_shape(shape(body), shape(load_json("app-data.json")))


def test_live_kpis_have_the_published_structure(live_client: TestClient) -> None:
    body = live_client.get(P + "/data/kpis").json()
    assert body.pop("meta")["source"] == "live"
    want = load_json("kpis_baseline.json")
    assert_same_shape(shape(body), shape(want))
    assert body["catalogue"] == want["catalogue"]  # targets included (relevo 18.48)
    assert body["schema"] == "brecha.kpis.v1"


def test_live_demo_loop_has_the_published_structure(live_client: TestClient) -> None:
    body = live_client.get(P + "/data/demo-loop").json()
    assert body.pop("meta")["source"] == "live"
    want = load_json("demo_loop.json")
    assert_same_shape(shape(body), shape(want))
    assert set(body["results"]) == set(want["results"])


def test_meta_in_every_payload(live_client: TestClient) -> None:
    for path, extra in (
        ("/data/app", {}),
        ("/data/kpis", {}),
        ("/data/demo-loop", {}),
        ("/verify", {"kpi": "relevo_return_min", **DEMO_Q}),
    ):
        meta = live_client.get(P + path, params=extra).json()["meta"]
        assert meta["source"] == "live"
        assert meta["generated_at"]
        assert isinstance(meta["query_ms"], int) and meta["query_ms"] >= 0


# ---- verify -----------------------------------------------------------------------
def test_live_verify_any_period(live_client: TestClient) -> None:
    r = live_client.get(P + "/verify", params={"kpi": "register_gap_pct", **DEMO_Q})
    assert r.status_code == 200
    body = r.json()
    assert body["metric"] == "register_gap_pct"
    assert body["bootstrap"]["B"] == 2000 and body["bootstrap"]["seed"] == 20261217
    assert body["verdict"] in {"mejora", "empeora", "sin_diferencia", "no_comparable"}
    assert {c["id"] for c in body["checks"]} == {"hour", "route", "trucks", "material"}
    # the same call twice is deterministic (seeded bootstrap)
    again = live_client.get(P + "/verify", params={"kpi": "register_gap_pct", **DEMO_Q}).json()
    assert again["ci95"] == body["ci95"]


def test_live_verify_with_too_little_data_says_so(live_client: TestClient) -> None:
    q = {**DEMO_Q, "base_end": "2026-08-16", "new_start": "2026-09-13"}
    body = live_client.get(P + "/verify", params={"kpi": "relevo_return_min", **q}).json()
    assert body["verdict"] == "insuficiente"


def test_live_verify_range_reports_the_dates_with_cycles(live_client: TestClient) -> None:
    r = live_client.get(P + "/verify/range")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"first", "last", "n_cycles", "source"}
    assert body["source"] == "live"
    assert body["first"] <= body["last"]
    assert body["n_cycles"] > 0
    # the range is exactly what /verify can use: the whole range is accepted
    q = {"base_start": body["first"], "base_end": body["last"]}
    q |= {"new_start": body["first"], "new_end": body["last"]}
    assert (
        live_client.get(P + "/verify", params={"kpi": "relevo_return_min", **q}).status_code == 200
    )


# ---- privacy ------------------------------------------------------------------------
def test_no_response_contains_operators_coordinates_or_rows(live_client: TestClient) -> None:
    urls: list[tuple[str, dict[str, str]]] = [
        ("/health", {}),
        ("/data/app", {}),
        ("/data/kpis", {}),
        ("/data/demo-loop", {}),
        ("/verify", {"kpi": "relevo_return_min", **DEMO_Q}),
        ("/verify", {"kpi": "hygiene_share_pct", **DEMO_Q}),
        ("/verify/windows", {}),
        ("/verify/range", {}),
        ("/verify", {"kpi": "nope"}),  # error bodies too
        ("/datasets", {}),
        ("/datasets/app-data.json", {}),
        ("/cases", {}),
    ]
    for path, q in urls:
        r = live_client.get(P + path, params=q)
        text = r.text
        for name in OPERATORS:
            assert name not in text, f"{name} leaked by {path}"
        assert "OPERADOR_SINTETICO" not in text.upper(), path
        assert not (keys_of(r.json()) & FORBIDDEN_KEYS), f"forbidden key in {path}"
    assert not (keys_of(live_client.get("/openapi.json").json()["paths"]) & FORBIDDEN_KEYS)


def test_payloads_are_aggregates_not_rows(live_client: TestClient, synthetic: Any) -> None:
    app = live_client.get(P + "/data/app").json()
    biggest = max(len(v) for v in app.values() if isinstance(v, list))
    assert biggest < len(synthetic.cycles) / 4  # nothing close to one entry per cycle
    assert len(json.dumps(app)) < 200_000
    # per-cycle fields never appear
    assert not (keys_of(app) & {"llega_carguio", "sale_cargado", "toneladas", "camion_id"})
    # raw telemetry coordinates (floats in 0..1000) are not echoed: no `x`/`y` keys, checked above


# ---- the connection itself is read only ------------------------------------------------
def test_source_connection_is_read_only(live_client: TestClient, pg_dsn: str) -> None:
    live_client.get(P + "/data/app")  # make sure the pool is open
    service = live_client.app.state.service  # type: ignore[attr-defined]
    pool = service.db._ensure_pool()
    with pool.connection() as conn:
        assert (
            conn.execute("show default_transaction_read_only").fetchone()[
                "default_transaction_read_only"
            ]
            == "on"
        )
        assert (
            conn.execute("show application_name").fetchone()["application_name"]
            == "brecha-readonly"
        )
        assert conn.execute("show statement_timeout").fetchone()["statement_timeout"] == "1min"
        for sql in (
            "insert into ciclos (ciclo_id) values (-1)",
            "update ciclos set toneladas = 0",
            "delete from telemetria",
            "create table x (a int)",
            "truncate ciclos",
        ):
            with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
                conn.execute(sql)
            conn.rollback()
    assert pool.max_size <= 2


def test_application_name_is_visible_to_the_dba(live_client: TestClient, pg_dsn: str) -> None:
    live_client.get(P + "/data/app")
    with psycopg.connect(pg_dsn) as conn:
        n = conn.execute(
            "select count(*) from pg_stat_activity where application_name = 'brecha-readonly'"
        ).fetchone()
    assert n is not None and n[0] >= 1


def test_live_mode_only_answers_local_clients(pg_dsn: str) -> None:
    app = create_app(Settings(source_mode="live", source_dsn=pg_dsn))
    remote = TestClient(app, client=("203.0.113.9", 5000))
    assert remote.get(P + "/health").status_code == 403
    assert TestClient(app, client=("127.0.0.1", 5000)).get(P + "/cases").status_code == 200


def test_health_reports_source_reachability(live_client: TestClient) -> None:
    body = live_client.get(P + "/health").json()
    assert body["mode"] == "live" and body["source"] == {"reachable": True}


def test_unreachable_source_is_a_clean_503_without_details() -> None:
    dsn = "host=127.0.0.1 port=1 dbname=nodb user=nobody"
    settings = Settings(source_mode="live", source_dsn=dsn)
    from brecha.service import DataService

    svc = DataService(settings, SourceDB(dsn, 5, connect_wait_s=1))
    with TestClient(create_app(settings, svc)) as c:
        h = c.get(P + "/health").json()
        assert h["status"] == "degraded" and h["source"] == {"reachable": False}
        assert c.get(P + "/health", params={"strict": "true"}).status_code == 503
        r = c.get(P + "/data/app")
        assert r.status_code == 503
        assert "nodb" not in r.text and "nobody" not in r.text and "127.0.0.1" not in r.text
