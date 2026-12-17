/* "Pregúntale al agente": reply parsing, citation mapping, error wording and the guarded POST.
   Fixtures are EXAMPLE data used only here. Run: npm test */
import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  SUGGESTED_SCOPED,
  askErrorMessage,
  askUnavailable,
  citationTarget,
  cleanQuestion,
  isThreadFull,
  parseAskReply,
  parseLineage,
  sourceNote,
} from "../src/domain/ask.ts";
import { postAsk } from "../src/data/remote.ts";

const reply = (over: Record<string, unknown> = {}) => ({
  thread_id: "ask-0123456789",
  message_seq: 2,
  answer: {
    in_scope: true,
    category: "fuente",
    text: "  Sale de la tabla ciclos.  ",
    citations: [
      { kind: "source", ref: "brecha_balanza_registro", label: "Brecha" },
      { kind: "result", ref: "run-1-r001", label: "Prueba · run-1-r001" },
      { kind: "weird", ref: "x", label: "x" },
      { kind: "method", ref: "m-how" },
    ],
    suggested_followups: ["¿Y el periodo?", "", 7, "a", "b", "c"],
  },
  text_source: "llm",
  verified_numbers: true,
  has_payload: true,
  ...over,
});

test("parseAskReply keeps the contract and drops what the app cannot read", () => {
  const r = parseAskReply(reply());
  assert.ok(r);
  assert.equal(r.thread_id, "ask-0123456789");
  assert.equal(r.message_seq, 2);
  assert.equal(r.answer.text, "Sale de la tabla ciclos.");
  assert.deepEqual(r.answer.citations.map((c) => c.kind), ["source", "result"]);
  assert.deepEqual(r.answer.suggested_followups, ["¿Y el periodo?", "a", "b"]);
  assert.equal(r.verified_numbers, true);
  assert.equal(r.has_payload, true);
  assert.equal(r.refused_reason, null);
});

test("a refusal is never in scope and malformed replies are rejected", () => {
  const r = parseAskReply(
    reply({
      refused_reason: "credenciales",
      answer: { in_scope: true, category: "fuera_de_alcance", text: "No.", citations: [], suggested_followups: [] },
    }),
  );
  assert.equal(r?.answer.in_scope, false);
  assert.equal(r?.refused_reason, "credenciales");
  assert.equal(sourceNote(r!), null);
  assert.equal(parseAskReply(null), null);
  assert.equal(parseAskReply({ thread_id: "x", answer: { text: "" } }), null);
  assert.equal(parseAskReply({ answer: { text: "hola" } }), null);
  const odd = parseAskReply(reply({ answer: { in_scope: true, category: "otra", text: "hola" } }));
  assert.equal(odd?.answer.category, "fuera_de_alcance");
  assert.equal(odd?.answer.in_scope, false);
});

test("template text is flagged, model text is not", () => {
  assert.match(sourceNote(parseAskReply(reply({ text_source: "template", verified_numbers: false }))!) ?? "", /plantilla/);
  assert.equal(sourceNote(parseAskReply(reply())!), null);
});

test("citations lead to evidence, lineage or method, and only to evidence the page owns", () => {
  const page = { discoveryId: "disc-1", resultIds: ["run-1-r001"] };
  assert.deepEqual(citationTarget({ kind: "result", ref: "run-1-r001", label: "" }, page), { type: "evidence" });
  assert.deepEqual(citationTarget({ kind: "result", ref: "ask-9-r001", label: "" }, page), { type: "none" });
  assert.deepEqual(citationTarget({ kind: "dossier", ref: "disc-1", label: "" }, page), { type: "evidence" });
  assert.deepEqual(citationTarget({ kind: "dossier", ref: "disc-2", label: "" }, page), { type: "none" });
  assert.deepEqual(citationTarget({ kind: "dossier", ref: "disc-1", label: "" }, {}), { type: "none" });
  assert.deepEqual(citationTarget({ kind: "source", ref: "fuentes", label: "" }, {}), { type: "lineage", topic: "fuentes" });
  assert.deepEqual(citationTarget({ kind: "method", ref: "m-how", label: "" }, {}), { type: "method", section: "m-how" });
});

test("the form is offered only with the local live backend, the agent and the model key", () => {
  const ok = { phase: "ready", agentEnabled: true, askEnabled: true, local: true } as const;
  assert.equal(askUnavailable(ok), null);
  assert.equal(askUnavailable({ ...ok, phase: "loading" }), null);
  assert.match(askUnavailable({ ...ok, phase: "unavailable" }) ?? "", /backend local en vivo/);
  assert.match(askUnavailable({ ...ok, phase: "error" }) ?? "", /backend local en vivo/);
  assert.match(askUnavailable({ ...ok, local: false }) ?? "", /backend local en vivo/);
  assert.match(askUnavailable({ ...ok, agentEnabled: false }) ?? "", /desactivado/);
  assert.match(askUnavailable({ ...ok, askEnabled: false }) ?? "", /clave del modelo/);
});

