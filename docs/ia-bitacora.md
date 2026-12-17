# AI usage log

Running log of what the AI (Claude Code) did and what the human decided or corrected.
IA.md is written from this log.

## 2026-12-16

### Access and security

- AI: found that the database port is not exposed to the internet and SSH is; proposed an SSH tunnel.
- Human: opened the tunnel and typed the password in their own terminal. The password is stored in libpq's pgpass.conf; the AI never puts it in a command.
- Note: through the VPN, every TCP port looked "open" (false positives). Only a real protocol handshake proved what was listening.

### Phase 1: reconnaissance (read-only user confirmed: INSERT = false)

- 2 tables: `ciclos` (8,747 rows) and `telemetria` (~2.26 M rows). Postgres 15.20.
- Period: 2026-08-15 to 2026-09-14. 6 trucks, 159 distinct operators, 2 shifts (A/B), 9 loaders.

### Phase 2: data quality (first pass)

- Truck IDs differ between tables: `CA01` in `ciclos` vs `CA-01` in `telemetria`. They must be normalized before any join.
- Telemetry sampling rate varies by truck: 3.3 s (CA-13) up to 46.3 s (CA-03).
- `combustible` is not a tank level. Values reach the millions, which looks like a cumulative counter with glitches (the same max of 11,344,55x appears on two trucks).
- `cota` (elevation) is NULL for CA-13 and CA-23, and negative on other trucks.
- `caudal` (fuel flow) is negative on CA-13 and has an outlier of 523.5 on CA-23.
- `frente` has spelling variants (`MJ-764-C1` vs `MJ-764_C1`). 33 rows are empty, and 3 cycles have no operator.

### First signal (hypothesis, NOT a conclusion)

