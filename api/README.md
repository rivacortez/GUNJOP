# Brecha API (read-only)

FastAPI (Python 3.12, Pydantic v2) service that computes the app's aggregates **live** from the
challenge's Postgres source, or serves a **stored snapshot**. It can only read: there is no
write route, no database of its own and no migration.

## Snapshot run (default, no database)

```bash
cd api
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt   # Linux/macOS: .venv/bin/python
.venv/Scripts/python -m uvicorn brecha.main:app_factory --factory --reload
```

Serves `api/data/datasets/*.json`. Docs: http://localhost:8000/docs. Docker: `docker compose up --build`.

## Live run (your machine only)

1. **Open the SSH tunnel yourself**, in its own terminal and left open:
   `ssh -N -L 5433:localhost:5432 <ssh-user>@<server>`
2. **Set the mode and the DSN in the terminal that will run the API** (placeholders; no password):

   ```powershell
   $env:SOURCE_MODE = "live"
   $env:SOURCE_DSN  = "host=localhost port=5433 dbname=<db> user=<readonly-user>"
   ```

   Bash: `export SOURCE_MODE=live SOURCE_DSN="host=localhost port=5433 dbname=<db> user=<readonly-user>"`.
   libpq reads the password from your own `pgpass.conf` (Windows: `%APPDATA%\postgresql\pgpass.conf`,
   line `localhost:5433:<db>:<readonly-user>:<password>`). The API refuses a DSN that contains a password.

3. **Start uvicorn bound to loopback**:
   `.venv\Scripts\python -m uvicorn brecha.main:app_factory --factory --host 127.0.0.1 --port 8000`

Check: `curl http://127.0.0.1:8000/api/v1/health` → `"mode":"live"`, `"source":{"reachable":true}`.
The first data request runs 4 queries (~seconds); the result is cached.

## Endpoints (GET only, under `/api/v1`)

| Path                                                     | Returns                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/health`                                                | `{status, mode, source:{reachable}, version, time}`. `reachable` is `null` in snapshot mode. `?strict=true` answers 503 if the live source is down.                                                                                                                                            |
| `/data/app`                                              | Same shape as `app-data.json` (22 tables) plus `meta`.                                                                                                                                                                                                                                         |
| `/data/kpis`                                             | Same shape as `kpis_baseline.json` (`overall`, `weekly`, `catalogue`, ...) plus `meta`.                                                                                                                                                                                                        |
| `/data/demo-loop`                                        | Same shape as `demo_loop.json` plus `meta`. Live: computed from the cycles with `DEMO_CUTOFF`.                                                                                                                                                                                                 |
| `/verify?kpi=&base_start=&base_end=&new_start=&new_end=` | Before/after verdict: the `brecha.compare.v1` object plus `meta`. `kpi` is one of `register_gap_pct`, `relevo_return_min`, `pct_over_120`, `hygiene_share_pct`; dates are `YYYY-MM-DD`, inclusive. Live: any period. Snapshot: only the stored windows (see `/verify/windows`), otherwise 409. |
| `/verify/windows`                                        | Periods the snapshot can verify (empty in live mode).                                                                                                                                                                                                                                          |
| `/datasets`, `/datasets/{name}`                          | The stored JSON files (allow-list).                                                                                                                                                                                                                                                            |
| `/cases`, `/cases/{id}`                                  | Static case metadata.                                                                                                                                                                                                                                                                          |

`meta` = `{source: "live"|"snapshot", generated_at, query_ms, cache_ttl_s}` (+ `refresh_throttled`
when a refresh was refused, `compute_ms` on `/verify`). Header `X-Brecha-Source` repeats the source.
`?refresh=true` on `/data/*` recomputes, at most once per 60 s. Errors: 422 invalid input, 409
snapshot cannot answer that period, 503 source unreachable.

The verifier is the method of `analysis/verify.py`: seeded cluster bootstrap (B=2000, seed
20261217), five verdicts, comparability checks. Retrospective check: relevo 21.34 → 26.32 min,
"Empeoramiento significativo".

## Guarantees

- **Read-only.** Any method other than GET, HEAD or OPTIONS answers 405 before routing. Every source
  connection sets `default_transaction_read_only=on` and a read-only session, `statement_timeout`
  (`STATEMENT_TIMEOUT_S`, 60 s) and `application_name=brecha-readonly`; the pool has at most 2 connections.
- **Few, light queries.** 4 per load (cycles, per-cycle telemetry features, long gaps, per-truck
  telemetry quality), all aggregated server side from `sql/01..03`. Cached `CACHE_TTL_S` (900 s).
  Raw telemetry rows are never pulled.
- **Privacy.** Operator names stay in the database (only a has-operator flag is read). No response
  contains `operador`, `x`/`y`, `ciclo_id` or row-level records; the payload builder refuses those keys.
  A test seeds a synthetic Postgres with `OPERADOR_SINTETICO_n` names and checks every endpoint.
- **No secrets in files.** Config is env-only; the DSN carries no password.
- **Live is local.** Run it on `127.0.0.1`; the API also answers 403 to non-loopback clients in live
  mode. CORS is an allow-list (`CORS_ORIGINS`; default: localhost 5173/4173), never `*`.

## Environment

| Variable                                 | Default               | Notes                                                      |
| ---------------------------------------- | --------------------- | ---------------------------------------------------------- |
| `SOURCE_MODE`                            | `snapshot`            | `live` or `snapshot`.                                      |
| `SOURCE_DSN`                             | empty                 | libpq DSN without password. Required for `live`.           |
| `STATEMENT_TIMEOUT_S`                    | `60`                  | Per statement.                                             |
| `CACHE_TTL_S` / `REFRESH_MIN_INTERVAL_S` | `900` / `60`          | Cache lifetime / minimum gap between refreshes.            |
| `DEMO_CUTOFF`                            | `2026-08-31`          | First day of the "new" period of `/data/demo-loop` (live). |
| `CORS_ORIGINS`                           | localhost dev/preview | Comma-separated allow-list; `*` is rejected.               |
| `DATA_DIR`                               | `data/datasets`       | Snapshot folder.                                           |
| `ENABLE_DOCS`                            | `true`                | `/docs` and `/openapi.json`.                               |

## Tests and checks

```bash
.venv/Scripts/python -m pytest
.venv/Scripts/python -m ruff format . && .venv/Scripts/python -m ruff check .
.venv/Scripts/python -m mypy brecha tests scripts
.venv/Scripts/python scripts/export_openapi.py     # regenerates openapi.json
.venv/Scripts/python scripts/sync_datasets.py      # copies the frontend aggregates into data/datasets
```

Tests use an embedded Postgres (`pgserver`) with synthetic data only. `tests/test_reference_parity.py`
runs the original `sql/` + `analysis/` pipeline on it and requires identical output.

## Code map

`brecha/analytics/` pure functions (`appdata.py` ports analysis 01-03 + build_app_data; `verifier.py`
ports verify.py), `brecha/source.py` read-only pool and SQL, `brecha/service.py` cache and modes,
`brecha/routers/` endpoints. `analysis/*.py` still run the offline pipeline from CSVs; they were
not rewired to import this package (they are stdlib-only scripts outside the deployed `api/` folder).

## Deploy on Render

`render.yaml` defines one free web service in snapshot mode: no database, no credentials. Set
`CORS_ORIGINS` to your frontend URL. Free plan: the service sleeps after 15 min idle.
