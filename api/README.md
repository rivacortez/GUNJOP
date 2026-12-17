# Brecha API

FastAPI + SQLAlchemy 2 + Alembic. Stores decisions, actions, interventions, verification
summaries and learning per case. It never receives raw cycle rows: verifications accept
verdict summaries only (strict schema, `extra=forbid`, body size limit).

## Run locally without Docker

```bash
cd api
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt   # Linux/macOS: .venv/bin/python
.venv/Scripts/python -m uvicorn brecha.main:app_factory --factory --reload
```

Defaults use a local SQLite file (`brecha.db`, local/tests only). Migrations and demo
seeding run on startup. Docs: http://localhost:8000/docs

## Run with Docker (API + Postgres)

```bash
cd api
docker compose up --build        # API on :8000, Postgres on :5434
docker compose down -v           # stop and remove
```

## Environment variables

Config is env-only. A `.env.example` could not be written here (a permission rule
blocks `.env*` files), so this is the template. Placeholders only; never commit secrets.

| Variable                                          | Default                                           | Notes                                                                                            |
| ------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                    | `sqlite:///./brecha.db`                           | Postgres in production. `postgres://` and `postgresql://` are rewritten to the psycopg 3 driver. |
| `CORS_ORIGINS`                                    | empty                                             | Comma-separated allow-list, e.g. `https://your-app.vercel.app`. `*` is rejected.                 |
| `ADMIN_TOKEN`                                     | unset                                             | Unset disables `POST /api/v1/admin/reset-demo` (answers 404).                                    |
| `DATA_DIR`                                        | `../app/src/data`                                 | Folder with the aggregate JSON files. Relative paths resolve against `api/`.                     |
| `DATASET_ALLOWLIST`                               | `app-data.json,kpis_baseline.json,demo_loop.json` | Only these names are served.                                                                     |
| `MAX_BODY_BYTES`                                  | `65536`                                           | Larger bodies get 413.                                                                           |
| `RATE_LIMIT_WRITES` / `RATE_LIMIT_WINDOW_SECONDS` | `60` / `60`                                       | Per-IP, write methods only, in memory.                                                           |
| `TRUST_PROXY_HOPS`                                | `0`                                               | Number of reverse proxies in front (Render: `1`).                                                |
| `ENABLE_DOCS`                                     | `true`                                            | Serves `/docs` and `/openapi.json`.                                                              |
| `AUTO_MIGRATE`                                    | `true`                                            | Run `alembic upgrade head` at startup.                                                           |

```dotenv
DATABASE_URL=sqlite:///./brecha.db
CORS_ORIGINS=http://localhost:5173
ADMIN_TOKEN=
DATA_DIR=../app/src/data
```

## Tests and checks

```bash
.venv/Scripts/python -m pytest
.venv/Scripts/python -m ruff format . && .venv/Scripts/python -m ruff check .
.venv/Scripts/python -m mypy brecha tests scripts migrations
.venv/Scripts/python scripts/export_openapi.py     # regenerates openapi.json
.venv/Scripts/python scripts/sync_datasets.py      # copies frontend aggregates into data/datasets
```

## Deploy on Render

`render.yaml` (repo root) defines the free web service (`rootDir: api`) and free Postgres.
Render only deploys `api/`, so the aggregates are served from `api/data/datasets/`
(re-run `scripts/sync_datasets.py` when the frontend regenerates them).

Set in the dashboard: `CORS_ORIGINS` (your Vercel URL) and `ADMIN_TOKEN` (long random string,
or leave empty). `DATABASE_URL` is wired from the database.

Free plan caveats: the service sleeps after 15 min (first request is slow; the frontend
should retry), the disk is ephemeral (nothing is written to disk in production), the free
Postgres expires after 30 days (14-day grace, then deleted), and `preDeployCommand` is
paid-only, so migrations run at app startup.

## Contract

All routes are under `/api/v1`. See `openapi.json`. Enum values are the Spanish strings the
UI shows. Roles and case ids use the frontend slugs (`gerente`, `jefe_guardia`, ...;
`registro`, `relevo`, `carga`, `telemetria`, `higiene`). Action state `en curso` has a space.
