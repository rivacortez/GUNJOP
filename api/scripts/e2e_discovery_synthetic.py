"""End-to-end check of the discoveries loop on SYNTHETIC data only.

Starts a throwaway embedded Postgres (pgserver) holding the synthetic dataset of the test suite,
the API in live mode with the agent enabled and NO OpenAI key (template path, nothing leaves the
machine) and, for the "Pregúntale al agente" Q&A only, a scripted fake model plugged in by
scripts/e2e_app.py (which refuses to start outside this script's own temp directory), the app
built against it, and drives the browser with Playwright. Then it inspects the
temporary SQLite agent memory and checks that the plain snapshot build still shows the one-line
empty state. It never touches the real database, an .env file or any OpenAI endpoint, and it
stops everything it started.

Run from api/:  .venv/Scripts/python scripts/e2e_discovery_synthetic.py [--shots DIR]
Needs the dev requirements (pgserver) and the app's dev dependencies (playwright, vite).
"""

import argparse
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

API_ROOT = Path(__file__).resolve().parent.parent
REPO = API_ROOT.parent
APP = REPO / "app"
sys.path.insert(0, str(API_ROOT))

NODE_FLAGS = ["--experimental-strip-types", "--no-warnings"]
DRIVER = "scripts/e2e_discovery.mts"
SECRET_ENV = ("OPENAI_API_KEY", "OPENAI_MODEL", "BRECHA_LOCAL_TOKEN", "SOURCE_DSN", "PGPASSWORD")


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def clean_env(**extra: str) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k not in SECRET_ENV and not k.startswith("VITE_")}
    env["PGPASSFILE"] = os.devnull  # never read the user's pgpass
    env.update(extra)
    return env


def wait_http(url: str, seconds: int = 90) -> None:
    end = time.time() + seconds
    while time.time() < end:
        try:
            with urllib.request.urlopen(url, timeout=3):  # noqa: S310 - loopback only
                return
        except (urllib.error.URLError, OSError):
            time.sleep(0.5)
    raise TimeoutError(url)


VITE = [shutil.which("node") or "node", str(APP / "node_modules" / "vite" / "bin" / "vite.js")]


def run(cmd: list[str], cwd: Path, env: dict[str, str]) -> int:
    return subprocess.call(cmd, cwd=cwd, env=env)  # noqa: S603


def stop(proc: subprocess.Popen[bytes] | None) -> None:
    if proc is None or proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(10)
    except subprocess.TimeoutExpired:
        proc.kill()


