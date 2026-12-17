# brecha. — app

Static Vite + React + TypeScript app. No server-side features; hash routing; relative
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

## Persistence and the Brecha API

All user records (actions, decisions, decision log, interventions, saved verification
summaries, learning) go through one interface, `src/repo/repository.ts`. The backend is
picked at build time by `VITE_API_URL`:

| `VITE_API_URL` | Implementation | Where data lives |
| --- | --- | --- |
| unset (default) | `LocalStorageRepository` | this browser's localStorage only |
| set, e.g. `https://brecha-api.onrender.com` | `ResilientRepository` → `ApiRepository` | the Brecha API (`/api/v1/...`, contract in `api/openapi.json`), plus a local mirror |

API mode details:

- **Mapping at the boundary only** (`src/repo/mapping.ts`): action state `en_curso` ↔
  `"en curso"`; decision `aprobar`/`postergar`/`rechazar` ↔ `aprobada`/`diferida`/`rechazada`;
  verifier verdicts ↔ the API's Spanish labels. Domain types are unchanged.
- **Sleeping server** (Render free tier, ~60 s cold start): the first health check is
  retried with a timeout and exponential backoff while the app shows «Despertando
  servidor…». If it stays unreachable, the app falls back to the local mirror and shows
  «Sin conexión con el servidor: guardando en este equipo».
- **No lost writes:** every save goes to the local mirror first, then to a persisted queue
  (`brecha.pending.v1`, latest snapshot per collection), then to the server. The queue is
  flushed on reconnect, before reading the server back.
- **Privacy:** the verifier parses CSV files in a browser worker (`src/verify/worker.ts`).
  Raw rows never reach the repository; only a verification summary (periods, n, clusters,
  effect, CI, comparability checks, verdict) is sent to `POST /api/v1/verifications`.
- Known limits: the decision log is append-only on the server. «Borrar» in the Bitácora
  resets the decisions on the server, but the server's log entries come back on the next load. «Nueva vuelta» on a decision resets its decision to `pendiente` and
  deletes that round's intervention, verification and learning on the server (the log keeps
  the history).

### Deploy: Vercel (frontend) + Render (API)

1. Vercel project, root `app`, preset "Vite", build `npm run build`, output `dist`.
   Environment variable `VITE_API_URL` = the Render service URL (no trailing `/api/v1`
   needed). It is read at build time, so redeploy after changing it.
2. On Render, set `CORS_ORIGINS` to exactly the Vercel URL (e.g.
   `https://brecha.vercel.app`, no trailing slash; comma-separate preview URLs if needed).
   Without it the browser blocks every call and the app stays in local mode.

Static datasets are read only through `src/data/index.ts` (bundled today; the API also
serves them at `/api/v1/datasets/{name}`).

## Tests

`npm test` runs `tests/repo.test.ts` with `node --test` (no extra dependencies): enum
mapping, fallback to local, the persisted write queue and its flush on reconnect.
