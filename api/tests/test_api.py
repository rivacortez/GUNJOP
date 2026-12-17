from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from brecha.models import DecisionLogEntry

from .conftest import ORIGIN, TOKEN, P, make_settings

CASES = ["registro", "relevo", "carga", "telemetria", "higiene"]


def verification_body(**over: object) -> dict[str, object]:
    body: dict[str, object] = {
        "case_id": "registro",
        "kpi_id": "register_gap_pct",
        "author_role": "planificador",
        "baseline": {
            "period": {"start": "2026-08-15", "end": "2026-08-31"},
            "n": 4000,
            "clusters": 120,
        },
        "new": {"period": {"start": "2026-09-01", "end": "2026-09-15"}, "n": 3900, "clusters": 118},
        "effect": -2.4,
        "ci_low": -3.9,
        "ci_high": -0.9,
        "unit": "%",
        "verdict": "mejora significativa",
        "checks": [{"id": "same-routes", "label": "Mismas rutas", "passed": True}],
    }
    body.update(over)
    return body


# ---- cases ----
def test_cases_seeded(client: TestClient) -> None:
    r = client.get(f"{P}/cases")
    assert r.status_code == 200
    assert [c["id"] for c in r.json()] == CASES
    one = client.get(f"{P}/cases/carga").json()
    assert one["certainty"] == "condicionada" and one["owner_roles"]
    assert client.get(f"{P}/cases/nope").status_code == 422


def test_cases_are_read_only(client: TestClient) -> None:
    assert client.post(f"{P}/cases", json={}).status_code == 405
    assert client.delete(f"{P}/cases/registro").status_code == 405


# ---- decisions ----
def test_decisions_start_pending_and_update(client: TestClient) -> None:
    rows = client.get(f"{P}/decisions").json()
    assert len(rows) == 5 and all(d["status"] == "pendiente" for d in rows)
    r = client.put(
        f"{P}/decisions/registro",
        json={"status": "aprobada", "justification": "Auditar primero", "author_role": "gerente"},
    )
    assert r.status_code == 200 and r.json()["status"] == "aprobada"
    assert client.get(f"{P}/decisions/registro").json()["author_role"] == "gerente"


def test_decision_requires_justification_unless_pending(client: TestClient) -> None:
    r = client.put(
        f"{P}/decisions/registro", json={"status": "rechazada", "author_role": "gerente"}
    )
    assert r.status_code == 422
    ok = client.put(
        f"{P}/decisions/registro", json={"status": "pendiente", "author_role": "gerente"}
    )
    assert ok.status_code == 200


@pytest.mark.parametrize(
    "body",
    [
        {"status": "maybe", "justification": "x", "author_role": "gerente"},
        {"status": "aprobada", "justification": "x", "author_role": "ceo"},
        {"status": "aprobada", "justification": "x", "author_role": "gerente", "extra": 1},
    ],
)
def test_decision_validation(client: TestClient, body: dict[str, object]) -> None:
    assert client.put(f"{P}/decisions/registro", json=body).status_code == 422


# ---- decision log (append-only) --------------------------------------------------
def test_decision_change_is_logged(client: TestClient) -> None:
    client.put(
        f"{P}/decisions/relevo",
        json={
            "status": "diferida",
            "justification": "Falta seguridad",
            "author_role": "jefe_guardia",
        },
    )
    log = client.get(f"{P}/decision-log", params={"case_id": "relevo"}).json()
    assert log[0]["stage"] == "decision" and log[0]["actor_role"] == "jefe_guardia"
    assert log[0]["why"] == "Falta seguridad"


def test_log_append_and_filters(client: TestClient) -> None:
    r = client.post(
        f"{P}/decision-log",
        json={
            "case_id": "carga",
            "stage": "demostracion",
            "actor_role": "mantenimiento",
            "what": "Revisó evidencia",
        },
    )
    assert r.status_code == 201 and r.json()["id"] > 0
    assert len(client.get(f"{P}/decision-log", params={"limit": 1}).json()) == 1
    assert client.get(f"{P}/decision-log", params={"limit": 0}).status_code == 422


