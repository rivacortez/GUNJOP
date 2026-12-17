/* Default periods for verifying against the live source, and the /verify/range client.
   Fixtures are EXAMPLE dates only. Run: npm test */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  addDays,
  afterIntervention,
  splitHalves,
  validPeriods,
  type Periods,
} from "../src/verify/periods.ts";
import { fetchVerifyRange } from "../src/data/remote.ts";

const range = { from: "2026-08-15", to: "2026-09-14" };
const ok = (s: ReturnType<typeof splitHalves>): Periods => {
  assert.ok("periods" in s, JSON.stringify(s));
  return s.periods;
};

test("addDays crosses month and year ends", () => {
  assert.equal(addDays("2026-08-31", 1), "2026-09-01");
  assert.equal(addDays("2026-01-01", -1), "2025-12-31");
});

test("splitHalves: contiguous, no overlap, covers the whole range", () => {
  const p = ok(splitHalves(range));
  assert.equal(p.base.from, range.from);
  assert.equal(p.next.to, range.to);
  assert.equal(addDays(p.base.to, 1), p.next.from);
  assert.ok(validPeriods(p));
});

test("splitHalves refuses too little data or a broken range", () => {
  assert.ok("problem" in splitHalves({ from: "2026-08-15", to: "2026-08-16" }));
  assert.ok("problem" in splitHalves({ from: "2026-09-01", to: "2026-08-01" }));
  assert.ok("problem" in splitHalves({ from: "", to: "" }));
});

test("afterIntervention: base ends the day before the start, new runs to the last day", () => {
  const p = ok(afterIntervention(range, range, "2026-08-31"));
  assert.deepEqual(p.base, { from: "2026-08-15", to: "2026-08-30" });
  assert.deepEqual(p.next, { from: "2026-08-31", to: "2026-09-14" });
});

test("afterIntervention: a baseline shorter than the data keeps its own end", () => {
  const baseline = { from: "2026-08-15", to: "2026-08-25" };
  const p = ok(afterIntervention(range, baseline, "2026-09-01"));
  assert.equal(p.base.to, "2026-08-25");
  assert.equal(p.next.from, "2026-09-01");
});

test("afterIntervention: no data after the start date says so", () => {
  const s = afterIntervention(range, range, "2026-10-01");
  assert.ok("problem" in s && /después/.test(s.problem));
});

test("afterIntervention: a start before the data leaves no reference period", () => {
  assert.ok("problem" in afterIntervention(range, range, "2026-08-10"));
  assert.ok("problem" in afterIntervention(range, range, ""));
});

test("afterIntervention: a start on the last day still gives a one-day new period", () => {
  const p = ok(afterIntervention(range, range, "2026-09-14"));
  assert.deepEqual(p.next, { from: "2026-09-14", to: "2026-09-14" });
});

test("validPeriods rejects reversed or empty dates", () => {
  const p = ok(splitHalves(range));
  assert.ok(
    !validPeriods({ ...p, next: { from: "2026-09-10", to: "2026-09-01" } }),
  );
  assert.ok(!validPeriods({ ...p, base: { from: "", to: "2026-09-01" } }));
});

const json = (body: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

test("fetchVerifyRange: GET /verify/range and a typed answer", async () => {
  let seen = "";
  const f = (async (u: string, init: RequestInit) => {
    seen = `${init.method} ${u}`;
    return new Response(
      JSON.stringify({
        first: "2026-08-15",
        last: "2026-09-14",
        n_cycles: 900,
        source: "live",
      }),
    );
  }) as unknown as typeof fetch;
  const r = await fetchVerifyRange("http://x:1/", { fetchFn: f });
  assert.equal(seen, "GET http://x:1/api/v1/verify/range");
  assert.deepEqual(r, {
    first: "2026-08-15",
    last: "2026-09-14",
    n_cycles: 900,
    source: "live",
  });
});

test("fetchVerifyRange: rejects malformed answers and HTTP errors", async () => {
  await assert.rejects(
    fetchVerifyRange("http://x", { fetchFn: json({ first: "", last: "" }) }),
  );
  await assert.rejects(
    fetchVerifyRange("http://x", {
      fetchFn: json({ first: "2026-09-02", last: "2026-09-01" }),
    }),
  );
  await assert.rejects(
    fetchVerifyRange("http://x", { fetchFn: json({ detail: "no" }, 503) }),
  );
});
