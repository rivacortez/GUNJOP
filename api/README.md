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

## Endpoints (GET, plus the discovery agent's three POST routes; all under `/api/v1`)

| Path                                                     | Returns                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/health`                                                | `{status, mode, source:{reachable}, version, time}`. `reachable` is `null` in snapshot mode. `?strict=true` answers 503 if the live source is down.                                                                                                                                            |
| `/data/app`                                              | Same shape as `app-data.json` (22 tables) plus `meta`.                                                                                                                                                                                                                                         |
| `/data/kpis`                                             | Same shape as `kpis_baseline.json` (`overall`, `weekly`, `catalogue`, ...) plus `meta`.                                                                                                                                                                                                        |
| `/data/demo-loop`                                        | Same shape as `demo_loop.json` plus `meta`. Live: computed from the cycles with `DEMO_CUTOFF`.                                                                                                                                                                                                 |
| `/verify?kpi=&base_start=&base_end=&new_start=&new_end=` | Before/after verdict: the `brecha.compare.v1` object plus `meta`. `kpi` is one of `register_gap_pct`, `relevo_return_min`, `pct_over_120`, `hygiene_share_pct`; dates are `YYYY-MM-DD`, inclusive. Live: any period. Snapshot: only the stored windows (see `/verify/windows`), otherwise 409. |
| `/verify/range`                                          | First and last day with cycles, cycle count and source. The app uses it to propose the default before/after periods and to say when the after data does not exist yet.                                                                                                                         |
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

- **Read-only.** Any method other than GET, HEAD or OPTIONS answers 405 before routing. The only
  exceptions are `POST /discoveries/runs`, `POST /discoveries/{id}/feedback` and `POST /discoveries/ask` (live mode only, see
  "Discovery agent"); they write the agent's own local SQLite file, never the source database. Every source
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

## Discovery agent (live mode only, off by default)

A background analyst that investigates the operational data and proposes decisions for a human.
It is a real tool-calling agent: an OpenAI model (Responses API, function calling, strict structured
outputs, through the official `openai` SDK) chooses hypotheses and calls 12 allowlisted, parameterised
tools that wrap the Python analytics (`brecha/discovery/tools.py`): `inspect_data_profile`,
`analyze_cycles`, `analyze_payload`, `analyze_fuel` (skipped, and says so, when the per-cycle fuel data
is not loaded), `detect_anomalies`, `compare_segments`, `test_hypothesis` (seeded cluster bootstrap,
B=2000, seed 20261217, clusters = truck x crew x shift-date), `search_previous_findings`,
`estimate_impact`, `propose_intervention`, `verify_intervention` (calls `analytics/verifier.py`) and
`retrieve_lessons`. The model never writes SQL and never executes anything on the operation: it only
proposes. Every tool result has a `result_id`; the model's text must cite them and every number in it
must appear in a cited result, otherwise the text is replaced by a deterministic template
(`verified_numbers=false`, `text_source="template"`). Text that claims which measurement is correct is
rejected the same way.

**Evidence gate** (deterministic, after the model): a finding is listed as supported only if
existence (95 % CI excludes the null), magnitude (business threshold), consistency (same sign and

> = 25 % of the effect in both halves of the period), contradiction (>= 1 alternative explanation tested
> by stratification and none explains the effect away), reproducibility (recomputing from the stored
> params gives identical numbers), actionability (a mapped owner), novelty (checked against memory:
> `nuevo`, `actualizado` when the impact moved >= 30 %, `repetido`) and multiple comparisons
> (Benjamini-Hochberg q <= 0.05 across every hypothesis screened in the run) all hold. Failing findings are
> stored with the reason (see `GET /discoveries/{id}` and the run) and never listed. A run with nothing new
> ends in `no_findings`. Without `OPENAI_API_KEY` the same pipeline runs with a deterministic scan as
> planner and template text (`origin: "historical"`, `llm: "off"`).

**Persistence:** `api/var/brecha-agent.db` (SQLite, gitignored): runs, hypotheses, tool results,
discoveries and revisions, human feedback, interventions, outcomes, and memory with explicit types
(`observation`, `hypothesis`, `recommendation`, `validated_knowledge`). The source database is never used
for this. Runs are persistent (`pending`, `running`, `completed`, `no_findings`, `failed`), idempotent per
data version (hash of period and row counts; skipped unless `force`), and run in the API process, so
closing the browser does not stop them. A run left `running` by a crash becomes `failed` on startup; the
scheduler queues a new one at the next tick.

**Human in the loop:** a new discovery is `proposed`. Feedback: `approve`, `modify` (needs
`edited_proposal`), `request_evidence`, `dismiss`, `learned`. `modify` and `request_evidence` queue a
follow-up run that reformulates that discovery as a new revision. `learned` is accepted only after
`approve` and only with `outcome: {kpi, base_start, base_end, new_start, new_end}`: the server asks the
verifier itself and records success only if its verdict is `mejora`.

**Privacy:** only aggregated tool results reach OpenAI (no rows, operator names, GPS coordinates or
credentials; table columns pass an allowlist). Data values and human notes are sent inside
`<untrusted_data>` blocks with angle brackets neutralised and are never instructions. The exact requests
sent are stored; `GET /discoveries/{id}/payload` returns them (404 when no request was sent). OpenAI
retains API requests per its own policy.

**Who may write:** `POST /discoveries/runs` and `POST /discoveries/{id}/feedback` only in live mode,
only from a loopback client, only with an `Origin` in `CORS_ORIGINS` (or no `Origin`), and with the
header `X-Brecha-Token` equal to `BRECHA_LOCAL_TOKEN` when that variable is set. Otherwise 403
(405 in snapshot mode, 409 if the agent is disabled).

| Route                             | Notes                                                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `GET /discoveries`                | `{status, items}`; `status.state` is `idle`, `disabled`, `pending`, `running`, `completed`, `no_findings` or `failed`. |
| `GET /discoveries/{id}`           | Dossier: item, revisions with their gate checks, feedback, interventions, cited results, memory.                       |
| `GET /discoveries/{id}/payload`   | Exact requests sent to OpenAI for that revision.                                                                       |
| `POST /discoveries/runs`          | Optional `{from, to, force}`; 202 `{run_id}` (`skipped: true` if that data version was analyzed).                      |
| `GET /discoveries/runs/{run_id}`  | Run state, message, stats, hypotheses with p and q values.                                                             |
| `POST /discoveries/{id}/feedback` | `{verdict, reason, role, edited_proposal?, outcome?}` -> 204.                                                          |

One-off run from the shell (same live environment as above): `.venv\Scripts\python -m brecha.discovery run`
(`--from`, `--to`, `--force`).

A snapshot deployment (for example on Render) cannot run the agent: the source database is only
reachable through your own local SSH tunnel, so the agent exists only on your machine.

Set the key in your own shell, never in a file:

```powershell
$env:OPENAI_API_KEY = "<your-openai-api-key>"
$env:OPENAI_MODEL = "<model-id>"            # optional
$env:DISCOVERY_AGENT_ENABLED = "true"
```

| Variable                        | Default       | Notes                                                                                                                                           |
| ------------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`                | empty         | Absent: deterministic planner and template text, `llm: "off"`.                                                                                  |
| `OPENAI_MODEL`                  | `gpt-6.2-sol` | Verified in the OpenAI docs as the current price-performance model; any Responses-API model with function calling and structured outputs works. |
| `DISCOVERY_AGENT_ENABLED`       | `false`       | Needs `SOURCE_MODE=live`. Manual runs and the scheduler both need it.                                                                           |
| `DISCOVERY_INTERVAL_MINUTES`    | `60`          | Scheduler period (runs on startup, then every interval; live + enabled only).                                                                   |
| `DISCOVERY_MAX_TOOL_CALLS`      | `20`          | Tool-call budget per run; after it the model must answer.                                                                                       |
| `DISCOVERY_MAX_INSIGHTS`        | `5`           | Findings per run.                                                                                                                               |
| `DISCOVERY_MAX_CONCURRENT_RUNS` | `1`           | Worker tasks.                                                                                                                                   |
| `DISCOVERY_AUTO_PUBLISH`        | `false`       | Only has effect when `HUMAN_APPROVAL_REQUIRED=false`.                                                                                           |
| `HUMAN_APPROVAL_REQUIRED`       | `true`        | New discoveries stay `proposed` until a human approves.                                                                                         |
| `BRECHA_LOCAL_TOKEN`            | empty         | When set, POST routes require header `X-Brecha-Token`.                                                                                          |
| `DISCOVERY_VAR_DIR`             | `api/var`     | Folder of `brecha-agent.db`.                                                                                                                    |
| `ASK_ENABLED`                   | `true`        | "Pregúntale al agente" Q&A; only active while the agent is. Needs `OPENAI_API_KEY`.                                                             |
| `ASK_MAX_TOOL_CALLS`            | `6`           | Read-only tool calls per question.                                                                                                              |
| `ASK_MAX_OUTPUT_TOKENS`         | `1500`        | Output tokens per model call of a question.                                                                                                     |
| `ASK_TIMEOUT_S`                 | `60`          | Overall time limit per question.                                                                                                                |
| `ASK_RATE_PER_MIN`              | `6`           | Questions per client per minute (429 + `Retry-After`).                                                                                          |
| `ASK_RATE_PER_DAY`              | `60`          | Questions per client per 24 h.                                                                                                                  |
| `ASK_MAX_TURNS`                 | `10`          | Questions per conversation thread.                                                                                                              |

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

## Deploy on Render (optional, not active)

Nothing is deployed today. `render.yaml` defines one free web service in snapshot mode: no database, no credentials. Set
`CORS_ORIGINS` to your frontend URL. Free plan: the service sleeps after 15 min idle.
