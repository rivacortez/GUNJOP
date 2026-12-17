/* Discoveries: parsing, display mapping, local verdict logic and the guarded POSTs.
   The fixture is EXAMPLE data used only here. Run: npm test */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  NO_FINDINGS_TEXT,
  agentLogWhat,
  countByStatus,
  decisionOutcome,
  emptyDiscoveryStore,
  feedbackBody,
  formatImpact,
  knownCaseId,
  learnedOutcome,
  markLearned,
  mergeFeed,
  outcomeFromComparison,
  parseDiscovery,
  parseDossier,
  parseFeed,
  parseRun,
  parseRunStart,
  runSummaryLine,
  writeErrorMessage,
  recordAction,
  relativeEs,
  statusLine,
  statusOf,
  textNotes,
  validDiscoveryStore,
  wasEdited,
} from "../src/domain/discoveries.ts";
import {
  ApiError,
  isLocalApi,
  postDiscoveryFeedback,
  postDiscoveryRun,
} from "../src/data/remote.ts";

const raw = JSON.parse(
  readFileSync(new URL("../src/data/__fixtures__/discoveries.sample.json", import.meta.url), "utf8"),
);
const feed = parseFeed(raw)!;
const [relevo, telemetry, overload, hygiene] = feed.items as [
  (typeof feed.items)[number],
  (typeof feed.items)[number],
  (typeof feed.items)[number],
  (typeof feed.items)[number],
];

test("parseFeed keeps the API order and drops malformed items", () => {
  assert.equal(feed.items.length, 4);
  assert.equal(feed.status.state, "completed");
  assert.equal(parseFeed({ items: [{ id: "x" }, null, raw.items[0]] })?.items.length, 1);
  assert.equal(parseFeed({ nope: true }), null);
  assert.equal(parseDiscovery({ ...raw.items[0], impact: { label: "x" } }), null);
});

test("unknown enums fall back safely and verified is only an explicit true", () => {
  const d = parseDiscovery({ ...raw.items[0], verified_numbers: "yes", state: "weird", certainty: "??" })!;
  assert.equal(d.verified_numbers, false);
  assert.equal(d.state, "proposed");
  assert.equal(d.certainty, "baja");
  assert.equal(parseFeed({ status: { state: "bogus" }, items: [] })?.status.state, "pending");
});

test("impact shows value, unit and the range only when both bounds exist", () => {
  assert.equal(formatImpact(relevo.impact), "≈ 12.4 kt/mes, rango 8.1–16.0");
  assert.equal(formatImpact(telemetry.impact), "≈ 96.5 h");
  assert.match(formatImpact(overload.impact), /^≈ 8\.2 %, rango 6\.9–9\.6$/);
});

test("text notes: template and unverified are flagged, never shown as verified", () => {
  assert.deepEqual(textNotes(relevo), []);
  assert.deepEqual(textNotes(telemetry), ["Redacción automática (sin IA)", "Cifras del texto sin verificar"]);
});

test("known case link only when the case exists", () => {
  assert.equal(knownCaseId(relevo, (c) => c === "relevo"), "relevo");
  assert.equal(knownCaseId(relevo, () => false), null);
  assert.equal(knownCaseId(telemetry, () => true), null);
});

test("status line covers every agent state", () => {
  const now = Date.parse("2026-12-17T09:12:00Z");
  assert.equal(
    statusLine(feed.status, now),
    "Último análisis hace 12 min · 37 patrones revisados · modelo example-model",
  );
  assert.match(statusLine({ ...feed.status, state: "running" }, now), /analizando/);
  assert.match(statusLine({ ...feed.status, state: "failed", message: "boom" }, now), /falló: boom/);
  assert.match(statusLine({ ...feed.status, state: "disabled" }, now), /desactivado/);
  assert.match(statusLine({ ...feed.status, llm: "off" }, now), /IA desactivada/);
  assert.equal(relativeEs(null, now), "");
  assert.match(NO_FINDINGS_TEXT, /suficientemente respaldados/);
});