def test_log_has_no_update_or_delete_routes(client: TestClient) -> None:
    entry = client.post(
        f"{P}/decision-log",
        json={"case_id": "carga", "stage": "decision", "actor_role": "gerente", "what": "x"},
    ).json()
    for method in ("put", "patch", "delete"):
        for url in (f"{P}/decision-log/{entry['id']}", f"{P}/decision-log"):
            assert getattr(client, method)(url).status_code in (404, 405)


def test_log_orm_guard_blocks_update_and_delete(client: TestClient) -> None:
    client.post(
        f"{P}/decision-log",
        json={"case_id": "carga", "stage": "decision", "actor_role": "gerente", "what": "x"},
    )
    factory = client.app.state.session_factory  # type: ignore[attr-defined]
    db: Session
    with factory() as db:
        row = db.query(DecisionLogEntry).first()
        assert row is not None
        row.what = "tampered"
        with pytest.raises(RuntimeError, match="append-only"):
            db.flush()
        db.rollback()
        row = db.query(DecisionLogEntry).first()
        assert row is not None
        db.delete(row)
        with pytest.raises(RuntimeError, match="append-only"):
            db.flush()
        db.rollback()
        assert db.execute(text("SELECT count(*) FROM decision_log")).scalar_one() >= 1


# ---- actions ----
def test_actions_crud(client: TestClient) -> None:
    seeded = client.get(f"{P}/actions").json()
    assert seeded and all(a["origin"] == "sugerida" for a in seeded)
    created = client.post(
        f"{P}/actions",
        json={
            "case_id": "higiene",
            "title": "Validar frente obligatorio",
            "owner_role": "despachador",
            "due_date": "2026-10-01",
            "kpi_id": "hygiene_issue_cycles",
        },
    )
    assert created.status_code == 201
    a = created.json()
    assert a["state"] == "pendiente" and a["origin"] == "manual"
    patched = client.patch(
        f"{P}/actions/{a['id']}", json={"state": "en curso", "notes": "Iniciado"}
    )
    assert patched.json()["state"] == "en curso" and patched.json()["notes"] == "Iniciado"
    assert client.get(f"{P}/actions", params={"state": "en curso"}).json()[0]["id"] == a["id"]
    assert client.get(f"{P}/actions/{a['id']}").status_code == 200
    assert client.delete(f"{P}/actions/{a['id']}").status_code == 204
    assert client.get(f"{P}/actions/{a['id']}").status_code == 404
    stages = [
        e["what"] for e in client.get(f"{P}/decision-log", params={"case_id": "higiene"}).json()
    ]
    assert any("eliminada" in w for w in stages) and any("en curso" in w for w in stages)


@pytest.mark.parametrize(
    "patch",
    [{"state": "terminado"}, {"owner_role": None}, {"case_id": "carga"}, {"kpi_id": "made_up"}],
)
def test_action_patch_validation(client: TestClient, patch: dict[str, object]) -> None:
    aid = client.get(f"{P}/actions").json()[0]["id"]
    assert client.patch(f"{P}/actions/{aid}", json=patch).status_code == 422


def test_action_rejects_bad_create(client: TestClient) -> None:
    bad = {"case_id": "registro", "title": "", "owner_role": "gerente"}
    assert client.post(f"{P}/actions", json=bad).status_code == 422
    bad = {"case_id": "registro", "title": "x", "owner_role": "gerente", "due_date": "mañana"}
    assert client.post(f"{P}/actions", json=bad).status_code == 422


# ---- interventions ----
def test_interventions_crud(client: TestClient) -> None:
    body = {
        "case_id": "relevo",
        "owner_role": "jefe_guardia",
        "reduction_pct": 25,
        "target": "Retorno vacío <= 10 min",
        "pilot_conditions": "Una guardia, misma ruta",
        "free_text": "Relevo en punto fijo",
        "window_start": "2026-10-01",
        "window_end": "2026-10-15",
    }
    r = client.post(f"{P}/interventions", json=body)
    assert r.status_code == 201
    iid = r.json()["id"]
    body["reduction_pct"] = 30
    assert client.put(f"{P}/interventions/{iid}", json=body).json()["reduction_pct"] == 30
    assert client.get(f"{P}/interventions", params={"case_id": "relevo"}).json()[0]["id"] == iid
    assert (
        client.put(f"{P}/interventions/{iid}", json={**body, "case_id": "carga"}).status_code == 422
    )
    assert client.post(f"{P}/interventions", json={**body, "reduction_pct": 140}).status_code == 422
    assert (
        client.post(f"{P}/interventions", json={**body, "window_end": "2026-09-01"}).status_code
        == 422
    )
    assert client.delete(f"{P}/interventions/{iid}").status_code == 204
    assert client.get(f"{P}/interventions/{iid}").status_code == 404


