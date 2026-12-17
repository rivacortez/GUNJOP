# brecha. — app

Static Vite + React + TypeScript app. No server-side features of its own (an optional read-only API can supply the datasets); hash routing; relative
asset paths (`base: "./"`), so `dist/` can be served from GitHub Pages, Vercel or any
static host.

## Run

```bash
npm ci
npm run dev        # local dev server
npm run build      # typecheck + production build -> dist/
npm run preview    # serve dist/ locally
npm run lint       # oxlint, warnings are errors
npm run parity     # Python vs TypeScript verifier on 7 shared fixtures (needs data/raw/ciclos.csv)
npm run data       # rebuild src/data/*.json from data/derived (Python)
npm run roundtrip  # browser KPIs vs verify.py baseline (needs data/raw/ciclos.csv)
npm run demo       # rebuild src/data/demo_loop.json (retrospective W33–35 vs W36–38)
```

## Deploy as static (Vercel)

Framework preset "Vite", root directory `app`, build command `npm run build`, output
directory `dist`. No rewrites are needed (hash routes). Nothing is deployed from this repo.

## Data and persistence

The backend is **read-only** (GET under `/api/v1`, contract in `api/openapi.json`). The
app never writes to a server. Everything the user creates (actions, decisions, decision
log, interventions, saved verification summaries, learning) lives only in this browser's
`localStorage`, through `src/repo/repository.ts` (`LocalStorageRepository`).

Where the **numbers** come from is picked at build time by `VITE_API_URL`:

| Mode | When | Source of the datasets |
| --- | --- | --- |
| `bundled` | `VITE_API_URL` unset (default build) | JSON files in `src/data/`. No network request at all. |
| `snapshot` | `VITE_API_URL` set, API running in snapshot mode | `GET /data/app`, `/data/kpis`, `/data/demo-loop`: a stored copy of the aggregates. |
| `live` | `VITE_API_URL` set, API running in live mode (your machine only) | The same endpoints, computed from the challenge database. |

How it works:

- `src/main.tsx` calls `initData()` (`src/data/source.ts`) before importing the app. With
  `VITE_API_URL` set it fetches the three endpoints (timeout about 8 s, loading state
  meanwhile), strips `meta` and hands the same JSON shape to the existing code.
- If the fetch fails, the app uses the bundled JSON and `ConnectionBanner` says so.
- `src/data/index.ts` keeps exporting plain synchronous constants plus
  `DATA_SOURCE: {mode, generatedAt?, queryMs?, error?}`. `SourceBadge` shows the mode.
- With `snapshot` or `live`, the Verifier gets a section «Verificar contra la base»
  (`GET /verify`, `GET /verify/windows`). The server only sees the KPI id and four dates.
  The CSV upload flow is unchanged and never leaves the browser.

### Run against the live API locally

1. Start the API on loopback, as described in `api/README.md` (port 8000; CORS allows
   `http://localhost:5173` and `http://localhost:4173`, add other origins in `CORS_ORIGINS`).
2. In another terminal:

```bash
VITE_API_URL=http://127.0.0.1:8000 npm run dev        # PowerShell: $env:VITE_API_URL = "http://127.0.0.1:8000"
```

`VITE_API_URL` is read at build time. Accepted with or without a trailing `/` or `/api/v1`.
Open the page from `localhost` (not `127.0.0.1`) so it matches the default CORS allow-list.

### Static build

`npm run build` without `VITE_API_URL` produces a static `dist/` that needs **no backend**
and makes no network request (this is also what the screenshots use).

## Tests

`npm test` runs `tests/repo.test.ts` with `node --test` (no extra dependencies): the
localStorage repository and the read-only API client (GET only, `meta` stripping, timeout,
error messages).