test("failures read as one clear Spanish line", () => {
  assert.match(askErrorMessage(429, "Hiciste muchas preguntas seguidas; espera un minuto"), /espera un minuto/);
  assert.match(askErrorMessage(429, "Llegaste al límite de preguntas de hoy"), /mañana/);
  assert.match(askErrorMessage(409, "Esta conversación llegó al máximo de preguntas; empieza otra"), /máximo de preguntas/);
  assert.equal(isThreadFull(409, "Esta conversación llegó al máximo de preguntas; empieza otra"), true);
  assert.equal(isThreadFull(409, "Preguntar al agente necesita OPENAI_API_KEY"), false);
  assert.equal(askErrorMessage(409, "Preguntar al agente necesita OPENAI_API_KEY"), "Preguntar al agente necesita OPENAI_API_KEY");
  assert.match(askErrorMessage(null), /No se pudo contactar/);
  assert.match(askErrorMessage(403), /origen permitido/);
  assert.match(askErrorMessage(405), /foto fija/);
  assert.match(askErrorMessage(503), /Inténtalo de nuevo/);
  assert.match(askErrorMessage(500), /\(500\)/);
});

test("questions are collapsed, trimmed and cut at the server limit", () => {
  assert.equal(cleanQuestion("  ¿De   dónde\n sale? "), "¿De dónde sale?");
  assert.equal(cleanQuestion("   "), "");
  assert.equal(cleanQuestion("x".repeat(900)).length, 500);
  assert.equal(SUGGESTED_SCOPED.length, 4);
});

test("lineage keeps logical names only and tolerates gaps", () => {
  const l = parseLineage({
    status: "ok",
    label: "Brecha",
    definition: "Balanza menos registro.",
    tables: [{ table: "ciclos", columns: ["toneladas", 3, "toneladas_reales"] }, { nope: 1 }],
    filters: ["Solo viajes con ambas mediciones."],
    notes: [],
    explained_in: [{ ref: "m-how", label: "Cómo se verificó" }, { ref: 1 }],
  });
  assert.deepEqual(l?.tables, [{ table: "ciclos", columns: ["toneladas", "toneladas_reales"] }]);
  assert.deepEqual(l?.explained_in, [{ ref: "m-how", label: "Cómo se verificó" }]);
  assert.equal(parseLineage({ status: "error" }), null);
  assert.equal(parseLineage(null), null);
});

test("ask POST: local only, right URL, token, long timeout, never throws", async () => {
  let calls = 0;
  const seen: { url: string; init: RequestInit }[] = [];
  const ok = ((url: string, init: RequestInit) => {
    calls++;
    seen.push({ url, init });
    return Promise.resolve(new Response(JSON.stringify(reply()), { status: 200 }));
  }) as typeof fetch;
  assert.deepEqual(await postAsk("https://api.example.com", { question: "hola" }, { fetchFn: ok }), {
    ok: false, status: null, detail: "", data: null, retryAfter: null,
  });
  assert.equal(calls, 0, "a non-local API never receives a question");
  const r = await postAsk("http://127.0.0.1:8000", { question: "¿De dónde sale?", discovery_id: "disc-1" }, { fetchFn: ok, token: "tok" });
  assert.equal(r.ok, true);
  assert.ok(parseAskReply(r.data));
  assert.equal(seen[0]?.url, "http://127.0.0.1:8000/api/v1/discoveries/ask");
  assert.equal(seen[0]?.init.method, "POST");
  assert.equal((seen[0]?.init.headers as Record<string, string>)["X-Brecha-Token"], "tok");
  assert.deepEqual(JSON.parse(String(seen[0]?.init.body)), { question: "¿De dónde sale?", discovery_id: "disc-1" });
  const limited = (() =>
    Promise.resolve(
      new Response(JSON.stringify({ detail: "Hiciste muchas preguntas seguidas; espera un minuto" }), {
        status: 429,
        headers: { "Retry-After": "42" },
      }),
    )) as typeof fetch;
  assert.deepEqual(await postAsk("http://localhost:8000", { question: "x" }, { fetchFn: limited }), {
    ok: false, status: 429, detail: "Hiciste muchas preguntas seguidas; espera un minuto", data: null, retryAfter: 42,
  });
  const boom = (() => Promise.reject(new TypeError("down"))) as typeof fetch;
  assert.equal((await postAsk("http://localhost:8000", { question: "x" }, { fetchFn: boom })).status, null);
});