- `toneladas` is almost constant (P5 = 209.7, P95 = 214.7), so it looks like a nominal dispatch factor.
- `toneladas_reales` has a median of 236.4 and a P95 of 252.0.
- Gap: +22.2 t per cycle on average, about 195.8 kt over the month. The pattern is the same on all 6 trucks.
- If `toneladas` is the target payload: 63.4 % of loads are above 110 % (Cat's 10/10/20 policy allows 10 %) and 4.5 % are above 120 % (the policy allows 0 %).
- Competing explanations still to test: (a) production is under-reported, (b) trucks are systematically overloaded, (c) the payload sensor is biased.

### Local explorer (user request)
- Human asked for the raw data plus a web page to see it.
- AI exported `ciclos` (all 8,747 rows), the per-truck telemetry summary and the schema to `data/raw/*.csv`. The full telemetry table (281 MB) was NOT downloaded.
- AI built `tools/build_explorer.py` (stdlib only, no CDN, no network). It writes `data/explorer/index.html`, which is gitignored because it embeds the raw data. The page was NOT published online.
- AI self-correction: the first SQL average of `toneladas_reales` (234.0 t) included 45 rows where `toneladas` is NULL. On the 8,664 rows that have both values, the comparable average is 234.4 t. The total gap (195,804 t) and the >110 % share (63.4 %) do not change.
- New data-quality items: 50 cycles have no registered tonnage, 38 have no real tonnage, and 20 have real tonnage = 0.
- New lead from the chart: loader FR01 has ~10 % of loads above 110 %, while every other loader is at 50-70 %. This is a first argument against "uniform sensor bias", still to test.

### Hypothesis sweep 1 (local CSV only; the SSH tunnel was closed, so no server queries)
- Human asked for a list covering every angle. AI tested the hypotheses that need only `ciclos`, using the local `data/raw/ciclos.csv`.
- **Material test, which corrects the earlier FR01 lead:** FR01 loads ONLY at BOTADERO_RIPIOS (511 of 511 cycles). Its low overload is explained by material, not by better loading. On ripios the register OVERSTATES: 215.5 registered vs 198.9 real (-7.7 %).
- The register uses an almost fixed factor per material (about 211.5 t; 215.5 t on ripios). Real tonnage follows the material: Magnetita 239.3, Stock OXI 3 240.3, TAJO JUSTA 236.1, ripios 198.9. The scale responds to material in a physically plausible way, which argues AGAINST a broken scale (a uniform offset would not make ripios read below the register).
- At the same loading point (TAJO JUSTA), the 7 loaders differ by only 235.3–238.0 t. The loader effect is weak, so the overload is systemic, not one loader's behaviour.
- Shift A and shift B are equivalent (62.6 % vs 64.4 % above 110 %).
- Cycle timing: total median 20.2 min (P95 47.1). No out-of-order timestamps, no overlapping cycles, no cap at 120 min.
- Loading time: FR01 median 9.8 min vs about 5.5 for the rest. Dump time: CHANCADORA_SUL median 5.5 min (P90 15.8) vs about 1.2 at waste dumps, which suggests a queue at the crusher.
- Gaps between cycles longer than 10 min: about 885 truck-hours in the month (about 20 % of the 6 trucks' calendar time). About 307 h fall in shift-change windows (07–09, 19–21) and 121 h around midday.
- Operators: 160 names were counted at first for 6 trucks, vs 159 distinct operators in the recon step above. The log does not say why they differ (possibly an empty value counted as a name); 159 is the figure to use. 43 have fewer than 20 cycles in the month.
- Pending, needs the tunnel (telemetry): fuel vs payload (independent check on the scale), idling with the engine on, speed when loaded, clock sync between `ciclos` and `telemetria`.

### Hypothesis sweep 2 (telemetry, tunnel re-opened; ServerAliveInterval=30 added)
- **Superseded:** the first-pass numbers below (0.082 ±0.063, 0.0638, 5,369 usable cycles) were replaced by the cluster-robust estimates in `analysis/FINDINGS.md` (0.084 ±0.067, 5,352 usable cycles).
- `combustible` is a cumulative fuel counter, rising about 1.3 units/min while moving. Units (L or gal) are unknown. There is an index on telemetria(camion, fecha_hora).
- AI computed per-cycle features on the server with an index range join (6.6 s). It saved only derived per-cycle data to `data/raw/ciclos_telemetria.csv`: fuel on the loaded leg, the empty leg and at loading, climb, distance, max speed, and idle time.
- Usable cycles with enough telemetry: 5,352 of 8,747 (61 %), the figure in FINDINGS (the first pass of this sweep gave 5,369).
- **D2 scale validation:** within the same truck + origin + destination (fixed effects, controlling for distance), loaded-leg fuel rises 0.082 units per real tonne (95 % CI ±0.063). The empty-return placebo gives 0.008 ±0.069, not significant, as expected. On the same route, the heaviest payload quartile burns 8.5 % more fuel per km than the lightest.
  - Conclusion: the scale's readings track real weight. A "broken scale" is DISCARDED as the explanation for the variation.
  - Limitation: this cannot rule out a constant multiplicative calibration offset. Absolute calibration needs a weighbridge check by the mine; that becomes a recommendation.
- D1: about 588 truck-hours stationary with the engine on inside the loading window. This INCLUDES the actual loading time, and queue time cannot be separated without loader-side data. Not claimable as pure waste.


### Hypothesis sweep 3 (deep analysis; scripts in sql/ and analysis/, findings in analysis/FINDINGS.md)
- AI made every number reproducible: `sql/01-03` (server, through the tunnel) and `analysis/01-03` (local). Aggregates go to `data/derived/`.
- **New, and a correction to the earlier framing:** the register is NOT "a fixed factor that ignores material". It is ANTI-correlated with the real payload: register = 231.9 - 0.086 x real, Spearman -0.63 for real >= 150 t. Across real-payload deciles the register falls from 214.8 to 210.4 while real rises from 201 to 253. Rankings by register are inverted: loaders rho -0.58, origins -0.79.
- Crushers: OXI 232.4 kt real vs 204.8 kt registered (+13.5 %); SUL 91.4 vs 82.5 (+10.8 %). Ore total +57.0 kt (+12.4 %). The gap is stable every week (9.0-11.3 %).
- Fuel: the FE slope was re-estimated in a script, 0.0836 +/- 0.0638 units/t (n = 3,962); placebo 0.009 +/- 0.070. Extra loaded-leg fuel for the 22.6 t gap: +13.6 % (3.2-24.0 %).
- **Shift change:** `turno` flips at 07:00 and 19:00. Cycles starting at 06h/18h last ~40 min vs 20, and all the extra is in the empty return (median 23.7 vs 5.5 min). About 290 fewer cycles/month, about 68 kt real (3.3 %).
- Corrected earlier claim: the "885 truck-hours in gaps > 10 min" are 86 truck-down periods (median 5 h), not shift-change idling. Cycles are back-to-back (median gap 0).
- Crusher queues are small (OXI 60, SUL 42 truck-h/month above the waste-dump baseline).
- Speed and operators are inconclusive: no site limit in the data; operator spread is not controlled for traffic or hour.
- Telemetry QA: CA-03 has 452.6 h in gaps > 5 min and 174 counter jumps; CA-13 has 2,841 negative flow readings; cota is NULL on CA-13 and CA-23.
- Still open: why the register is anti-correlated (needs the dispatch system's rule); the absolute scale calibration (needs a weighbridge); the truck model and target payload.

## App build (2026-12-17)

AI-assisted build of `app/` ("brecha."), a static Vite + React + TypeScript app. The human set the scope and reviewed each change; the AI wrote code and ran the checks.

- **Product unit is the pending decision.** Each of the 5 cases has a question, a recommended decision and six plain answers. Each role gets its own home: title, headline numbers, why, what to do, how to check, what is still unknown, and the next action.
- **Closed loop per decision:** Descubrimiento → Demostración → Decisión (approve/defer/reject, justification, role, date) → Intervención (draft protocol with a target slider, copyable) → Medición → Aprendizaje. Plus a decision log, with JSON export/import.
- **Verifier, five verdicts, not predetermined.** Difference of medians/shares with a seeded cluster bootstrap: clusters are truck × crew × operational date, B = 2000, mulberry32 seed 20261217. Minimum n and minimum clusters per period. Comparability checks for hour mix, route mix (origin → destination class), active trucks per day and ore share, with per-metric tolerances of about 1.5 × the largest week-to-week change in W34–W37. Implemented twice, in `analysis/verify.py` and `app/src/verify/compare.ts`.
- **Parity:** `analysis/parity_test.py` runs both implementations on 7 shared fixtures; result ALL PASS. Gotcha: Python 3.12 `sum()` is compensated, so a sequential sum was needed to match JS to the last digit.
- **Retrospective demo (W33–35 vs W36–38),** with no intervention documented:
  - Relevo return: 21.34 → 26.32 min, CI [+2.35, +7.77], clusters 168/127, checks OK → *Empeoramiento significativo*.
  - The other metrics: no significant difference.
- **Fuel slope re-estimated with cluster-robust (CR1) SEs,** 242 clusters:
  - Slope CI half-width ±0.0638 → ±0.0665; CI [0.017, 0.150] still excludes 0.
  - Placebo ±0.0701 → ±0.0632.
  - The label stays "media" (indirect evidence).
  - FINDINGS.md and the app copy are updated.
- **Case 1 evidence tiers:**
  1. The discrepancy is observable.
  2. The scale tracks load variation (indirect evidence).
  3. Absolute calibration is pending.

  The recommendation is now: audit both measurements before choosing the reference.
- **Traceability:** every number has a "¿De dónde sale?" with its script and derived file.
- **Persistence behind one repository interface** (`app/src/repo/`):
  - localStorage by default.
  - A typed `ApiRepository` stub, selected when `VITE_API_URL` is set.
  - Raw CSV rows stay in the browser worker; only verdict summaries are storable.
- **Checks:** typecheck, lint (warnings as errors), build, CSV round trip (28/28, 174/174) and parity all pass. Headless Edge screenshots of 26 views at 1440/390 px in light and dark: 0 external requests, 0 page errors.
- **Not done:** no test with real professionals (`docs/usability-test.md` is a protocol plus a heuristic self-check). No deployment.

## Backend build (api/)

> Superseded by "Backend read-only" below: this first write API (decision log, admin reset, Alembic, SQLAlchemy, its own Postgres) was removed. Kept as history.

- Built `api/`: FastAPI + Pydantic v2 + SQLAlchemy 2 (psycopg 3) + Alembic, with `render.yaml` at the repo root. Docs for each library were checked with context7 first.
- Resources under `/api/v1`: cases (read-only, seeded from `api/data/cases.json`), decisions, decision-log, actions, interventions, verifications, learning, datasets, health, and an admin reset. 65 pytest tests pass; ruff and mypy (strict) are clean.
- Decisions:
  - The decision log is append-only at three levels: only GET/POST routes exist, an ORM guard raises on update/delete, and a Postgres trigger blocks row UPDATE/DELETE. The admin reset uses TRUNCATE, the only sanctioned way to clear it.
  - Verifications accept summaries only: `extra=forbid` everywhere, capped strings and lists, finite numbers, a 64 KiB body limit, and validation errors that do not echo the payload.
  - Render's free plan does not support `preDeployCommand` (checked in the docs), so migrations and seeding run in the app's startup. No Dockerfile is needed on Render (native Python runtime); the Dockerfile is only for local compose.
  - Render deploys only `rootDir`, so `../app/...` would not exist there. The three aggregate JSON files are copied into `api/data/datasets/` (`scripts/sync_datasets.py`).
  - Health always answers 200 and reports `db: ok|error`; `?strict=true` returns 503. A DB blip on the free tier should not make Render restart a healthy web service.
- Corrections along the way:
  - The task said the aggregates live in `app/public/data`; they are in `app/src/data`, so that became the default `DATA_DIR`.
  - The first body-limit version returned 400 instead of 413 on chunked uploads, because FastAPI wraps errors raised while reading the body. The middleware now replaces the response with a 413.
  - A traversal test case (`app-data.json/..`) was normalised by the HTTP client into a list request. It was replaced with the encoded form, which reaches the server.
  - Docker was not running, so the Postgres path was verified with an embedded Postgres (migration, trigger, TRUNCATE reset, reboot), not with compose.
- Enum values follow the task (`en curso`, `aprobada`, `diferida`), which differ from the frontend's current `en_curso` and `aprobar/postergar/rechazar`; the future `ApiRepository` must map them.

## Backend read-only

- Rebuilt `api/` as a read-only service. The frontend can only query; the API has no write route, no database of its own, no Alembic and no seed. Any method other than GET, HEAD or OPTIONS answers 405 in a middleware.
- Source modes (`SOURCE_MODE`):
  - `snapshot` (default) serves the stored JSON.
  - `live` computes the same payloads from the challenge's Postgres through an SSH tunnel the user opens by hand. The DSN has no password (libpq reads pgpass; a DSN that carries one is refused). Connections are read-only, with a statement timeout and `application_name=brecha-readonly`, in a pool of at most 2.
- One computation path: `analysis/01-03` + `build_app_data.py` and `verify.py` were ported to pure functions in `api/brecha/analytics/`. Live mode runs 4 aggregate queries (`sql/01..03` adapted) and never pulls raw telemetry. The operator column is reduced to a boolean in SQL.
- Verification of the port: a test runs the ORIGINAL `sql/` + `analysis/` pipeline on a synthetic Postgres and requires the API to produce identical app-data, KPIs and before/after verdicts. It passes. Not rewired: `analysis/*.py` still run on their own (stdlib scripts outside the deployed `api/` folder).
- `/verify` reuses the bootstrap method of `verify.py` (B=2000, seed 20261217). In snapshot mode it only answers the stored retrospective windows (the repo holds no row-level data); other periods need live mode. The retrospective result is reproduced: relevo 21.34 -> 26.32 min, "Empeoramiento significativo".
- Privacy guard: no response may contain operator names, x/y coordinates or per-cycle rows. A test seeds a synthetic Postgres with `OPERADOR_SINTETICO_n` names and checks every endpoint. The real source was not touched while building.
- `relevo_return_min` target is 18.48 min (22.8 - 0.25 x (22.8 - 5.5)), shared with the app, instead of 10.
- Gotchas:
  - FastAPI's `@router.get` does not answer HEAD (405 from routing).
  - Pydantic validation errors echo the input, so DSN checks live outside the settings validators to avoid printing a DSN.
  - The first version of the cleanup could not delete the retired write-API files; they are excluded from ruff/mypy until removed.
