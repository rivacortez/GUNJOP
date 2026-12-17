"""Discovery endpoints: contract shape, feedback rules, local-only writes, read-only source."""

import asyncio
import shutil
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from brecha.config import Settings
from brecha.discovery.runner import AgentRunner
from brecha.discovery.store import Store
from brecha.main import create_app

from .conftest import P
from .discovery_data import (
    happy_script,
    make_cycles,
    make_llm,
    make_quality,
    make_runner,
    make_settings,
    run_next,
    run_once,
)

ITEM_KEYS = {
    "id",
    "kind",
    "question",
    "hypothesis",
    "summary",
    "why_it_matters",
    "recommended_decision",
    "draft_justification",
    "alternatives",
    "limitations",
    "impact",
    "figures",
    "evidence",
    "certainty",
    "priority",
    "text_source",
    "verified_numbers",
    "known_case",
    "support_level",
    "owner_suggested",
    "verification_method",
    "novelty",
    "result_ids",
    "origin",
    "state",
    "revision",
    "feedback",
    "created_at",
}
STATUS_KEYS = {
    "state",
    "last_run",
    "next_run",
    "model",
    "llm",
    "candidates_scanned",
    "message",
    "run_id",
    "agent_enabled",
    "ask_enabled",
}
LOCAL = "http://localhost:5173"


@pytest.fixture(scope="session")
def seeded_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """An agent memory seeded by one deterministic run over planted synthetic data."""
    var = tmp_path_factory.mktemp("seed")
    runner, store = make_runner(
        make_settings(discovery_var_dir=var, discovery_max_insights=20),
        make_cycles(),
        make_quality(),
    )
    assert run_once(runner, store)["state"] == "completed"
    store.close()
    return var / "brecha-agent.db"


def build_app(pg_dsn: str, seeded: Path | None, **kw: Any) -> FastAPI:
    settings = Settings(source_mode="live", source_dsn=pg_dsn, discovery_agent_enabled=True, **kw)
    if seeded is not None:
        settings.db_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(seeded, settings.db_path)
    app = create_app(settings)
    app.state.runner.inputs = lambda: (make_cycles(), make_quality(), {})
    return app


@pytest.fixture
def app(pg_dsn: str, seeded_db: Path) -> Iterator[FastAPI]:
    a = build_app(pg_dsn, seeded_db)
    yield a
    a.state.agent_store.close()
    a.state.service.close()


@pytest.fixture
def client(app: FastAPI) -> TestClient:
    return TestClient(app)  # no lifespan: the scheduler stays off, the routes work


def first_id(client: TestClient) -> str:
    return str(client.get(P + "/discoveries").json()["items"][0]["id"])


def fb(verdict: str, **kw: Any) -> dict[str, Any]:
    return {"verdict": verdict, "reason": kw.pop("reason", "porque sí"), "role": "supervisor", **kw}


# ---- contract -------------------------------------------------------------------------------
def test_list_matches_the_contract(client: TestClient) -> None:
    body = client.get(P + "/discoveries").json()
    assert set(body) == {"status", "items"}
    assert set(body["status"]) == STATUS_KEYS
    assert (
        body["status"]["state"] in {"completed", "no_findings"} and body["status"]["llm"] == "off"
    )
    assert body["status"]["candidates_scanned"] > 0 and body["status"]["next_run"] is None
    assert body["items"]
    for it in body["items"]:
        assert set(it) == ITEM_KEYS
        assert it["id"].startswith("disc-") and it["state"] == "proposed" and it["revision"] == 1
        assert it["support_level"] in {"observable", "indirecta", "calibracion_pendiente"}
        assert it["novelty"] in {"nuevo", "actualizado", "repetido"}
        assert it["origin"] in {"agent", "historical"}
        assert it["certainty"] in {"alta", "media", "baja"}
        assert it["priority"] in {"critica", "alta", "media", "baja"}
        assert it["kind"] in {
            "segment_gap",
            "cycle_time",
            "telemetry_gap",
            "overload",
            "data_quality",
        }
        assert set(it["impact"]) == {"label", "value", "unit", "ci_low", "ci_high"}
        assert it["impact"]["unit"] in {"t/mes", "min", "h", "%", "viajes"}
        assert len(it["figures"]) <= 3 and all(
            set(f) == {"label", "value", "unit", "note"} for f in it["figures"]
        )
        ev = it["evidence"]
        assert set(ev) == {"method", "n", "clusters", "seed", "period", "table"}
        assert ev["seed"] == 20261217 and set(ev["period"]) == {"from", "to"}
        assert set(ev["table"]) == {"columns", "rows"} and len(ev["table"]["rows"]) <= 20
        assert it["feedback"] == {"verdict": None, "reason": None, "at": None}
        assert it["known_case"] in {"registro", "relevo", "telemetria", "carga", "higiene", None}