def sqlite_checks(db: Path) -> list[tuple[bool, str]]:
    out: list[tuple[bool, str]] = []
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    try:
        rows = con.execute(
            "select verdict, reason, role, edited_proposal from feedback order by rowid"
        ).fetchall()
        verdicts = [r[0] for r in rows]
        out.append((True, f"feedback rows: {verdicts}"))
        for v in ("approve", "modify", "dismiss"):
            out.append((v in verdicts, f"feedback row for '{v}' exists"))
        mod = [r for r in rows if r[0] == "modify"]
        out.append((bool(mod and mod[0][3]), "modify row carries edited_proposal"))
        states = dict(con.execute("select id, state from discoveries").fetchall())
        out.append(
            (
                {"approved", "dismissed"} <= set(states.values()),
                f"discovery states: {sorted(states.values())}",
            )
        )
        revs = con.execute(
            "select discovery_id, max(revision) from revisions group by discovery_id"
        ).fetchall()
        out.append((any(r[1] >= 2 for r in revs), f"a discovery reached revision 2: {revs}"))
        calls = con.execute("select count(*) from llm_calls").fetchone()[0]
        out.append((calls == 0, f"no model calls recorded (template path): {calls}"))
        asks = dict(
            con.execute("select status, count(*) from ask_messages group by status").fetchall()
        )
        out.append(
            (
                asks.get("answered", 0) >= 2 and asks.get("refused", 0) >= 1,
                f"questions stored (answered, refused): {asks}",
            )
        )
        sent = con.execute("select count(*) from ask_llm_calls").fetchone()[0]
        out.append((sent >= 2, f"what was sent to the model for answers is stored: {sent}"))
        leaked = con.execute(
            "select count(*) from ask_llm_calls where request like '%OPERADOR_SINTETICO%'"
        ).fetchone()[0]
        out.append((leaked == 0, "no synthetic operator name in any request sent to the model"))
        tools = {
            r[0] for r in con.execute("select distinct tool from results where run_id like 'ask:%'")
        }
        out.append(
            (
                tools <= {"get_discovery_dossier", "describe_source"} and bool(tools),
                f"read-only tools used by the Q&A: {sorted(tools)}",
            )
        )
    finally:
        con.close()
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default=str(Path(tempfile.gettempdir()) / "brecha-e2e-shots"))
    ap.add_argument("--keep", action="store_true", help="keep the temp dir (SQLite, build)")
    args = ap.parse_args()

    import pgserver
    import psycopg
    from psycopg.conninfo import conninfo_to_dict, make_conninfo

    from tests.conftest import SCHEMA_SQL
    from tests.synthetic import generate

    work = Path(tempfile.mkdtemp(prefix="brecha-e2e-"))
    procs: list[subprocess.Popen[bytes]] = []
    server = None
    ok = True
    try:
        print("• building the synthetic Postgres ...")
        server = pgserver.get_server(work / "pg", cleanup_mode="stop")  # type: ignore[attr-defined]
        uri = conninfo_to_dict(server.get_uri())
        dsn = make_conninfo(
            host=uri.get("host"), port=uri.get("port"), dbname=uri["dbname"], user=uri["user"]
        )
        syn = generate()
        with psycopg.connect(dsn, autocommit=True) as conn:
            conn.execute(SCHEMA_SQL)
            cols = (
                "ciclo_id, camion, operador, turno, pala, carguio, frente, descarga, toneladas, "
                "toneladas_reales, llega_carguio, sale_cargado, llega_descarga, sale_vacio, fin"
            )
            with conn.cursor() as cur, cur.copy(f"copy ciclos ({cols}) from stdin") as cp:
                for c in syn.cycles:
                    cp.write_row([c[k.strip()] for k in cols.split(",")])
            with conn.cursor() as cur, cur.copy("copy telemetria from stdin") as cp:
                for row in syn.telemetry:
                    cp.write_row(row)
            conn.execute("analyze")

        api_port, app_port, snap_port = free_port(), free_port(), free_port()
        api_url = f"http://127.0.0.1:{api_port}"
        var_dir = work / "var"
        origins = ",".join(f"http://127.0.0.1:{p}" for p in (app_port, snap_port))

        print(f"• API (live, agent on, no OpenAI key, fake Q&A model) on {api_url}")
        api = subprocess.Popen(  # noqa: S603
            [
                sys.executable,
                "-m",
                "uvicorn",
                "scripts.e2e_app:app_factory",
                "--factory",
                "--host",
                "127.0.0.1",
                "--port",
                str(api_port),
                "--log-level",
                "warning",
            ],
            cwd=API_ROOT,
            env=clean_env(
                SOURCE_MODE="live",
                SOURCE_DSN=dsn,
                DISCOVERY_AGENT_ENABLED="true",
                DISCOVERY_VAR_DIR=str(var_dir),
                CORS_ORIGINS=origins,
                BRECHA_E2E_SYNTHETIC=str(work),
            ),
        )
        procs.append(api)
        wait_http(f"{api_url}/api/v1/discoveries")

        print("• building the app against it, and the plain snapshot build")
        live_dist, snap_dist = work / "dist-live", work / "dist-snapshot"
        env_live = clean_env(VITE_API_URL=api_url)
        if run([*VITE, "build", "--outDir", str(live_dist), "--emptyOutDir"], APP, env_live):
            raise RuntimeError("live build failed")
        if run([*VITE, "build", "--outDir", str(snap_dist), "--emptyOutDir"], APP, clean_env()):
            raise RuntimeError("snapshot build failed")
        for dist, port in ((live_dist, app_port), (snap_dist, snap_port)):
            procs.append(
                subprocess.Popen(  # noqa: S603
                    [
                        *VITE,
                        "preview",
                        "--outDir",
                        str(dist),
                        "--host",
                        "127.0.0.1",
                        "--port",
                        str(port),
                        "--strictPort",
                        "--bypass-lock",
                    ],
                    cwd=APP,
                    env=clean_env(),
                )
            )
            wait_http(f"http://127.0.0.1:{port}/")

        shots = Path(args.shots)
        print(f"• browser run (screenshots in {shots})")
        node = shutil.which("node") or "node"
        rc_live = subprocess.call(  # noqa: S603
            [node, *NODE_FLAGS, DRIVER, f"http://127.0.0.1:{app_port}", str(shots)],
            cwd=APP,
            env=clean_env(),
        )
        rc_snap = subprocess.call(  # noqa: S603
            [node, *NODE_FLAGS, DRIVER, f"http://127.0.0.1:{snap_port}", str(shots), "snapshot"],
            cwd=APP,
            env=clean_env(),
        )
        ok = rc_live == 0 and rc_snap == 0

        print("• SQLite agent memory")
        for passed, msg in sqlite_checks(var_dir / "brecha-agent.db"):
            print(("PASS " if passed else "FAIL ") + msg)
            ok = ok and passed
    finally:
        for p in reversed(procs):
            stop(p)
        if server is not None:
            server.cleanup()
        if not args.keep:
            shutil.rmtree(work, ignore_errors=True)
    print("E2E", "PASSED" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