# ---- verifications ----
def test_verifications_crud(client: TestClient) -> None:
    r = client.post(f"{P}/verifications", json=verification_body())
    assert r.status_code == 201
    v = r.json()
    assert v["baseline"]["n"] == 4000 and v["new"]["period"]["start"] == "2026-09-01"
    assert v["verdict"] == "mejora significativa"
    assert client.get(f"{P}/verifications/{v['id']}").json() == v
    assert (
        client.get(f"{P}/verifications", params={"case_id": "registro"}).json()[0]["id"] == v["id"]
    )
    assert client.delete(f"{P}/verifications/{v['id']}").status_code == 204
    assert client.get(f"{P}/verifications/{v['id']}").status_code == 404


@pytest.mark.parametrize("field", ["rows", "cycles", "data", "csv", "records", "raw"])
def test_verification_rejects_row_level_fields(client: TestClient, field: str) -> None:
    payload = verification_body(**{field: [{"ciclo_id": 1, "toneladas_reales": 230.1}]})
    r = client.post(f"{P}/verifications", json=payload)
    assert r.status_code == 422
    assert "230.1" not in r.text  # the offending payload is not echoed back


def test_verification_rejects_nested_row_level_fields(client: TestClient) -> None:
    body = verification_body()
    body["baseline"] = {**body["baseline"], "rows": [[1, 2, 3]]}  # type: ignore[dict-item]
    assert client.post(f"{P}/verifications", json=body).status_code == 422
    body = verification_body(checks=[{"id": "a", "label": "b", "passed": True, "row": 1}])
    assert client.post(f"{P}/verifications", json=body).status_code == 422


@pytest.mark.parametrize(
    "over",
    [
        {"verdict": "quizás"},
        {"kpi_id": "nope"},
        {"effect": float("inf")},
        {"ci_low": 5.0, "ci_high": 1.0},
        {"notes": "x" * 1001},
        {"checks": [{"id": "a", "label": "b", "passed": True}] * 21},
        {
            "baseline": {
                "period": {"start": "2026-09-01", "end": "2026-08-01"},
                "n": 1,
                "clusters": 1,
            }
        },
    ],
)
def test_verification_strict_validation(client: TestClient, over: dict[str, object]) -> None:
    import json as _json

    raw = _json.dumps(verification_body(**over), allow_nan=True)
    r = client.post(f"{P}/verifications", content=raw, headers={"content-type": "application/json"})
    assert r.status_code == 422


def test_verification_oversized_body_rejected(client: TestClient) -> None:
    big = verification_body(notes="x" * 200_000)
    r = client.post(f"{P}/verifications", json=big)
    assert r.status_code == 413


def test_oversized_body_without_content_length(client: TestClient) -> None:
    def gen() -> Iterator[bytes]:
        for _ in range(200):
            yield b"x" * 1024

    r = client.post(
        f"{P}/verifications", content=gen(), headers={"content-type": "application/json"}
    )
    assert r.status_code == 413


# ---- learning ----
def test_learning_crud(client: TestClient) -> None:
    assert client.get(f"{P}/learning/carga").status_code == 404
    body = {
        "outcome": "modificar",
        "rationale": "El piloto ayudó a medias",
        "author_role": "gerente",
    }
    r = client.put(f"{P}/learning/carga", json=body)
    assert r.status_code == 200 and r.json()["outcome"] == "modificar"
    body["outcome"] = "mantener"
    assert client.put(f"{P}/learning/carga", json=body).json()["outcome"] == "mantener"
    assert len(client.get(f"{P}/learning").json()) == 1
    assert client.put(f"{P}/learning/carga", json={**body, "rationale": ""}).status_code == 422
    assert client.put(f"{P}/learning/carga", json={**body, "outcome": "otro"}).status_code == 422
    assert client.delete(f"{P}/learning/carga").status_code == 204
    assert client.get(f"{P}/learning/carga").status_code == 404


