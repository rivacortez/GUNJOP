/* "Pregúntale al agente": pure helpers (no DOM, no fetch) so they run under node --test.
   The server decides what is in scope and what is cited; the app only parses, maps and words it. */

export type AskCategory =
  | "fuente"
  | "analisis"
  | "hallazgo"
  | "metrica"
  | "calidad_datos"
  | "decision"
  | "fuera_de_alcance";
export type CitationKind = "result" | "dossier" | "source" | "method";

export interface AskCitation {
  kind: CitationKind;
  ref: string;
  label: string;
}
export interface AskAnswer {
  in_scope: boolean;
  category: AskCategory;
  text: string;
  citations: AskCitation[];
  suggested_followups: string[];
}
export interface AskReply {
  thread_id: string;
  message_seq: number;
  answer: AskAnswer;
  text_source: "llm" | "template";
  verified_numbers: boolean;
  refused_reason: string | null;
  has_payload: boolean;
}
/** One turn of the on-screen conversation. */
export interface AskTurn {
  question: string;
  reply: AskReply | null;
  error: string | null;
}

export const MAX_QUESTION = 500;

export const SUGGESTED_SCOPED = [
  "¿De dónde sale esta cifra?",
  "¿Qué análisis hiciste?",
  "¿Qué explicaciones descartaste?",
  "¿Qué tan seguro es?",
] as const;
export const SUGGESTED_GENERAL = [
  "¿De dónde salen los datos?",
  "¿Cómo se define la brecha entre balanza y registro?",
  "¿Cómo se comprueba que un hallazgo es confiable?",
  "¿Qué datos nunca salen de la base?",
] as const;

const CATEGORIES: readonly string[] = [
  "fuente",
  "analisis",
  "hallazgo",
  "metrica",
  "calidad_datos",
  "decision",
  "fuera_de_alcance",
];
const KINDS: readonly string[] = ["result", "dossier", "source", "method"];

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Collapses whitespace and cuts to the server limit; "" means there is nothing to send. */
export function cleanQuestion(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_QUESTION);
}

/** Tolerant parse of POST /discoveries/ask. Citations the app cannot read are dropped. */
export function parseAskReply(raw: unknown): AskReply | null {
  if (!isObj(raw) || typeof raw.thread_id !== "string") return null;
  const a = raw.answer;
  if (!isObj(a) || typeof a.text !== "string" || !a.text.trim()) return null;
  const category =
    typeof a.category === "string" && CATEGORIES.includes(a.category)
      ? (a.category as AskCategory)
      : "fuera_de_alcance";
  const citations: AskCitation[] = [];
  for (const c of Array.isArray(a.citations) ? a.citations : []) {
    if (
      isObj(c) &&
      typeof c.kind === "string" &&
      KINDS.includes(c.kind) &&
      typeof c.ref === "string" &&
      typeof c.label === "string"
    )
      citations.push({
        kind: c.kind as CitationKind,
        ref: c.ref,
        label: c.label,
      });
  }
  return {
    thread_id: raw.thread_id,
    message_seq: typeof raw.message_seq === "number" ? raw.message_seq : 1,
    answer: {
      // A refusal is never "in scope", whatever the flag says.
      in_scope: a.in_scope === true && category !== "fuera_de_alcance",
      category,
      text: a.text.trim(),
      citations,
      suggested_followups: (Array.isArray(a.suggested_followups)
        ? a.suggested_followups
        : []
      )
        .filter((x): x is string => typeof x === "string" && x.trim() !== "")
        .slice(0, 3),
    },
    text_source: raw.text_source === "llm" ? "llm" : "template",
    verified_numbers: raw.verified_numbers === true,
    refused_reason:
      typeof raw.refused_reason === "string" ? raw.refused_reason : null,
    has_payload: raw.has_payload === true,
  };
}

/** Where a citation leads. Evidence ids are only openable when the page owns that evidence. */
export type CitationTarget =
  | { type: "evidence" }
  | { type: "lineage"; topic: string }
  | { type: "method"; section: string }
  | { type: "none" };

