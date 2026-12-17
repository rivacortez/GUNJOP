/* Repository boundary tests: enum mapping and the offline fallback / write queue.
   Run: npm test   (node --test with type stripping; no extra dependencies). */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  actionStateFromApi,
  actionStateToApi,
  decisionFromApi,
  decisionToApi,
  metricFromKpi,
  metricToKpi,
  verdictFromApi,
  verdictToApi,
} from "../src/repo/mapping.ts";
import {
  PendingQueue,
  ResilientRepository,
  type RemoteRepository,
} from "../src/repo/resilient.ts";
import type { Collection, Collections, Repository } from "../src/repo/repository.ts";

/* ---------- enum mapping ---------- */
test("action state maps en_curso <-> 'en curso' and round-trips", () => {
  assert.equal(actionStateToApi("en_curso"), "en curso");
  assert.equal(actionStateFromApi("en curso"), "en_curso");
  for (const s of ["pendiente", "en_curso", "hecho", "verificado"] as const)
    assert.equal(actionStateFromApi(actionStateToApi(s)), s);
  assert.equal(actionStateFromApi("desconocido"), "pendiente");
});

test("decision maps aprobar/postergar/rechazar <-> aprobada/diferida/rechazada", () => {
  assert.equal(decisionToApi("aprobar"), "aprobada");
  assert.equal(decisionToApi("postergar"), "diferida");
  assert.equal(decisionToApi("rechazar"), "rechazada");
  for (const d of ["aprobar", "postergar", "rechazar"] as const)
    assert.equal(decisionFromApi(decisionToApi(d)), d);
  assert.equal(decisionFromApi("pendiente"), undefined);
});

test("verdicts and metrics round-trip", () => {
  for (const v of ["mejora", "empeora", "sin_diferencia", "insuficiente", "no_comparable"] as const)
    assert.equal(verdictFromApi(verdictToApi(v)), v);
  assert.equal(verdictToApi("empeora"), "empeoramiento significativo");
  assert.equal(metricToKpi("hygiene_share_pct"), "hygiene_issue_cycles");
  assert.equal(metricFromKpi("hygiene_issue_cycles"), "hygiene_share_pct");
  assert.equal(metricFromKpi("hygiene_issue_cycles", "hygiene_share_pct"), "hygiene_share_pct");
  assert.equal(metricFromKpi("relevo_return_min"), "relevo_return_min");
});

/* ---------- fakes ---------- */
class MemStorage {
  m = new Map<string, string>();
  getItem = (k: string) => this.m.get(k) ?? null;
  setItem = (k: string, v: string) => void this.m.set(k, v);
  removeItem = (k: string) => void this.m.delete(k);
}
class MemRepo implements Repository {
  readonly kind = "local" as const;
  data = new Map<Collection, unknown>();
  peek<C extends Collection>(c: C) {
    return (this.data.get(c) as Collections[C]) ?? null;
  }
  async load<C extends Collection>(c: C) {
    return this.peek(c);
  }
  async save<C extends Collection>(c: C, v: Collections[C]) {
    this.data.set(c, v);
  }
  watch() {
    return () => {};
  }
}
class FakeRemote implements RemoteRepository {
  readonly kind = "api" as const;
  up = true;
  data = new Map<Collection, unknown>();
  saves: { c: Collection; v: unknown }[] = [];
  async ping() {
    if (!this.up) throw new Error("down");
  }
  async load<C extends Collection>(c: C) {
    if (!this.up) throw new Error("down");
    return (this.data.get(c) as Collections[C]) ?? null;
  }
  async save<C extends Collection>(c: C, v: Collections[C]) {
    if (!this.up) throw new Error("down");
    this.saves.push({ c, v });
    this.data.set(c, v);
  }
  watch() {
    return () => {};
  }
}
const TIMEOUT = 99_999;
function setup() {
  const remote = new FakeRemote();
  const local = new MemRepo();
  const storage = new MemStorage();
  const timers: { fn: () => void; ms: number }[] = [];
  const repo = new ResilientRepository(remote, local, new PendingQueue(storage), {
    timeoutMs: TIMEOUT,
    attempts: 3,
    backoffMs: 10,
    sleep: async () => {},
    schedule: (fn, ms) => void timers.push({ fn, ms }),
  });
  /** Fire pending reconnect timers (not the per-request timeouts). */
  const fireReconnect = async () => {
    const due = timers.filter((t) => t.ms !== TIMEOUT);
    timers.length = 0;
    due.forEach((t) => t.fn());
    await new Promise((r) => setTimeout(r, 0));
    await repo.flush();
  };
  return { remote, local, storage, repo, fireReconnect };
}
const loopA = { loops: {}, log: [] } as unknown as Collections["loop"];
const actionsA = [{ id: "a1" }] as unknown as Collections["actions"];
const actionsB = [{ id: "a1" }, { id: "a2" }] as unknown as Collections["actions"];