def test_dossier_has_revisions_gate_and_cited_results(client: TestClient) -> None:
    did = first_id(client)
    d = client.get(f"{P}/discoveries/{did}").json()
    assert d["supported"] and d["item"]["id"] == did and d["revisions"][0]["gate_passed"]
    assert {c["name"] for c in d["revisions"][0]["gate"]["checks"]} >= {
        "existence",
        "reproducibility",
    }
    assert set(d["item"]["result_ids"]) <= set(d["results"])
    assert client.get(f"{P}/discoveries/disc-nope").status_code == 404


def test_payload_is_404_when_the_text_came_from_the_template(client: TestClient) -> None:
    assert client.get(f"{P}/discoveries/{first_id(client)}/payload").status_code == 404


def test_payload_returns_the_exact_requests_sent_to_openai(pg_dsn: str) -> None:
    app = build_app(pg_dsn, None)
    llm, fake = make_llm(happy_script())
    runner = AgentRunner(app.state.settings, app.state.agent_store, app.state.runner.inputs, llm)
    app.state.runner = runner
    run_once(runner, app.state.agent_store)
    c = TestClient(app)
    items = c.get(P + "/discoveries").json()["items"]
    assert items[0]["origin"] == "agent" and items[0]["text_source"] == "llm"
    assert c.get(P + "/discoveries").json()["status"]["llm"] == "on"
    p = c.get(f"{P}/discoveries/{items[0]['id']}/payload")
    assert p.status_code == 200
    assert [x["request"] for x in p.json()["calls"]] == fake.requests
    assert p.json()["model"] == "test-model"
    app.state.agent_store.close()
    app.state.service.close()


# ---- who may write -------------------------------------------------------------------------------
def test_feedback_is_204_locally_and_changes_the_state(client: TestClient) -> None:
    did = first_id(client)
    r = client.post(f"{P}/discoveries/{did}/feedback", json=fb("approve"))
    assert r.status_code == 204 and r.content == b""
    it = client.get(P + "/discoveries").json()["items"][0]
    assert it["state"] == "approved" and it["feedback"]["verdict"] == "approve"
    assert it["feedback"]["reason"] == "porque sí" and it["feedback"]["at"]


def test_feedback_from_a_non_local_client_is_403(app: FastAPI) -> None:
    remote = TestClient(app, client=("203.0.113.9", 5000))
    r = remote.post(f"{P}/discoveries/disc-x/feedback", json=fb("approve"))
    assert r.status_code == 403


def test_feedback_origin_allowlist_and_local_token(pg_dsn: str, seeded_db: Path) -> None:
    app = build_app(pg_dsn, seeded_db, brecha_local_token="s3cret")
    c = TestClient(app)
    did = str(c.get(P + "/discoveries").json()["items"][0]["id"])
    url = f"{P}/discoveries/{did}/feedback"
    assert (
        c.post(url, json=fb("approve"), headers={"Origin": "https://evil.example"}).status_code
        == 403
    )
    assert c.post(url, json=fb("approve"), headers={"Origin": LOCAL}).status_code == 403  # no token
    bad = {"Origin": LOCAL, "X-Brecha-Token": "nope"}
    assert c.post(url, json=fb("approve"), headers=bad).status_code == 403
    good = {"Origin": LOCAL, "X-Brecha-Token": "s3cret"}
    assert c.post(url, json=fb("approve"), headers=good).status_code == 204
    # the GET routes stay open to the local app (no token needed to read)
    assert c.get(P + "/discoveries").status_code == 200
    app.state.agent_store.close()
    app.state.service.close()


