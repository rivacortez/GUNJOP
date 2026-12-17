/* Client for the Brecha API (under /api/v1). Pure: no bundled JSON and no DOM, so it
   runs under node --test with an injected fetch.
   Every request is a GET, with three exceptions at the bottom: postDiscoveryFeedback(),
   postDiscoveryRun() and postAsk(), the only functions that send a body (local API only). */

export type FetchFn = typeof fetch;

export interface Meta {
  source: "live" | "snapshot";
  generated_at: string;
  query_ms: number;
  cache_ttl_s?: number;
}

export interface RemoteData {
  app: unknown;
  kpis: unknown;
  demo: unknown;
  meta: Meta;
  /** Sum of the three query times, in ms. */
  queryMs: number;
}

/** Accepts "http://host:8000", "http://host:8000/" or ".../api/v1" and returns ".../api/v1". */
export function apiBase(url: string): string {
  const root = url
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api\/v1$/, "");
  return `${root}/api/v1`;
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  constructor(status: number, detail: string) {
    super(`HTTP ${status}${detail ? `: ${detail}` : ""}`);
    this.status = status;
    this.detail = detail;
  }
}

/** FastAPI errors: {detail: string} or {detail: [{msg, loc}]}. */
function detailOf(body: unknown): string {
  const d = (body as { detail?: unknown } | null)?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d))
    return d
      .map((e) => (e as { msg?: unknown }).msg)
      .filter((m): m is string => typeof m === "string")
      .join("; ");
  return "";
}

