import pytest
from fastapi.testclient import TestClient

from .conftest import DATASETS, P, load_json

DEMO_Q = {
    "base_start": "2026-08-15",
    "base_end": "2026-08-30",
    "new_start": "2026-08-31",
    "new_end": "2026-09-14",
}


def test_health_in_snapshot_mode(snapshot_client: TestClient) -> None:
    body = snapshot_client.get(P + "/health").json()
    assert body["mode"] == "snapshot" and body["status"] == "ok"
    assert body["source"] == {"reachable": None}


@pytest.mark.parametrize(
    ("path", "name"),
    [
        ("/data/app", "app-data.json"),
        ("/data/kpis", "kpis_baseline.json"),
        ("/data/demo-loop", "demo_loop.json"),
    ],
)
def test_data_endpoints_serve_the_stored_json_plus_meta(
    snapshot_client: TestClient, path: str, name: str
) -> None:
    r = snapshot_client.get(P + path)
    assert r.status_code == 200
    body = r.json()
    meta = body.pop("meta")
    assert body == load_json(name)  # same shape and values as the file
    assert meta["source"] == "snapshot"
    assert meta["generated_at"].startswith("20")
    assert isinstance(meta["query_ms"], int)
    assert r.headers["x-brecha-source"] == "snapshot"


def test_kpi_target_for_relevo_matches_the_app(snapshot_client: TestClient) -> None:
    cat = snapshot_client.get(P + "/data/kpis").json()["catalogue"]
    assert cat["relevo_return_min"]["target"] == 18.48


def test_app_and_api_copies_of_the_snapshot_are_identical() -> None:
    app_dir = DATASETS.parent.parent.parent / "app" / "src" / "data"
    if not app_dir.is_dir():
        pytest.skip("frontend data not next to api/")
    for name in ("app-data.json", "kpis_baseline.json", "demo_loop.json"):
        assert (app_dir / name).read_bytes() == (DATASETS / name).read_bytes(), name


def test_verify_reproduces_the_retrospective_demo(snapshot_client: TestClient) -> None:
    r = snapshot_client.get(P + "/verify", params={"kpi": "relevo_return_min", **DEMO_Q})
    assert r.status_code == 200
    body = r.json()
    assert round(body["base"]["value"], 2) == 21.34
    assert round(body["next"]["value"], 2) == 26.32
    assert body["verdict"] == "empeora"
    assert body["verdictLabel"] == "Empeoramiento significativo"
    assert all(c["ok"] for c in body["checks"])
    assert body["meta"]["source"] == "snapshot"


def test_verify_matches_every_stored_result(snapshot_client: TestClient) -> None:
    demo = load_json("demo_loop.json")["results"]
    for stored in demo.values():
        r = snapshot_client.get(P + "/verify", params={"kpi": stored["metric"], **DEMO_Q})
        body = r.json()
        body.pop("meta")
        assert body == stored


def test_verify_other_periods_need_live_mode(snapshot_client: TestClient) -> None:
    q = {**DEMO_Q, "new_end": "2026-09-10"}
    r = snapshot_client.get(P + "/verify", params={"kpi": "relevo_return_min", **q})
    assert r.status_code == 409 and "live" in r.json()["detail"]


@pytest.mark.parametrize(
    "q",
    [
        {"kpi": "ore_gap_pct"},  # valid KPI id, but not comparable: allow-list
        {"kpi": "'; drop table ciclos; --"},
        {"kpi": "relevo_return_min", "base_start": "2026-13-45"},
        {"kpi": "relevo_return_min", "base_start": "2026-08-30", "base_end": "2026-08-15"},
        {"kpi": "relevo_return_min", "base_start": "2020-01-01", "base_end": "2026-01-01"},
        {"kpi": "relevo_return_min", "new_start": "not-a-date"},
    ],
)
def test_verify_validates_input(snapshot_client: TestClient, q: dict[str, str]) -> None:
    r = snapshot_client.get(P + "/verify", params={**DEMO_Q, **q})
    assert r.status_code == 422
    assert "drop table" not in r.text  # input is never echoed


def test_verify_range_comes_from_the_stored_kpis(snapshot_client: TestClient) -> None:
    body = snapshot_client.get(P + "/verify/range").json()
    assert body["source"] == "snapshot"
    assert body["first"] <= body["last"]
    assert body["n_cycles"] > 0


def test_verify_windows_lists_the_stored_periods(snapshot_client: TestClient) -> None:
    w = snapshot_client.get(P + "/verify/windows").json()
    assert {x["kpi"] for x in w} >= {"relevo_return_min", "register_gap_pct"}
    assert all(x["base_start"] == "2026-08-15" for x in w)


def test_datasets_allow_list_and_traversal(snapshot_client: TestClient) -> None:
    listed = snapshot_client.get(P + "/datasets").json()
    assert {d["name"] for d in listed} == {"app-data.json", "kpis_baseline.json", "demo_loop.json"}
    assert snapshot_client.get(P + "/datasets/app-data.json").status_code == 200
    for bad in ("secret.json", "..%2Fcases.json", "%2e%2e%2fcases.json", "app-data.json%00"):
        assert snapshot_client.get(P + f"/datasets/{bad}").status_code == 404


def test_cases_are_static_read_only_metadata(snapshot_client: TestClient) -> None:
    rows = snapshot_client.get(P + "/cases").json()
    assert [c["id"] for c in rows] == ["registro", "relevo", "carga", "telemetria", "higiene"]
    assert snapshot_client.get(P + "/cases/carga").json()["certainty"] == "condicionada"
    assert snapshot_client.get(P + "/cases/nope").status_code == 422


def test_security_headers(snapshot_client: TestClient) -> None:
    h = snapshot_client.get(P + "/data/kpis").headers
    assert h["x-content-type-options"] == "nosniff"
    assert h["cache-control"] == "no-store"