test("server state decides the tab when nothing is stored locally", () => {
  const s = emptyDiscoveryStore();
  assert.equal(statusOf(relevo, s), "new");
  assert.equal(statusOf(overload, s), "review");
  assert.equal(statusOf(hygiene, s), "dismissed");
  assert.deepEqual(countByStatus(feed.items, s), { new: 2, review: 1, approved: 0, dismissed: 1 });
});

test("local verdicts win; final verdicts are never overwritten", () => {
  let s = recordAction(emptyDiscoveryStore(), relevo, "approved", "gerente", "t1");
  assert.equal(statusOf(relevo, s), "approved");
  const again = recordAction(s, relevo, "dismissed", "planta", "t2", { reason: "x" });
  assert.equal(again, s, "approved is final");
  s = recordAction(emptyDiscoveryStore(), telemetry, "dismissed", "planta", "t3", { reason: " no aplica " });
  assert.equal(s.records[telemetry.id]?.reason, "no aplica");
  assert.equal(statusOf(telemetry, s), "dismissed");
});

test("a change request stays in review until a newer revision appears", () => {
  const s = recordAction(emptyDiscoveryStore(), relevo, "modification_requested", "gerente", "t", {
    reason: "falta el turno noche",
    editedProposal: " otra propuesta ",
  });
  assert.equal(statusOf(relevo, s), "review");
  assert.equal(s.records[relevo.id]?.editedProposal, "otra propuesta");
  assert.equal(recordAction(s, relevo, "dismissed", "gerente", "t", { reason: "x" }), s, "request still open");
  const rev2 = { ...relevo, revision: 2 };
  assert.equal(statusOf(rev2, s), "new", "answered request goes back to new");
  const approved = recordAction(s, rev2, "approved", "gerente", "t2");
  assert.equal(statusOf(rev2, approved), "approved");
});

test("mergeFeed keeps locally acted items the server no longer lists", () => {
  const gone = { ...relevo, id: "disc-gone" };
  const s = recordAction(emptyDiscoveryStore(), gone, "approved", "gerente", "t");
  assert.equal(mergeFeed(feed.items, s).length, 5);
  assert.equal(mergeFeed(feed.items, emptyDiscoveryStore()).length, 4);
});

test("learned is stored only on approved records and survives validation", () => {
  let s = recordAction(emptyDiscoveryStore(), relevo, "approved", "gerente", "t");
  s = markLearned(s, relevo.id, "sin verificar", "t9");
  assert.equal(s.records[relevo.id]?.learned?.outcome, "sin verificar");
  assert.deepEqual(markLearned(emptyDiscoveryStore(), relevo.id, "x", "t"), emptyDiscoveryStore());
  const back = validDiscoveryStore(JSON.parse(JSON.stringify(s)))!;
  assert.equal(back.records[relevo.id]?.learned?.outcome, "sin verificar");
  assert.equal(validDiscoveryStore({ nope: 1 }), null);
});

test("learned outcome is never success without verifier evidence", () => {
  assert.equal(learnedOutcome(undefined), "sin verificar");
  assert.equal(learnedOutcome("  "), "sin verificar");
  assert.equal(learnedOutcome("Mejora"), "Mejora");
});

test("bitácora wording names the revision, the outcome and the role", () => {
  assert.equal(
    agentLogWhat(2, decisionOutcome("aprobar", false), "Gerente de operaciones"),
    "Propuesta por el agente (rev 2), aprobada por Gerente de operaciones",
  );
  assert.equal(decisionOutcome("aprobar", true), "modificada");
  assert.equal(decisionOutcome("rechazar", true), "rechazada");
  assert.equal(wasEdited("a  b", " a b "), false);
  assert.equal(wasEdited("a b", "a c"), true);
});

test("feedback body carries only what the contract defines", () => {
  assert.deepEqual(feedbackBody("approve", " motivo ", "gerente"), { verdict: "approve", reason: "motivo", role: "gerente" });
  assert.deepEqual(feedbackBody("modify", "r", "g", { edited_proposal: "  " }), { verdict: "modify", reason: "r", role: "g" });
  assert.equal(feedbackBody("learned", "r", "g").outcome, undefined);
});

