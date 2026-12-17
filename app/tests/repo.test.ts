/* Local persistence and read-only API client tests.
   Run: npm test   (node --test with type stripping; no extra dependencies). */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  ApiError,
  apiBase,
  fetchData,
  fetchVerify,
  stripMeta,
  verifyErrorMessage,
} from "../src/data/remote.ts";
import { LocalStorageRepository } from "../src/repo/localRepository.ts";

/* ---------- LocalStorageRepository ---------- */
class MemStorage {
  m = new Map<string, string>();
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => void this.m.set(k, v);
}

test("local repository: save then peek/load returns the same value", async () => {
  const repo = new LocalStorageRepository(new MemStorage());
  assert.equal(repo.peek("loop"), null);
  const value = { rounds: [] } as never;
  await repo.save("loop", value);
  assert.deepEqual(repo.peek("loop"), value);
  assert.deepEqual(await repo.load("loop"), value);
  assert.equal(repo.peek("actions"), null, "collections are independent");
});

test("local repository: corrupt JSON and missing storage fall back to null", async () => {
  const s = new MemStorage();
  s.setItem("brecha.actions.v1", "{not json");
  assert.equal(new LocalStorageRepository(s).peek("actions"), null);
  const none = new LocalStorageRepository(null);
  await none.save("actions", [] as never); // must not throw
  assert.equal(none.peek("actions"), null);
});

test("local repository: a throwing storage never breaks save", async () => {
  const full = {
    getItem: () => null,
    setItem: () => {
      throw new Error("quota");
    },
  };
  await new LocalStorageRepository(full).save("actions", [] as never);
});

/* ---------- read-only API client ---------- */
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const META = { source: "snapshot", generated_at: "2026-12-17T10:00:00+00:00", query_ms: 3, cache_ttl_s: 900 };
const BODIES: Record<string, unknown> = {
  "/data/app": { impact_total: [{ n: 1 }], meta: META },
  "/data/kpis": { overall: {}, weekly: [], catalogue: {}, meta: { ...META, query_ms: 4 } },
  "/data/demo-loop": { weeks: [], meta: META },
};

function recorder(handler: (path: string) => Response) {
  const calls: { url: string; method: string | undefined; body: unknown }[] = [];
  const fetchFn = ((url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method, body: init?.body });
    return Promise.resolve(handler(url.replace(/^.*\/api\/v1/, "").replace(/\?.*$/, "")));
  }) as typeof fetch;
  return { calls, fetchFn };
}

test("apiBase normalizes the configured URL", () => {
  assert.equal(apiBase("http://127.0.0.1:8000"), "http://127.0.0.1:8000/api/v1");
  assert.equal(apiBase("http://127.0.0.1:8000/"), "http://127.0.0.1:8000/api/v1");
  assert.equal(apiBase("http://h/api/v1/"), "http://h/api/v1");
});

test("stripMeta removes meta and keeps the rest untouched", () => {
  const { rest, meta } = stripMeta({ a: 1, meta: META });
  assert.deepEqual(rest, { a: 1 });
  assert.equal(meta?.source, "snapshot");
  assert.equal(stripMeta({ a: 1 }).meta, null);
});

test("fetchData: three GETs, meta stripped, query time summed", async () => {
  const { calls, fetchFn } = recorder((p) => json(BODIES[p]));
  const r = await fetchData("http://x:8000", { fetchFn });
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.method === "GET" && c.body === undefined));
  assert.ok(!("meta" in (r.app as object)) && !("meta" in (r.kpis as object)));
  assert.equal(r.meta.source, "snapshot");
  assert.equal(r.queryMs, 3 + 4 + 3);
});

test("fetchData rejects on HTTP error and on a malformed payload", async () => {
  const down = recorder(() => json({ detail: "nope" }, 503));
  await assert.rejects(fetchData("http://x", { fetchFn: down.fetchFn }), ApiError);
  const bad = recorder((p) => json(p === "/data/app" ? { meta: META } : BODIES[p]));
  await assert.rejects(fetchData("http://x", { fetchFn: bad.fetchFn }), /inválida/);
});

test("fetchData aborts on timeout", async () => {
  const fetchFn = ((_u: string, init?: RequestInit) =>
    new Promise((_, reject) =>
      init?.signal?.addEventListener("abort", () => reject(new DOMException("a", "AbortError"))),
    )) as typeof fetch;
  await assert.rejects(fetchData("http://x", { fetchFn, timeoutMs: 20 }), { name: "AbortError" });
});

test("fetchVerify sends a GET with the query and strips meta", async () => {
  const { calls, fetchFn } = recorder(() => json({ schema: "brecha.compare.v1", verdict: "empeora", meta: META }));
  const r = await fetchVerify(
    "http://x",
    { kpi: "relevo_return_min", base_start: "2026-08-15", base_end: "2026-08-30", new_start: "2026-08-31", new_end: "2026-09-14" },
    { fetchFn },
  );
  assert.equal(calls[0]?.method, "GET");
  assert.match(calls[0]?.url ?? "", /\/verify\?kpi=relevo_return_min&base_start=2026-08-15/);
  assert.ok(!("meta" in (r.comparison as object)));
});

test("verify errors map to clear Spanish messages", () => {
  assert.match(verifyErrorMessage(new ApiError(409, "")), /periodos guardados/);
  assert.match(verifyErrorMessage(new ApiError(422, "bad date")), /no son válidos \(bad date\)/);
  assert.match(verifyErrorMessage(new ApiError(503, "")), /no puede leer la base/);
  assert.match(verifyErrorMessage(new TypeError("fetch failed")), /No se pudo conectar/);
});
