import pytest
from fastapi.testclient import TestClient

from brecha.config import ConfigError, Settings
from brecha.main import create_app

from .conftest import P

PATHS = [
    "/health",
    "/data/app",
    "/data/kpis",
    "/data/demo-loop",
    "/verify",
    "/verify/range",
    "/datasets",
    "/datasets/app-data.json",
    "/cases",
    "/cases/registro",
    "/discoveries/runs",
    "/discoveries/ask",
    "/discoveries/disc-abc/feedback",
    "/decisions",  # removed routers must not answer anything but 405 either
    "/anything",
]


@pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
@pytest.mark.parametrize("path", PATHS)
def test_write_methods_answer_405(snapshot_client: TestClient, method: str, path: str) -> None:
    r = snapshot_client.request(method.upper(), P + path, content=b"{}")
    assert r.status_code == 405
    assert "GET" in r.headers["allow"]


def test_openapi_only_declares_get(snapshot_client: TestClient) -> None:
    spec = snapshot_client.get("/openapi.json").json()
    # The ONLY non-GET routes: the discovery agent's runs, feedback and questions (live mode only; the
    # method guard answers 405 for them in snapshot mode, see test_discovery.py).
    posts = {p for p, item in spec["paths"].items() if "post" in item}
    assert posts == {
        f"{P}/discoveries/runs",
        f"{P}/discoveries/ask",
        f"{P}/discoveries/{{discovery_id}}/feedback",
    }
    methods = {m for item in spec["paths"].values() for m in item}
    assert methods == {"get", "post"}
    assert not any(
        w in p for p in spec["paths"] for w in ("decision", "action", "intervention", "learning")
    )


def test_removed_write_routes_are_gone(snapshot_client: TestClient) -> None:
    for path in ("/decisions", "/actions", "/interventions", "/verifications", "/learning"):
        assert snapshot_client.get(P + path).status_code == 404
    assert snapshot_client.get(P + "/admin/reset-demo").status_code == 404


def test_options_preflight_is_allowed(snapshot_client: TestClient) -> None:
    r = snapshot_client.options(
        P + "/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "POST" not in r.headers["access-control-allow-methods"]


def test_cors_is_an_allow_list(snapshot_client: TestClient) -> None:
    ok = snapshot_client.get(P + "/health", headers={"Origin": "http://localhost:4173"})
    assert ok.headers["access-control-allow-origin"] == "http://localhost:4173"
    bad = snapshot_client.get(P + "/health", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in bad.headers
    assert bad.headers.get("access-control-allow-origin") != "*"


def test_wildcard_origin_is_rejected() -> None:
    with pytest.raises(ValueError, match="allow-list"):
        create_app(Settings(cors_origins="*"))


def test_defaults_are_local_and_snapshot() -> None:
    s = Settings()
    assert s.source_mode == "snapshot"
    assert all("localhost" in o or "127.0.0.1" in o for o in s.cors_origin_list)
    assert s.pool_max_size <= 2
    assert s.statement_timeout_s == 60
    assert s.cache_ttl_s == 900


def test_dsn_with_password_is_refused_without_echoing_it() -> None:
    secret = "do-not-leak-me"  # noqa: S105
    for dsn in (
        f"host=localhost port=5433 dbname=x user=u password={secret}",
        f"postgresql://u:{secret}@localhost:5433/x",
    ):
        with pytest.raises(ConfigError) as exc:
            create_app(Settings(source_mode="live", source_dsn=dsn))
        assert secret not in str(exc.value)
        assert "password" in str(exc.value)


def test_live_requires_a_dsn() -> None:
    with pytest.raises(ConfigError):
        create_app(Settings(source_mode="live", source_dsn=""))