# ---- datasets ----
def test_dataset_served(client: TestClient) -> None:
    assert client.get(f"{P}/datasets").json() == [{"name": "app-data.json", "size_bytes": 12}]
    r = client.get(f"{P}/datasets/app-data.json")
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert r.headers["content-type"].startswith("application/json")


@pytest.mark.parametrize(
    "name",
    [
        "not-listed.json",  # exists but not allow-listed
        "missing.json",  # allow-listed but absent
        "..%2Fsecret.json",
        "%2e%2e%2fsecret.json",
        "..%5Csecret.json",
        "..\\secret.json",
        "app-data.json%00.png",
        "app-data.json%2F..",
        "%2Fetc%2Fpasswd",
        "C%3A%5Cwindows%5Cwin.ini",
        "....//secret.json",
        "APP-DATA.JSON",
    ],
)
def test_dataset_allowlist_and_traversal(client: TestClient, name: str) -> None:
    r = client.get(f"{P}/datasets/{name}")
    assert r.status_code == 404
    assert "secret" not in r.text


def test_datasets_are_get_only(client: TestClient) -> None:
    assert client.post(f"{P}/datasets/app-data.json", json={}).status_code == 405
    assert client.delete(f"{P}/datasets/app-data.json").status_code == 405


# ---- health ----
def test_health(client: TestClient) -> None:
    r = client.get(f"{P}/health")
    assert r.status_code == 200
    assert r.json()["db"] == "ok" and r.json()["status"] == "ok"


def test_health_reports_db_down(client: TestClient) -> None:
    client.app.state.session_factory = _broken_factory  # type: ignore[attr-defined]
    r = client.get(f"{P}/health")
    assert r.status_code == 200 and r.json()["db"] == "error"
    assert client.get(f"{P}/health", params={"strict": "true"}).status_code == 503


def _broken_factory():  # type: ignore[no-untyped-def]
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    return sessionmaker(create_engine("sqlite:////nonexistent-dir/x.db"))()


# ---- CORS, headers, errors ----
def test_cors_allowed_origin(client: TestClient) -> None:
    r = client.get(f"{P}/cases", headers={"Origin": ORIGIN})
    assert r.headers["access-control-allow-origin"] == ORIGIN
    assert "access-control-allow-credentials" not in r.headers