def test_writes_are_405_in_snapshot_mode() -> None:
    with TestClient(create_app(Settings(source_mode="snapshot"))) as c:
        assert c.post(f"{P}/discoveries/disc-x/feedback", json=fb("approve")).status_code == 405
        assert c.post(f"{P}/discoveries/runs", json={}).status_code == 405
        body = c.get(P + "/discoveries").json()
        assert body["status"]["state"] == "disabled" and body["items"] == []
        assert "fuente en vivo" in body["status"]["message"]
        assert body["status"]["llm"] == "off" and body["status"]["next_run"] is None


def test_agent_disabled_in_live_mode_answers_409(pg_dsn: str) -> None:
    app = create_app(Settings(source_mode="live", source_dsn=pg_dsn))
    c = TestClient(app)
    assert c.get(P + "/discoveries").json()["status"]["state"] == "disabled"
    assert c.post(f"{P}/discoveries/runs", json={}).status_code == 409
    assert c.post(f"{P}/discoveries/disc-x/feedback", json=fb("approve")).status_code == 409
    app.state.service.close()


def test_the_method_guard_allows_exactly_the_two_agent_routes(client: TestClient) -> None:
    for method, path in (
        ("POST", "/data/app"),
        ("POST", "/discoveries"),
        ("POST", "/discoveries/disc-x"),
        ("PUT", "/discoveries/disc-x/feedback"),
        ("DELETE", "/discoveries/disc-x/feedback"),
        ("PATCH", "/discoveries/runs"),
        ("POST", "/discoveries/disc-x/payload"),
        ("POST", "/verify"),
    ):
        assert client.request(method, P + path, json={}).status_code == 405, (method, path)


# ---- human review ------------------------------------------------------------------------------------
def test_validation_of_feedback_bodies(client: TestClient) -> None:
    url = f"{P}/discoveries/{first_id(client)}/feedback"
    assert client.post(url, json={"verdict": "ship_it", "role": "x"}).status_code == 422
    assert client.post(url, json=fb("dismiss", reason="")).status_code == 422
    assert client.post(url, json=fb("modify")).status_code == 422  # needs edited_proposal
    assert client.post(url, json={**fb("approve"), "extra": 1}).status_code == 422
    assert client.post(f"{P}/discoveries/disc-nope/feedback", json=fb("approve")).status_code == 404


def test_dismissed_discoveries_stay_listed_with_their_feedback(client: TestClient) -> None:
    did = first_id(client)
    assert (
        client.post(
            f"{P}/discoveries/{did}/feedback", json=fb("dismiss", reason="ya se conoce")
        ).status_code
        == 204
    )
    it = next(i for i in client.get(P + "/discoveries").json()["items"] if i["id"] == did)
    assert it["state"] == "dismissed" and it["feedback"]["verdict"] == "dismiss"


def test_learned_needs_approval_and_a_verifier_outcome(client: TestClient, app: FastAPI) -> None:
    did = first_id(client)
    url = f"{P}/discoveries/{did}/feedback"
    outcome = {
        "kpi": "register_gap_pct",
        "base_start": "2026-08-15",
        "base_end": "2026-08-30",
        "new_start": "2026-08-31",
        "new_end": "2026-09-14",
    }
    # 1) never before a human approved the proposal
    assert client.post(url, json=fb("learned", outcome=outcome)).status_code == 409
    assert client.post(url, json=fb("approve")).status_code == 204
    # 2) never without verifier evidence
    assert client.post(url, json=fb("learned")).status_code == 422
    assert (
        client.post(url, json=fb("learned", outcome={**outcome, "kpi": "made_up"})).status_code
        == 422
    )
    assert client.get(P + "/discoveries").json()["items"][0]["state"] == "approved"
    # 3) with the outcome the server asks the verifier itself; the caller cannot claim success
    r = client.post(url, json=fb("learned", reason="se movió el relevo", outcome=outcome))
    assert r.status_code == 204
    store: Store = app.state.agent_store
    (iv,) = store.interventions(did)
    out = iv["outcome"]
    assert out["source"] == "verifier.compare" and out["success"] == (out["verdict"] == "mejora")
    assert iv["status"] == ("verified_success" if out["success"] else "verified_no_improvement")
    kinds = {m["type"] for m in store.memory(limit=100)}
    assert ("validated_knowledge" in kinds) == out["success"]
    assert client.get(P + "/discoveries").json()["items"][0]["state"] == "learned"