export async function getJson<T = unknown>(
  base: string,
  path: string,
  opts: { fetchFn?: FetchFn; timeoutMs?: number } = {},
): Promise<T> {
  const f = opts.fetchFn ?? fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 8000);
  try {
    const res = await f(`${base}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: ctl.signal,
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* non-JSON error page */
    }
    if (!res.ok) throw new ApiError(res.status, detailOf(body));
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Removes the top-level `meta`; the rest is the exact shape of the bundled JSON. */
export function stripMeta(payload: unknown): {
  rest: unknown;
  meta: Meta | null;
} {
  if (!isObj(payload)) return { rest: payload, meta: null };
  const { meta, ...rest } = payload;
  const m = isObj(meta) ? meta : null;
  return {
    rest,
    meta:
      m && (m.source === "live" || m.source === "snapshot")
        ? {
            source: m.source,
            generated_at: String(m.generated_at ?? ""),
            query_ms: Number(m.query_ms ?? 0),
            cache_ttl_s:
              typeof m.cache_ttl_s === "number" ? m.cache_ttl_s : undefined,
          }
        : null,
  };
}

/** Cheap structural check: enough to refuse a payload the pages would crash on. */
export function validate(
  app: unknown,
  kpis: unknown,
  demo: unknown,
): string | null {
  if (
    !isObj(app) ||
    !Array.isArray(app.impact_total) ||
    app.impact_total.length === 0
  )
    return "respuesta /data/app inválida";
  if (
    !isObj(kpis) ||
    !isObj(kpis.overall) ||
    !isObj(kpis.catalogue) ||
    !Array.isArray(kpis.weekly)
  )
    return "respuesta /data/kpis inválida";
  if (!isObj(demo)) return "respuesta /data/demo-loop inválida";
  return null;
}

/** Fetches the three datasets in parallel. Throws on any failure (caller falls back). */
export async function fetchData(
  url: string,
  opts: { fetchFn?: FetchFn; timeoutMs?: number } = {},
): Promise<RemoteData> {
  const base = apiBase(url);
  const [a, k, d] = await Promise.all([
    getJson(base, "/data/app", opts),
    getJson(base, "/data/kpis", opts),
    getJson(base, "/data/demo-loop", opts),
  ]);
  const app = stripMeta(a);
  const kpis = stripMeta(k);
  const demo = stripMeta(d);
  const bad = validate(app.rest, kpis.rest, demo.rest);
  if (bad) throw new Error(bad);
  if (!app.meta) throw new Error("respuesta sin meta");
  return {
    app: app.rest,
    kpis: kpis.rest,
    demo: demo.rest,
    meta: app.meta,
    queryMs:
      app.meta.query_ms +
      (kpis.meta?.query_ms ?? 0) +
      (demo.meta?.query_ms ?? 0),
  };
}

/* ---------- server-side verification ---------- */

export interface VerifyWindow {
  kpi: string;
  base_start: string;
  base_end: string;
  new_start: string;
  new_end: string;
}
export interface VerifyQuery {
  kpi: string;
  base_start: string;
  base_end: string;
  new_start: string;
  new_end: string;
}

export const fetchWindows = (url: string, opts: { fetchFn?: FetchFn } = {}) =>
  getJson<VerifyWindow[]>(apiBase(url), "/verify/windows", opts);

export interface VerifyRangeInfo {
  first: string;
  last: string;
  n_cycles: number;
  source: "live" | "snapshot";
}

/** GET /verify/range: first and last day with cycles. Throws if the answer is malformed. */
export async function fetchVerifyRange(
  url: string,
  opts: { fetchFn?: FetchFn; timeoutMs?: number } = {},
): Promise<VerifyRangeInfo> {
  const r = await getJson<Partial<VerifyRangeInfo>>(
    apiBase(url),
    "/verify/range",
    opts,
  );
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (
    !r ||
    !day.test(String(r.first)) ||
    !day.test(String(r.last)) ||
    String(r.first) > String(r.last)
  )
    throw new Error("respuesta /verify/range inválida");
  return {
    first: String(r.first),
    last: String(r.last),
    n_cycles: Number(r.n_cycles ?? 0),
    source: r.source === "snapshot" ? "snapshot" : "live",
  };
}

/** Returns the brecha.compare.v1 object without `meta`, plus the meta. */
export async function fetchVerify(
  url: string,
  q: VerifyQuery,
  opts: { fetchFn?: FetchFn; timeoutMs?: number } = {},
): Promise<{ comparison: unknown; meta: Meta | null }> {
  const qs = new URLSearchParams({ ...q });
  const r = await getJson(apiBase(url), `/verify?${qs.toString()}`, {
    timeoutMs: 90_000,
    ...opts,
  });
  const { rest, meta } = stripMeta(r);
  return { comparison: rest, meta };
}

/** Spanish message for a failed /verify call. */
export function verifyErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 409)
      return "La foto fija del servidor no puede calcular ese periodo. Elige uno de los periodos guardados.";
    if (e.status === 422)
      return `Los datos de la consulta no son válidos${e.detail ? ` (${e.detail})` : ""}. Revisa el indicador y las fechas.`;
    if (e.status === 503)
      return "El servidor no puede leer la base ahora mismo. Inténtalo de nuevo en unos minutos.";
    return `El servidor respondió con un error (${e.status}).`;
  }
  if (e instanceof DOMException && e.name === "AbortError")
    return "El servidor tardó demasiado en responder. Inténtalo de nuevo.";
  return "No se pudo conectar con el servidor.";
}

/* ---------- discoveries (live mode only) ---------- */

type Opts = { fetchFn?: FetchFn; timeoutMs?: number };

/** GET /discoveries: the agent status and its findings, as the server sent them. */
export const fetchDiscoveries = (url: string, opts: Opts = {}) =>
  getJson(apiBase(url), "/discoveries", opts);

/** GET /discoveries/{id}: the full dossier, including revisions[]. */
export const fetchDiscoveryDossier = (
  url: string,
  id: string,
  opts: Opts = {},
) => getJson(apiBase(url), `/discoveries/${encodeURIComponent(id)}`, opts);

/** GET /discoveries/{id}/payload: exactly what was sent to the model. Rejects with ApiError(404) if none. */
export const fetchDiscoveryPayload = (
  url: string,
  id: string,
  opts: Opts = {},
) =>
  getJson(apiBase(url), `/discoveries/${encodeURIComponent(id)}/payload`, opts);

/** GET /discoveries/runs/{run_id}. */
export const fetchDiscoveryRun = (
  url: string,
  runId: string,
  opts: Opts = {},
) =>
  getJson(apiBase(url), `/discoveries/runs/${encodeURIComponent(runId)}`, opts);

/** GET /discoveries/ask/{thread}/{seq}/payload: what was sent to the model for one answer. */
export const fetchAskPayload = (
  url: string,
  threadId: string,
  seq: number,
  opts: Opts = {},
) =>
  getJson(
    apiBase(url),
    `/discoveries/ask/${encodeURIComponent(threadId)}/${seq}/payload`,
    opts,
  );

/** GET /discoveries/lineage/{topic}: static data lineage (logical names only). */
export const fetchLineage = (url: string, topic: string, opts: Opts = {}) =>
  getJson(
    apiBase(url),
    `/discoveries/lineage/${encodeURIComponent(topic)}`,
    opts,
  );

/* ---- The ONLY non-GET calls of the app: three explicit functions below. ----
   Rules: only against a local API (localhost / 127.0.0.1 / ::1), and the optional
   X-Brecha-Token header is sent when a token is configured. Nothing else ever posts. */

/** True when the API base URL points at this machine. */
export function isLocalApi(url: string): boolean {
  try {
    const h = new URL(apiBase(url)).hostname;
    return (
      h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1"
    );
  } catch {
    return false;
  }
}

async function postLocal(
  url: string,
  path: string,
  body: unknown,
  opts: Opts & { token?: string },
): Promise<Response | null> {
  if (!isLocalApi(url)) return null;
  const f = opts.fetchFn ?? fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 8000);
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (opts.token) headers["X-Brecha-Token"] = opts.token;
    return await f(`${apiBase(url)}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface WriteResult {
  ok: boolean;
  /** HTTP status; null when nothing reached the server (not local, offline). */
  status: number | null;
  detail: string;
}

/** POST /discoveries/{id}/feedback. localStorage is the source of truth for the UI, so this
    never throws: the caller gets the outcome (204 = ok) and shows a refusal in one line. */
export async function postDiscoveryFeedback(
  url: string,
  id: string,
  body: {
    verdict: string;
    reason: string;
    role: string;
    edited_proposal?: string;
    outcome?: {
      kpi: string;
      base_start: string;
      base_end: string;
      new_start: string;
      new_end: string;
    };
  },
  opts: Opts & { token?: string } = {},
): Promise<WriteResult> {
  const res = await postLocal(
    url,
    `/discoveries/${encodeURIComponent(id)}/feedback`,
    body,
    opts,
  );
  if (!res) return { ok: false, status: null, detail: "" };
  if (res.ok) return { ok: true, status: res.status, detail: "" };
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* no body */
  }
  return { ok: false, status: res.status, detail: detailOf(json) };
}

/** POST /discoveries/runs: asks the server to analyse a period. Returns the raw 202 body
    ({run_id, skipped?, message?}); throws ApiError / Error with a Spanish message when it cannot start. */
export async function postDiscoveryRun(
  url: string,
  body: { from?: string; to?: string; force?: boolean },
  opts: Opts & { token?: string } = {},
): Promise<unknown> {
  const res = await postLocal(url, "/discoveries/runs", body, opts);
  if (!res)
    throw new Error(
      "No se pudo iniciar el análisis: se necesita el servidor local en vivo.",
    );
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* no body */
  }
  if (!res.ok) throw new ApiError(res.status, detailOf(json));
  return json;
}

export interface AskResult extends WriteResult {
  /** The 200 body, untouched; null on any failure. */
  data: unknown;
  /** Seconds to wait when the server answered 429. */
  retryAfter: number | null;
}

/** POST /discoveries/ask. Never throws: the caller gets {ok, status, detail, data}. The model can
    take a while (tools + a second try), hence the long timeout. */
export async function postAsk(
  url: string,
  body: { question: string; discovery_id?: string; thread_id?: string },
  opts: Opts & { token?: string } = {},
): Promise<AskResult> {
  const res = await postLocal(url, "/discoveries/ask", body, {
    timeoutMs: 90_000,
    ...opts,
  });
  if (!res)
    return {
      ok: false,
      status: null,
      detail: "",
      data: null,
      retryAfter: null,
    };
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* no body */
  }
  const wait = Number(res.headers.get("Retry-After"));
  return {
    ok: res.ok,
    status: res.status,
    detail: res.ok ? "" : detailOf(json),
    data: res.ok ? json : null,
    retryAfter: Number.isFinite(wait) && wait > 0 ? wait : null,
  };
}
