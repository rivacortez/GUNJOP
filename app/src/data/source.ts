/* Data bootstrap. `initData()` runs once in main.tsx BEFORE the app modules are
   imported; data/index.ts then reads `payload` at module evaluation, so every
   page keeps importing plain synchronous constants.

   - VITE_API_URL unset: bundled JSON only, no network request at all.
   - VITE_API_URL set: GET /data/app, /data/kpis, /data/demo-loop (about 8 s timeout).
     On any failure the bundled JSON is used and the reason is recorded. */
import appDataJson from "./app-data.json";
import baselineJson from "./kpis_baseline.json";
import demoJson from "./demo_loop.json";
import { fetchData } from "./remote";

export interface DataSource {
  mode: "live" | "snapshot" | "bundled";
  /** ISO timestamp from the server (`meta.generated_at`). */
  generatedAt?: string;
  queryMs?: number;
  /** Why the server data was not used (only when VITE_API_URL is set). */
  error?: string;
}

/** Mutated once by initData(); read it after bootstrap. */
export const DATA_SOURCE: DataSource = { mode: "bundled" };

export const payload: { app: unknown; kpis: unknown; demo: unknown } = {
  app: appDataJson,
  kpis: baselineJson,
  demo: demoJson,
};

/** Base URL of the API, or "" when the build is bundled-only. */
export const API_URL: string = (import.meta.env.VITE_API_URL ?? "").trim();

/** A cold live load queries the source DB through the SSH tunnel (~9 s), so 8 s was too short. */
export const FETCH_TIMEOUT_MS = 30_000;

let started: Promise<DataSource> | null = null;
export function initData(): Promise<DataSource> {
  started ??= (async () => {
    if (!API_URL) return DATA_SOURCE;
    try {
      const r = await fetchData(API_URL, { timeoutMs: FETCH_TIMEOUT_MS });
      payload.app = r.app;
      payload.kpis = r.kpis;
      payload.demo = r.demo;
      Object.assign(DATA_SOURCE, {
        mode: r.meta.source,
        generatedAt: r.meta.generated_at,
        queryMs: r.queryMs,
      });
    } catch (e) {
      DATA_SOURCE.mode = "bundled";
      DATA_SOURCE.error =
        e instanceof DOMException && e.name === "AbortError"
          ? "tiempo de espera agotado"
          : e instanceof Error
            ? e.message
            : String(e);
    }
    return DATA_SOURCE;
  })();
  return started;
}