/* ---------- fallback and queue ---------- */
test("starts waking, goes online, reads from the server and mirrors locally", async () => {
  const { remote, local, repo } = setup();
  assert.equal(repo.getStatus().state, "waking");
  remote.data.set("loop", loopA);
  const v = await repo.load("loop");
  assert.equal(v, loopA);
  assert.equal(repo.getStatus().state, "online");
  assert.equal(local.data.get("loop"), loopA);
});

test("server down: falls back to local, goes offline, write is kept and queued", async () => {
  const { remote, local, storage, repo } = setup();
  remote.up = false;
  local.data.set("actions", actionsA);
  assert.equal(await repo.load("actions"), actionsA);
  assert.equal(repo.getStatus().state, "offline");

  await repo.save("actions", actionsB);
  assert.equal(local.data.get("actions"), actionsB, "local mirror updated first");
  assert.equal(remote.saves.length, 0);
  assert.equal(repo.getStatus().pending, 1);
  assert.ok(storage.getItem("brecha.pending.v1"), "queue persisted for reloads");
  // A fresh queue on the same storage (page reload) still has the write.
  assert.deepEqual(new PendingQueue(storage).get("actions"), actionsB);
});

test("queued writes are flushed (latest snapshot only) when the server returns", async () => {
  const { remote, storage, repo, fireReconnect } = setup();
  remote.up = false;
  await repo.load("actions");
  await repo.save("actions", actionsA);
  await repo.save("actions", actionsB);
  let changed = 0;
  repo.watch("actions", () => changed++);

  remote.up = true;
  await fireReconnect();
  assert.equal(repo.getStatus().state, "online");
  assert.equal(remote.saves.length, 1, "coalesced to the latest snapshot");
  assert.equal(remote.saves[0].v, actionsB);
  assert.equal(repo.getStatus().pending, 0);
  assert.equal(storage.getItem("brecha.pending.v1"), null);
  assert.equal(changed, 1, "stores are told to re-read after syncing");
});

test("a failed write while online is not lost and retried later", async () => {
  const { remote, repo, fireReconnect } = setup();
  await repo.load("loop");
  assert.equal(repo.getStatus().state, "online");
  remote.up = false;
  await repo.save("loop", loopA);
  assert.equal(repo.getStatus().state, "offline");
  assert.equal(repo.getStatus().pending, 1);
  await fireReconnect(); // still down
  assert.equal(repo.getStatus().pending, 1);
  remote.up = true;
  await fireReconnect();
  assert.equal(remote.data.get("loop"), loopA);
  assert.equal(repo.getStatus().pending, 0);
});

test("pending local writes reach the server before it is read back", async () => {
  const { remote, repo } = setup();
  remote.up = false;
  await repo.load("actions");
  await repo.save("actions", actionsB);
  remote.up = true;
  remote.data.set("actions", actionsA); // stale server copy
  await repo.reconnect();
  assert.equal(await repo.load("actions"), actionsB);
});