test("status keeps run_id and agent_enabled; idle is its own state", () => {
  assert.equal(feed.status.run_id, "run-example-1");
  assert.equal(feed.status.agent_enabled, true);
  const idle = parseFeed({ status: { state: "idle", agent_enabled: false }, items: [] })!.status;
  assert.equal(idle.state, "idle");
  assert.equal(idle.agent_enabled, false);
  assert.equal(statusLine(idle, 0), "Aún sin análisis");
  assert.deepEqual(relevo.limitations, ["EXAMPLE limitation: one month of history."]);
});

test("dossier reads revisions[].item, author, created_at and the gate", () => {
  const gate = {
    passed: true,
    q_value: 0.01,
    failed: [],
    checks: [{ name: "existence", passed: true, detail: "n = 120" }, { name: "novelty", passed: false, detail: "ya conocido" }, { nope: 1 }],
  };
  const dossier = parseDossier({
    id: raw.items[0].id,
    supported: true,
    item: raw.items[0],
    revisions: [
      { revision: 1, created_at: "2026-12-01T10:00:00Z", author: "agent", text_source: "template", gate, item: { summary: "inicial", recommended_decision: "decisión 1" } },
      { nope: 1 },
    ],
  })!;
  assert.equal(dossier.revisions.length, 1);
  const r = dossier.revisions[0]!;
  assert.equal(r.summary, "inicial");
  assert.equal(r.recommended_decision, "decisión 1");
  assert.equal(r.author, "agent");
  assert.equal(r.at, "2026-12-01T10:00:00Z");
  assert.equal(r.gate?.checks.length, 2);
  assert.equal(r.gate?.checks[1]?.passed, false);
  assert.equal(r.gate?.q_value, 0.01);
});

test("a dossier whose finding is no longer supported falls back to its latest revision", () => {
  const item = { ...raw.items[0] };
  const d = parseDossier({ id: item.id, supported: false, item: null, state: "approved", origin: "agent", revisions: [{ revision: 3, created_at: "t", author: "agent", gate: null, item }] })!;
  assert.equal(d.discovery.state, "approved");
  assert.equal(d.discovery.revision, 3);
  assert.equal(parseDossier({ item: null, revisions: [] }), null);
});

test("run parsing is tolerant and summarises hypotheses", () => {
  assert.equal(parseRun({ state: "running" }).state, "running");
  assert.equal(parseRun(null).state, "pending");
  const r = parseRun({ state: "completed", hypotheses: [{ passed: true }, { passed: false }, { passed: false }] });
  assert.deepEqual(r.summary, { tested: 3, passed: 1, rejected: 2 });
  assert.equal(runSummaryLine(r.summary!), "Hipótesis probadas: 3 · pasaron la compuerta: 1 · rechazadas: 2");
  assert.deepEqual(parseRun({ state: "completed", hypotheses: [], stats: { hypotheses_tested: 5, supported: 2 } }).summary, { tested: 5, passed: 2, rejected: 3 });
  assert.equal(parseRun({ state: "completed" }).summary, null);
  assert.deepEqual(parseRunStart({ run_id: "r1", skipped: true, message: "ya" }), { run_id: "r1", skipped: true, message: "ya" });
  assert.deepEqual(parseRunStart({ run_id: "r1" }), { run_id: "r1", skipped: false, message: null });
  assert.equal(parseRunStart({}), null);
});

test("learned outcome is built only from a supported indicator with four ISO dates", () => {
  const c = { metric: "relevo_return_min", base: { from: "2026-08-15", to: "2026-08-30" }, next: { from: "2026-08-31", to: "2026-09-14" } };
  assert.deepEqual(outcomeFromComparison(c), {
    kpi: "relevo_return_min",
    base_start: "2026-08-15",
    base_end: "2026-08-30",
    new_start: "2026-08-31",
    new_end: "2026-09-14",
  });
  assert.equal(outcomeFromComparison({ ...c, metric: "unknown_kpi" }), null);
  assert.equal(outcomeFromComparison({ ...c, base: { from: "15/08/2026", to: "2026-08-30" } }), null);
  assert.equal(outcomeFromComparison(null), null);
  const body = feedbackBody("learned", "r", "g", { outcome: outcomeFromComparison(c)! });
  assert.equal(typeof body.outcome, "object");
});