export function citationTarget(
  c: AskCitation,
  page: { discoveryId?: string; resultIds?: readonly string[] },
): CitationTarget {
  if (c.kind === "source") return { type: "lineage", topic: c.ref };
  if (c.kind === "method") return { type: "method", section: c.ref };
  if (c.kind === "dossier")
    return page.discoveryId === c.ref ? { type: "evidence" } : { type: "none" };
  return page.resultIds?.includes(c.ref)
    ? { type: "evidence" }
    : { type: "none" };
}

/** Why the form is not offered, in one line. null = the user can ask. */
export function askUnavailable(opts: {
  phase: "unavailable" | "loading" | "ready" | "error";
  agentEnabled: boolean;
  askEnabled: boolean;
  local: boolean;
}): string | null {
  if (opts.phase === "loading") return null;
  if (opts.phase !== "ready" || !opts.local)
    return "Para preguntarle al agente necesitas el backend local en vivo.";
  if (!opts.agentEnabled)
    return "El agente está desactivado en el servidor local; actívalo para poder preguntarle.";
  if (!opts.askEnabled)
    return "El servidor local no puede responder preguntas: revisa que tenga la clave del modelo y que las preguntas estén activadas.";
  return null;
}

/** One Spanish line for a failed ask. Server details are used only where they are ours. */
export function askErrorMessage(status: number | null, detail = ""): string {
  if (status === null)
    return "No se pudo contactar al servidor local. Revisa que esté encendido.";
  if (status === 429)
    return /hoy/i.test(detail)
      ? "Llegaste al límite de preguntas de hoy; vuelve mañana."
      : "Hiciste muchas preguntas seguidas; espera un minuto.";
  if (status === 409 && /m[aá]ximo de preguntas/i.test(detail))
    return "Esta conversación llegó al máximo de preguntas; empieza una nueva.";
  if (status === 409)
    return detail || "El agente no puede responder preguntas ahora.";
  if (status === 403)
    return "El servidor no aceptó este navegador (revisa el origen permitido y el token local).";
  if (status === 405)
    return "El servidor está en modo foto fija: no acepta preguntas.";
  if (status === 503)
    return "El agente no pudo responder ahora. Inténtalo de nuevo en un momento.";
  if (status === 422) return detail || "La pregunta no es válida.";
  if (status === 200) return "La respuesta del servidor no se pudo leer.";
  if (status === 404)
    return "El servidor no encontró este descubrimiento o conversación.";
  return `El servidor respondió con un error (${status}).`;
}

export const isThreadFull = (status: number | null, detail = ""): boolean =>
  status === 409 && /m[aá]ximo de preguntas/i.test(detail);

/** Note under an answer when the text did not come straight from the model. */
export function sourceNote(r: AskReply): string | null {
  if (!r.answer.in_scope) return null;
  if (r.text_source === "template")
    return "Respuesta armada con una plantilla: el texto del modelo no pasó la verificación de cifras.";
  return null;
}

/** Data lineage of a figure (GET /discoveries/lineage/{topic}): logical names only. */
export interface Lineage {
  label: string;
  definition: string;
  tables: { table: string; columns: string[] }[];
  filters: string[];
  notes: string[];
  explained_in: { ref: string; label: string }[];
}

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

export function parseLineage(raw: unknown): Lineage | null {
  if (!isObj(raw) || raw.status !== "ok" || typeof raw.definition !== "string")
    return null;
  return {
    label: typeof raw.label === "string" ? raw.label : "",
    definition: raw.definition,
    tables: (Array.isArray(raw.tables) ? raw.tables : []).flatMap((t) =>
      isObj(t) && typeof t.table === "string"
        ? [{ table: t.table, columns: strings(t.columns) }]
        : [],
    ),
    filters: strings(raw.filters),
    notes: strings(raw.notes),
    explained_in: (Array.isArray(raw.explained_in) ? raw.explained_in : []).flatMap(
      (e) =>
        isObj(e) && typeof e.ref === "string" && typeof e.label === "string"
          ? [{ ref: e.ref, label: e.label }]
          : [],
    ),
  };
}