def test_cors_blocked_origin(client: TestClient) -> None:
    r = client.get(f"{P}/cases", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in r.headers


def test_cors_preflight(client: TestClient) -> None:
    ok = client.options(
        f"{P}/actions",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert ok.status_code == 200 and ok.headers["access-control-allow-origin"] == ORIGIN
    bad = client.options(
        f"{P}/actions",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert bad.status_code == 400


def test_cors_wildcard_rejected(tmp_path, data_dir) -> None:  # type: ignore[no-untyped-def]
    from brecha.main import create_app

    with pytest.raises(ValueError):
        create_app(make_settings(tmp_path, data_dir, cors_origins="*"))


def test_security_headers(client: TestClient) -> None:
    h = client.get(f"{P}/cases").headers
    assert h["x-content-type-options"] == "nosniff"
    assert h["x-frame-options"] == "DENY"
    assert h["referrer-policy"] == "no-referrer"
    assert "default-src 'none'" in h["content-security-policy"]
    assert h["cache-control"] == "no-store"


def test_unhandled_error_has_no_stack_trace(tmp_path, data_dir) -> None:  # type: ignore[no-untyped-def]
    from brecha.main import create_app

    app = create_app(make_settings(tmp_path, data_dir))

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("secret internals /srv/app/file.py")

    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.get("/boom")
    assert r.status_code == 500
    assert r.json() == {"detail": "Internal server error"}
    assert "secret" not in r.text and "Traceback" not in r.text


# ---- rate limit ----
def test_rate_limit_on_writes_only(tmp_path, data_dir) -> None:  # type: ignore[no-untyped-def]
    from brecha.main import create_app

    app = create_app(
        make_settings(tmp_path, data_dir, rate_limit_writes=3, rate_limit_window_seconds=60)
    )
    body = {"case_id": "carga", "title": "t", "owner_role": "gerente"}
    with TestClient(app) as c:
        codes = [c.post(f"{P}/actions", json=body).status_code for _ in range(5)]
        assert codes == [201, 201, 201, 429, 429]
        r = c.post(f"{P}/actions", json=body)
        assert int(r.headers["retry-after"]) >= 1
        for _ in range(10):  # reads are never limited
            assert c.get(f"{P}/cases").status_code == 200


def test_rate_limit_is_per_ip_behind_proxy(tmp_path, data_dir) -> None:  # type: ignore[no-untyped-def]
    from brecha.main import create_app

    app = create_app(make_settings(tmp_path, data_dir, rate_limit_writes=1, trust_proxy_hops=1))
    body = {"case_id": "carga", "title": "t", "owner_role": "gerente"}
    with TestClient(app) as c:

        def post(ip: str) -> int:
            # a spoofed leftmost entry must not matter; the proxy-appended one does
            r = c.post(
                f"{P}/actions", json=body, headers={"x-forwarded-for": f"1.1.1.{ip}, 9.9.9.{ip}"}
            )
            return int(r.status_code)

        assert post("1") == 201
        assert post("1") == 429
        assert post("2") == 201


# ---- admin ----
def test_admin_reset_requires_token(client: TestClient) -> None:
    url = f"{P}/admin/reset-demo"
    assert client.post(url).status_code == 401
    assert client.post(url, headers={"X-Admin-Token": "wrong"}).status_code == 401


def test_admin_reset_restores_demo_state(client: TestClient) -> None:
    client.put(
        f"{P}/decisions/registro",
        json={"status": "aprobada", "justification": "ok", "author_role": "gerente"},
    )
    client.post(f"{P}/actions", json={"case_id": "carga", "title": "t", "owner_role": "gerente"})
    client.put(
        f"{P}/learning/carga",
        json={"outcome": "mantener", "rationale": "r", "author_role": "gerente"},
    )
    r = client.post(f"{P}/admin/reset-demo", headers={"X-Admin-Token": TOKEN})
    assert r.status_code == 200 and r.json()["seeded_actions"] == 6
    assert all(d["status"] == "pendiente" for d in client.get(f"{P}/decisions").json())
    assert len(client.get(f"{P}/actions").json()) == 6
    assert client.get(f"{P}/learning").json() == []
    log = client.get(f"{P}/decision-log").json()
    assert len(log) == 1 and log[0]["actor_role"] is None


def test_admin_disabled_without_env_token(tmp_path, data_dir) -> None:  # type: ignore[no-untyped-def]
    from brecha.main import create_app

    with TestClient(create_app(make_settings(tmp_path, data_dir, admin_token=None))) as c:
        r = c.post(f"{P}/admin/reset-demo", headers={"X-Admin-Token": "anything"})
        assert r.status_code == 404
        assert c.post(f"{P}/admin/reset-demo").status_code == 404


# ---- startup ----
def test_restart_does_not_reseed_deleted_items(  # type: ignore[no-untyped-def]
    tmp_path, data_dir
) -> None:
    from brecha.main import create_app

    s = make_settings(tmp_path, data_dir)
    with TestClient(create_app(s)) as c:
        for a in c.get(f"{P}/actions").json():
            c.delete(f"{P}/actions/{a['id']}")
    with TestClient(create_app(s)) as c:  # second start: migrations are a no-op, no re-seed
        assert c.get(f"{P}/actions").json() == []
        assert len(c.get(f"{P}/decisions").json()) == 5


def test_postgres_url_is_normalized() -> None:
    from brecha.config import normalize_database_url

    assert normalize_database_url("postgres://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert normalize_database_url("postgresql://u:p@h/db") == "postgresql+psycopg://u:p@h/db"
    assert normalize_database_url("sqlite:///x.db") == "sqlite:///x.db"