test("write failures read as one clear Spanish line", () => {
  assert.match(writeErrorMessage(409, "El agente está desactivado (DISCOVERY_AGENT_ENABLED=false)"), /desactivado en el servidor/);
  assert.match(writeErrorMessage(405), /foto fija/);
  assert.match(writeErrorMessage(403), /no aceptó este navegador/);
  assert.equal(writeErrorMessage(409, "Aprueba la propuesta antes de registrar un aprendizaje."), "Aprueba la propuesta antes de registrar un aprendizaje.");
  assert.match(writeErrorMessage(null), /No se pudo contactar/);
});

/* ---------- guarded writes ---------- */
test("writes are refused for a non-local API and never sent", async () => {
  assert.equal(isLocalApi("http://127.0.0.1:8000"), true);
  assert.equal(isLocalApi("http://localhost:8000/api/v1"), true);
  assert.equal(isLocalApi("https://api.example.com"), false);
  let calls = 0;
  const fetchFn = (() => {
    calls++;
    return Promise.resolve(new Response(null, { status: 204 }));
  }) as typeof fetch;
  assert.deepEqual(await postDiscoveryFeedback("https://api.example.com", "disc-1", { verdict: "approve", reason: "r", role: "g" }, { fetchFn }), { ok: false, status: null, detail: "" });
  await assert.rejects(postDiscoveryRun("https://api.example.com", {}, { fetchFn }));
  assert.equal(calls, 0);
});

test("feedback POST: right URL, method, token header, never throws", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const ok = ((url: string, init: RequestInit) => {
    seen.push({ url, init });
    return Promise.resolve(new Response(null, { status: 204 }));
  }) as typeof fetch;
  const body = { verdict: "approve", reason: "porque sí", role: "gerente" };
  assert.equal((await postDiscoveryFeedback("http://127.0.0.1:8000", "disc-1", body, { fetchFn: ok, token: "tok" })).ok, true);
  assert.equal(seen[0]?.url, "http://127.0.0.1:8000/api/v1/discoveries/disc-1/feedback");
  assert.equal(seen[0]?.init.method, "POST");
  assert.equal((seen[0]?.init.headers as Record<string, string>)["X-Brecha-Token"], "tok");
  assert.deepEqual(JSON.parse(String(seen[0]?.init.body)), body);
  await postDiscoveryFeedback("http://127.0.0.1:8000", "disc-1", body, { fetchFn: ok });
  assert.equal("X-Brecha-Token" in (seen[1]?.init.headers as object), false, "no token configured, no header");
  const boom = (() => Promise.reject(new TypeError("down"))) as typeof fetch;
  assert.equal((await postDiscoveryFeedback("http://127.0.0.1:8000", "disc-1", body, { fetchFn: boom })).ok, false);
  const refused = (() => Promise.resolve(new Response(JSON.stringify({ detail: "Origen no permitido" }), { status: 403 }))) as typeof fetch;
  assert.deepEqual(await postDiscoveryFeedback("http://127.0.0.1:8000", "disc-1", body, { fetchFn: refused }), { ok: false, status: 403, detail: "Origen no permitido" });
});

test("run POST returns the 202 body and surfaces server errors", async () => {
  const ok = (() => Promise.resolve(new Response(JSON.stringify({ run_id: "run-1" }), { status: 202 }))) as typeof fetch;
  assert.deepEqual(await postDiscoveryRun("http://localhost:8000", { from: "2026-08-15" }, { fetchFn: ok }), { run_id: "run-1" });
  const bad = (() => Promise.resolve(new Response(JSON.stringify({ detail: "ocupado" }), { status: 409 }))) as typeof fetch;
  await assert.rejects(postDiscoveryRun("http://localhost:8000", {}, { fetchFn: bad }), ApiError);
});