def test_lessons_are_persisted_and_retrieved_by_the_next_run(
    client: TestClient, app: FastAPI
) -> None:
    store: Store = app.state.agent_store
    did = first_id(client)
    kind = store.get_discovery(did)["kind"]  # type: ignore[index]
    store.add_memory("validated_knowledge", kind, "x", "El relevo mejoró tras mover el cambio")
    client.post(f"{P}/discoveries/{did}/feedback", json=fb("dismiss", reason="duplicado de otro"))
    from brecha.discovery.data import build_data
    from brecha.discovery.tools import ToolBox, Tools

    data = build_data(make_cycles(days=3), make_quality())
    box = ToolBox(Tools(data, store), "L")  # type: ignore[arg-type]
    lessons = box.call("retrieve_lessons", {"kind": kind})["output"]["lessons"]
    texts = " | ".join(x["text"] for x in lessons)
    assert "El relevo mejoró" in texts and "duplicado de otro" in texts
    prev = box.call("search_previous_findings", {"kind": kind, "segment": None})["output"][
        "matches"
    ]
    assert any(m["id"] == did and m["state"] == "dismissed" for m in prev)


@pytest.mark.parametrize("verdict", ["modify", "request_evidence"])
def test_modify_and_request_evidence_queue_a_followup_revision(
    client: TestClient, app: FastAPI, verdict: str
) -> None:
    did = first_id(client)
    extra = {"edited_proposal": "Mover el relevo 30 minutos"} if verdict == "modify" else {}
    r = client.post(
        f"{P}/discoveries/{did}/feedback", json=fb(verdict, reason="falta ver el turno B", **extra)
    )
    assert r.status_code == 204
    store: Store = app.state.agent_store
    runner: AgentRunner = app.state.runner
    st = client.get(P + "/discoveries").json()["items"][0]["state"]
    assert st == ("modification_requested" if verdict == "modify" else "evidence_requested")
    pending = store.active_run()
    assert pending and store.get_run(pending)["trigger"] == "followup"  # type: ignore[index]
    done = run_next(runner, store)
    assert done["state"] == "completed"
    d = client.get(f"{P}/discoveries/{did}").json()
    assert [r["revision"] for r in d["revisions"] if r["gate_passed"]] == [1, 2]
    item = client.get(P + "/discoveries").json()["items"][0]
    assert (
        item["revision"] == 2 and item["state"] == "proposed" and item["novelty"] == "actualizado"
    )
    if verdict == "modify":
        assert "Mover el relevo 30 minutos" in item["recommended_decision"]
    else:
        assert any("más evidencia" in x for x in item["limitations"])


# ---- manual runs -----------------------------------------------------------------------------------
def test_manual_run_is_accepted_idempotent_and_readable(client: TestClient, app: FastAPI) -> None:
    r = client.post(f"{P}/discoveries/runs", json={"force": True})
    assert r.status_code == 202 and set(r.json()) == {"run_id"}
    rid = r.json()["run_id"]
    assert client.get(f"{P}/discoveries/runs/{rid}").json()["state"] == "pending"
    run = run_next(app.state.runner, app.state.agent_store)
    got = client.get(f"{P}/discoveries/runs/{rid}").json()
    assert got["state"] == run["state"] == "no_findings" and got["period"]["from"]
    assert got["message"].startswith("No se encontraron nuevos descubrimientos")
    again = client.post(f"{P}/discoveries/runs", json={}).json()
    assert again["skipped"] is True and again["run_id"].startswith("run-")
    assert client.get(f"{P}/discoveries/runs/run-nope").status_code == 404
    assert client.post(f"{P}/discoveries/runs", json={"from": "2026-08-15"}).status_code == 422
    assert client.post(f"{P}/discoveries/runs", json={"from": "nope", "to": "x"}).status_code == 422


# ---- the source database stays read-only --------------------------------------------------------------
def test_no_write_sql_is_ever_issued_against_the_source(
    pg_dsn: str, seeded_db: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    statements: list[str] = []
    original = psycopg.Connection.execute

    def spy(self: Any, query: Any, *a: Any, **k: Any) -> Any:
        statements.append(
            str(
                getattr(query, "as_string", lambda _c: query)(self)
                if hasattr(query, "as_string")
                else query
            )
        )
        return original(self, query, *a, **k)

    monkeypatch.setattr(psycopg.Connection, "execute", spy)
    settings = Settings(source_mode="live", source_dsn=pg_dsn, discovery_agent_enabled=True)
    settings.db_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(seeded_db, settings.db_path)
    app = create_app(settings)  # real inputs from the synthetic Postgres
    c = TestClient(app)
    did = str(c.get(P + "/discoveries").json()["items"][0]["id"])
    assert c.post(f"{P}/discoveries/{did}/feedback", json=fb("approve")).status_code == 204
    rid = c.post(f"{P}/discoveries/runs", json={"force": True}).json()["run_id"]
    run = run_next(app.state.runner, app.state.agent_store)
    assert run["id"] == rid and run["state"] in {"completed", "no_findings"}
    assert statements, "the live run must have read from the source"
    assert all(s.lstrip().lower().startswith(("select", "with")) for s in statements), statements
    writes = ("insert", "update ", "delete", "drop ", "create ", "alter ", "truncate", "copy ")
    assert not any(w in s.lower() for s in statements for w in writes)
    app.state.agent_store.close()
    app.state.service.close()


# ---- config -------------------------------------------------------------------------------------------
def test_defaults_and_env_names(monkeypatch: pytest.MonkeyPatch) -> None:
    s = Settings()
    assert s.discovery_agent_enabled is False and s.discovery_interval_minutes == 60
    assert (s.discovery_max_tool_calls, s.discovery_max_insights) == (20, 5)
    assert s.discovery_max_concurrent_runs == 1 and s.discovery_auto_publish is False
    assert s.human_approval_required is True and s.effective_model == "gpt-6.2-sol"
    assert not s.agent_active
    monkeypatch.setenv("DISCOVERY_AGENT_ENABLED", "true")
    monkeypatch.setenv("OPENAI_MODEL", "my-model")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-placeholder")
    monkeypatch.setenv("DISCOVERY_MAX_TOOL_CALLS", "7")
    s2 = Settings(source_mode="live", source_dsn="host=x dbname=y user=z")
    assert s2.agent_active and s2.effective_model == "my-model" and s2.discovery_max_tool_calls == 7
    assert "sk-test-placeholder" not in repr(s2) and "sk-test-placeholder" not in str(
        s2.model_dump()
    )


def test_the_agent_never_starts_in_snapshot_mode_or_when_disabled() -> None:
    for s in (
        Settings(source_mode="snapshot", discovery_agent_enabled=True),
        Settings(source_mode="live", source_dsn="host=x dbname=y user=z"),
    ):
        runner = AgentRunner(s, Store(s.db_path, create=False), lambda: ([], [], {}), None)
        assert not runner.active

        async def go(r: AgentRunner = runner) -> int:
            await r.start()
            n = len(r._tasks)
            await r.stop()
            return n

        assert asyncio.run(go()) == 0


def test_existing_endpoints_are_unchanged_with_the_agent_on(client: TestClient) -> None:
    assert client.get(P + "/health").json()["mode"] == "live"
    assert client.get(P + "/cases").status_code == 200
    assert client.get(P + "/data/kpis").status_code == 200
