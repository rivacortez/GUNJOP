/* Discoveries: findings published by the background agent (backend, live mode only).
   Pure module: no DOM, no bundled data and no value imports, so it runs under
   node --test. Everything shown comes from the API response; nothing is invented here.
   Local verdicts (approved / dismissed / change or evidence requested) live in a small store persisted by
   the repository; the server copy of the feedback is best-effort only. */

export type DiscoveryKind =
  "segment_gap" | "cycle_time" | "telemetry_gap" | "overload" | "data_quality";
export type DiscoveryCertainty = "alta" | "media" | "baja";
export type DiscoveryPriority = "critica" | "alta" | "media" | "baja";
export type KnownCase =
  "registro" | "relevo" | "telemetria" | "carga" | "higiene";
export type SupportLevel = "observable" | "indirecta" | "calibracion_pendiente";
export type Novelty = "nuevo" | "actualizado" | "repetido";
export type DiscoveryState =
  | "proposed"
  | "approved"
  | "modification_requested"
  | "evidence_requested"
  | "dismissed"
  | "learned";
/** Verdicts accepted by POST /discoveries/{id}/feedback. */
export type FeedbackVerdict =
  "approve" | "modify" | "request_evidence" | "dismiss" | "learned";

export interface AgentStatus {
  state:
    | "idle"
    | "pending"
    | "running"
    | "completed"
    | "no_findings"
    | "failed"
    | "disabled";
  last_run: string | null;
  next_run: string | null;
  model: string | null;
  llm: "on" | "off";
  candidates_scanned: number;
  message: string | null;
  /** Latest run, if any. */
  run_id: string | null;
  /** False when the server runs without the agent (DISCOVERY_AGENT_ENABLED=false) or in snapshot. */
  agent_enabled: boolean;
  /** True when the server can answer questions (agent on, questions on, model key present). */
  ask_enabled: boolean;
}

export interface Discovery {
  id: string;
  kind: DiscoveryKind;
  question: string;
  summary: string;
  why_it_matters: string;
  recommended_decision: string;
  draft_justification: string;
  impact: {
    label: string;
    value: number;
    unit: string;
    ci_low: number | null;
    ci_high: number | null;
  };
  figures: {
    label: string;
    value: number;
    unit: string;
    note: string | null;
  }[];
  evidence: {
    method: string;
    n: number | null;
    clusters: number | null;
    seed: number | null;
    period: { from: string; to: string } | null;
    table: { columns: string[]; rows: string[][] } | null;
  };
  certainty: DiscoveryCertainty;
  priority: DiscoveryPriority;
  text_source: "llm" | "template";
  verified_numbers: boolean;
  known_case: KnownCase | null;
  hypothesis: string;
  alternatives: string[];
  limitations: string[];
  support_level: SupportLevel;
  owner_suggested: string;
  verification_method: string;
  novelty: Novelty;
  result_ids: string[];
  origin: "agent" | "historical";
  /** Server-side lifecycle state. The local store wins when the human already acted. */
  state: DiscoveryState;
  /** Revision of the proposal; grows when the agent reformulates it. */
  revision: number;
  /** Last human verdict the server holds for this discovery, if any. */
  feedback: { verdict: FeedbackVerdict; reason: string; at: string } | null;
  created_at: string;
}

/** Evidence Gate: the named checks every finding must pass before it is listed as supported. */
export interface GateCheck {
  name: string;
  passed: boolean;
  detail: string;
}
export interface Gate {
  passed: boolean;
  checks: GateCheck[];
  failed: string[];
  q_value: number | null;
}

/** One entry of the revision history (GET /discoveries/{id}). */
export interface Revision {
  revision: number;
  at: string;
  /** "agent" for the first proposal or a reformulation; whoever the server recorded. */
  author: string;
  text_source: "llm" | "template" | null;
  summary: string;
  recommended_decision: string;
  gate: Gate | null;
}

export interface DiscoveryFeed {
  status: AgentStatus;
  items: Discovery[];
}

/* ---------- parsing (defensive: a malformed item is dropped, never rendered) ---------- */

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const strList = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const KINDS: DiscoveryKind[] = [
  "segment_gap",
  "cycle_time",
  "telemetry_gap",
  "overload",
  "data_quality",
];
const CASES: KnownCase[] = [
  "registro",
  "relevo",
  "telemetria",
  "carga",
  "higiene",
];
const STATES: AgentStatus["state"][] = [
  "idle",
  "pending",
  "running",
  "completed",
  "no_findings",
  "failed",
  "disabled",
];
const DSTATES: DiscoveryState[] = [
  "proposed",
  "approved",
  "modification_requested",
  "evidence_requested",
  "dismissed",
  "learned",
];

export function parseStatus(raw: unknown): AgentStatus {
  const s = isObj(raw) ? raw : {};
  const state = STATES.find((x) => x === s.state) ?? "pending";
  return {
    state,
    last_run: str(s.last_run),
    next_run: str(s.next_run),
    model: str(s.model),
    llm: s.llm === "off" ? "off" : "on",
    candidates_scanned: num(s.candidates_scanned) ?? 0,
    message: str(s.message),
    run_id: str(s.run_id),
    agent_enabled: s.agent_enabled !== false,
    ask_enabled: s.ask_enabled === true,
  };
}

export function parseDiscovery(raw: unknown): Discovery | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const question = str(raw.question);
  const summary = str(raw.summary);
  const kind = KINDS.find((k) => k === raw.kind);
  if (!id || !question || !summary || !kind) return null;
  const imp = isObj(raw.impact) ? raw.impact : null;
  const impactValue = imp ? num(imp.value) : null;
  if (!imp || impactValue === null) return null;
  const ev = isObj(raw.evidence) ? raw.evidence : {};
  const period = isObj(ev.period) ? ev.period : null;
  const table = isObj(ev.table) ? ev.table : null;
  const certainty =
    (["alta", "media", "baja"] as const).find((v) => v === raw.certainty) ??
    "baja";
  const priority =
    (["critica", "alta", "media", "baja"] as const).find(
      (v) => v === raw.priority,
    ) ?? "baja";
  return {
    id,
    kind,
    question,
    summary,
    why_it_matters: str(raw.why_it_matters) ?? "",
    recommended_decision: str(raw.recommended_decision) ?? "",
    draft_justification: str(raw.draft_justification) ?? "",
    impact: {
      label: str(imp.label) ?? "",
      value: impactValue,
      unit: str(imp.unit) ?? "",
      ci_low: num(imp.ci_low),
      ci_high: num(imp.ci_high),
    },
    figures: (Array.isArray(raw.figures) ? raw.figures : []).flatMap((f) => {
      if (!isObj(f)) return [];
      const value = num(f.value);
      const label = str(f.label);
      return value === null || !label
        ? []
        : [{ label, value, unit: str(f.unit) ?? "", note: str(f.note) }];
    }),
    evidence: {
      method: str(ev.method) ?? "",
      n: num(ev.n),
      clusters: num(ev.clusters),
      seed: num(ev.seed),
      period:
        period && str(period.from) && str(period.to)
          ? { from: str(period.from)!, to: str(period.to)! }
          : null,
      table:
        table && Array.isArray(table.columns) && Array.isArray(table.rows)
          ? {
              columns: table.columns.map(String),
              rows: table.rows
                .filter(Array.isArray)
                .map((r) => (r as unknown[]).map(String)),
            }
          : null,
    },
    certainty,
    priority,
    text_source: raw.text_source === "template" ? "template" : "llm",
    // Only an explicit true counts as verified.
    verified_numbers: raw.verified_numbers === true,
    known_case: CASES.find((c) => c === raw.known_case) ?? null,
    hypothesis: str(raw.hypothesis) ?? "",
    alternatives: strList(raw.alternatives),
    // The API sends a list; a lone string is tolerated and wrapped.
    limitations: Array.isArray(raw.limitations)
      ? strList(raw.limitations)
      : str(raw.limitations)
        ? [str(raw.limitations)!]
        : [],
    support_level:
      (["observable", "indirecta", "calibracion_pendiente"] as const).find(
        (v) => v === raw.support_level,
      ) ?? "calibracion_pendiente",
    owner_suggested: str(raw.owner_suggested) ?? "",
    verification_method: str(raw.verification_method) ?? "",
    novelty:
      (["nuevo", "actualizado", "repetido"] as const).find(
        (v) => v === raw.novelty,
      ) ?? "nuevo",
    result_ids: strList(raw.result_ids),
    origin: raw.origin === "historical" ? "historical" : "agent",
    state: DSTATES.find((v) => v === raw.state) ?? "proposed",
    revision: Math.max(1, Math.trunc(num(raw.revision) ?? 1)),
    feedback: parseFeedback(raw.feedback),
    created_at: str(raw.created_at) ?? "",
  };
}

const VERDICTS: FeedbackVerdict[] = [
  "approve",
  "modify",
  "request_evidence",
  "dismiss",
  "learned",
];
function parseFeedback(raw: unknown): Discovery["feedback"] {
  if (!isObj(raw)) return null;
  const verdict = VERDICTS.find((v) => v === raw.verdict);
  return verdict
    ? { verdict, reason: str(raw.reason) ?? "", at: str(raw.at) ?? "" }
    : null;
}

function parseGate(raw: unknown): Gate | null {
  if (!isObj(raw) || !Array.isArray(raw.checks)) return null;
  const checks = raw.checks.flatMap((c) => {
    if (!isObj(c)) return [];
    const name = str(c.name);
    return name
      ? [{ name, passed: c.passed === true, detail: str(c.detail) ?? "" }]
      : [];
  });
  return {
    passed: raw.passed === true,
    checks,
    failed: strList(raw.failed),
    q_value: num(raw.q_value),
  };
}

/** Returns null when the body is not a discoveries response at all. */
export function parseFeed(raw: unknown): DiscoveryFeed | null {
  if (!isObj(raw) || !Array.isArray(raw.items)) return null;
  const items = raw.items.flatMap((i) => {
    const d = parseDiscovery(i);
    return d ? [d] : [];
  });
  return { status: parseStatus(raw.status), items };
}

/** Revision history from the dossier: text lives in `item`, who/when/gate on the revision. */
export function parseRevisions(raw: unknown): Revision[] {
  const list = isObj(raw) && Array.isArray(raw.revisions) ? raw.revisions : [];
  return list.flatMap((r) => {
    if (!isObj(r)) return [];
    const revision = num(r.revision);
    if (revision === null) return [];
    const item = isObj(r.item) ? r.item : {};
    return [
      {
        revision,
        at: str(r.created_at) ?? "",
        author: str(r.author) ?? "agent",
        text_source:
          r.text_source === "llm" || r.text_source === "template"
            ? r.text_source
            : null,
        summary: str(item.summary) ?? "",
        recommended_decision: str(item.recommended_decision) ?? "",
        gate: parseGate(r.gate),
      },
    ];
  });
}

/** The dossier: `item` is the current supported finding (null once the data no longer supports
    it, then the latest revision stands in for it); `revisions` carries the history and the gate. */
export function parseDossier(
  raw: unknown,
): { discovery: Discovery; revisions: Revision[] } | null {
  if (!isObj(raw)) return null;
  const revs = Array.isArray(raw.revisions) ? raw.revisions : [];
  const last = revs[revs.length - 1];
  const base = isObj(raw.item)
    ? raw.item
    : isObj(last) && isObj(last.item)
      ? last.item
      : null;
  if (!base) return null;
  const merged = isObj(raw.item)
    ? base
    : {
        ...base,
        state: raw.state,
        origin: raw.origin,
        revision: isObj(last) ? last.revision : 1,
      };
  const d = parseDiscovery(merged);
  return d ? { discovery: d, revisions: parseRevisions(raw) } : null;
}

/* ---------- run status (POST /discoveries/runs, GET /discoveries/runs/{id}) ---------- */

export interface RunSummary {
  tested: number;
  passed: number;
  rejected: number;
}
export interface RunInfo {
  state: AgentStatus["state"];
  message: string | null;
  summary: RunSummary | null;
}
export const runIsDone = (s: AgentStatus["state"]): boolean =>
  s === "completed" ||
  s === "no_findings" ||
  s === "failed" ||
  s === "disabled";
export function parseRun(raw: unknown): RunInfo {
  const r = isObj(raw) ? raw : {};
  const state = STATES.find((x) => x === (r.state ?? r.status)) ?? "pending";
  const hyps = Array.isArray(r.hypotheses) ? r.hypotheses.filter(isObj) : [];
  const stats = isObj(r.stats) ? r.stats : {};
  let summary: RunSummary | null = null;
  if (hyps.length > 0) {
    const passed = hyps.filter((h) => h.passed === true).length;
    summary = { tested: hyps.length, passed, rejected: hyps.length - passed };
  } else if (num(stats.hypotheses_tested) !== null) {
    const tested = num(stats.hypotheses_tested)!;
    const passed = num(stats.supported) ?? 0;
    summary = { tested, passed, rejected: Math.max(0, tested - passed) };
  }
  return { state, message: str(r.message), summary };
}
/** One line after a run: "Hipótesis probadas: 12 · pasaron la compuerta: 3 · rechazadas: 9". */
export const runSummaryLine = (s: RunSummary): string =>
  `Hipótesis probadas: ${s.tested} · pasaron la compuerta: ${s.passed} · rechazadas: ${s.rejected}`;

/** Body of the 202 from POST /discoveries/runs. */
export interface RunStart {
  run_id: string;
  skipped: boolean;
  message: string | null;
}
export function parseRunStart(raw: unknown): RunStart | null {
  const id = isObj(raw) ? str(raw.run_id) : null;
  return id && isObj(raw)
    ? { run_id: id, skipped: raw.skipped === true, message: str(raw.message) }
    : null;
}

export const NO_FINDINGS_TEXT =
  "No se encontraron nuevos descubrimientos suficientemente respaldados en este periodo";

export const SUPPORT_LABEL: Record<SupportLevel, string> = {
  observable: "Observable",
  indirecta: "Indirecta",
  calibracion_pendiente: "Calibración pendiente",
};
export const NOVELTY_LABEL: Record<Novelty, string> = {
  nuevo: "Nuevo",
  actualizado: "Actualizado",
  repetido: "Repetido",
};
export const ORIGIN_LABEL: Record<Discovery["origin"], string> = {
  agent: "Del agente",
  historical: "Histórico",
};

/* ---------- display mapping ---------- */

const nf = (v: number): string => {
  const a = Math.abs(v);
  const digits = a >= 100 ? 0 : a >= 10 ? 1 : 2;
  return new Intl.NumberFormat("es-PE", { maximumFractionDigits: digits })
    .format(v)
    .replace("-", "−");
};

/** "12,4 kt/mes" style: the value and the unit exactly as the API sends them. */
export function formatValue(value: number, unit: string): string {
  if (!unit) return nf(value);
  return unit === "%" ? `${nf(value)} %` : `${nf(value)} ${unit}`;
}

const decimalsOf = (v: number): number => {
  const t = Math.abs(v).toFixed(2).replace(/0+$/, "");
  return t.endsWith(".") ? 0 : t.length - t.indexOf(".") - 1;
};
const fixed = (v: number, d: number): string =>
  new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  })
    .format(v)
    .replace("-", "−");

/** "≈ 12.4 kt/mes, rango 8.1–16.0": the range only when both bounds are present.
    Value and bounds share the same number of decimals so they read as one scale. */
export function formatImpact(i: Discovery["impact"]): string {
  const hasCi = i.ci_low !== null && i.ci_high !== null;
  // Trips and tonnes are counts: never show fractions of them.
  const whole = i.unit === "viajes" || i.unit === "t/mes";
  const d = whole
    ? 0
    : Math.max(
        decimalsOf(i.value),
        hasCi ? decimalsOf(i.ci_low!) : 0,
        hasCi ? decimalsOf(i.ci_high!) : 0,
      );
  const unit = i.unit ? (i.unit === "%" ? " %" : ` ${i.unit}`) : "";
  const base = `≈ ${fixed(i.value, d)}${unit}`;
  return hasCi
    ? `${base}, rango ${fixed(i.ci_low!, d)}–${fixed(i.ci_high!, d)}`
    : base;
}

/** Headline split for a big-number tile: "≈ 189,519" + "t/mes". Same rounding as formatImpact. */
export function impactHeadline(i: Discovery["impact"]): {
  value: string;
  unit: string;
} {
  const whole = i.unit === "viajes" || i.unit === "t/mes";
  return {
    value: `≈ ${fixed(i.value, whole ? 0 : decimalsOf(i.value))}`,
    unit: i.unit,
  };
}

/** First clause of a recommendation, for a one-line "Qué hacer". The full text stays in the dossier. */
export function firstAction(text: string): string {
  const head = text.split(/[:.;](?=\s|$)/)[0]?.trim() ?? "";
  return head ? `${head}.` : text;
}

/** What follows the first clause, capitalised: the "how" under the one-line action. */
export function restOfAction(text: string): string {
  const m = /[:.;](?=\s|$)/.exec(text);
  if (!m) return "";
  const rest = text.slice(m.index + 1).trim();
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : "";
}

export const CERTAINTY_LEVEL: Record<DiscoveryCertainty, 1 | 2 | 3> = {
  alta: 3,
  media: 2,
  baja: 1,
};
export const SEVERITY_LEVEL: Record<DiscoveryPriority, 1 | 2 | 3 | 4> = {
  critica: 4,
  alta: 3,
  media: 2,
  baja: 1,
};

/** Notes about how the text was produced; verified is claimed only when the API says so. */
export function textNotes(
  d: Pick<Discovery, "text_source" | "verified_numbers">,
): string[] {
  const notes: string[] = [];
  if (d.text_source === "template") notes.push("Redacción automática (sin IA)");
  if (!d.verified_numbers) notes.push("Cifras del texto sin verificar");
  return notes;
}

/** Id of the built-in case this finding already belongs to, or null. */
export function knownCaseId(
  d: Pick<Discovery, "known_case">,
  exists: (id: string) => boolean,
): string | null {
  return d.known_case && exists(d.known_case) ? d.known_case : null;
}

/** "hace 12 min", "hace 3 h", "hace 2 d"; empty when the date is unusable. */
export function relativeEs(iso: string | null, now: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60_000));
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  if (min < 60 * 24) return `hace ${Math.round(min / 60)} h`;
  return `hace ${Math.round(min / 1440)} d`;
}

/** The one muted line under the page title. */
export function statusLine(s: AgentStatus, now: number): string {
  if (s.state === "disabled")
    return "El agente está desactivado en el servidor.";
  if (s.state === "pending") return "Hay un análisis en cola.";
  if (s.state === "running")
    return "El agente está analizando tus datos ahora.";
  if (s.state === "failed")
    return `El último análisis falló${s.message ? `: ${s.message}` : "."}`;
  const parts: string[] = [];
  const ago = relativeEs(s.last_run, now);
  parts.push(ago ? `Último análisis ${ago}` : "Aún sin análisis");
  if (s.candidates_scanned > 0)
    parts.push(
      `${s.candidates_scanned} ${s.candidates_scanned === 1 ? "patrón revisado" : "patrones revisados"}`,
    );
  if (s.llm === "off") parts.push("IA desactivada: redacción automática");
  else if (s.model) parts.push(`modelo ${s.model}`);
  return parts.join(" · ");
}

/* ---------- local verdicts ---------- */

/** Tab a finding belongs to. review = the human asked for changes/evidence and the agent is working on it. */
export type FeedStatus = "new" | "review" | "approved" | "dismissed";
export type LocalAction =
  "approved" | "dismissed" | "modification_requested" | "evidence_requested";

export interface DiscoveryRecord {
  /** Snapshot of the finding at the moment the human acted on it. */
  discovery: Discovery;
  status: LocalAction;
  role: string;
  /** Written justification (dismissal, change request, evidence request). */
  reason?: string;
  /** Optional edited proposal sent with "Pedir cambios". */
  editedProposal?: string;
  /** Revision the human acted on. */
  revision: number;
  at: string;
  /** Set when the learning phase of the resulting decision closes. */
  learned?: { outcome: string; at: string };
}
export interface DiscoveryStore {
  records: Record<string, DiscoveryRecord>;
}

export const emptyDiscoveryStore = (): DiscoveryStore => ({ records: {} });

const ACTIONS: LocalAction[] = [
  "approved",
  "dismissed",
  "modification_requested",
  "evidence_requested",
];

export function validDiscoveryStore(x: unknown): DiscoveryStore | null {
  if (!isObj(x) || !isObj(x.records)) return null;
  const records: Record<string, DiscoveryRecord> = {};
  for (const [id, r] of Object.entries(x.records)) {
    if (!isObj(r)) continue;
    const d = parseDiscovery(r.discovery);
    const status = ACTIONS.find((a) => a === r.status);
    if (!d || !status) continue;
    records[id] = {
      discovery: d,
      status,
      role: str(r.role) ?? "",
      reason: str(r.reason) ?? undefined,
      editedProposal: str(r.editedProposal) ?? undefined,
      revision: num(r.revision) ?? d.revision,
      at: str(r.at) ?? "",
      learned: isObj(r.learned)
        ? { outcome: str(r.learned.outcome) ?? "", at: str(r.learned.at) ?? "" }
        : undefined,
    };
  }
  return { records };
}

const isRequest = (a: LocalAction) =>
  a === "modification_requested" || a === "evidence_requested";

/** A request is "open" until the server shows a newer revision of the proposal. */
export function requestIsOpen(r: DiscoveryRecord, current: Discovery): boolean {
  return isRequest(r.status) && current.revision <= r.revision;
}

/** Local verdict wins (an answered request no longer counts); otherwise the server state. */
export function statusOf(d: Discovery, store: DiscoveryStore): FeedStatus {
  const local = store.records[d.id];
  if (local) {
    if (local.status === "approved") return "approved";
    if (local.status === "dismissed") return "dismissed";
    if (requestIsOpen(local, d)) return "review";
    return d.state === "approved" || d.state === "learned"
      ? "approved"
      : d.state === "dismissed"
        ? "dismissed"
        : "new";
  }
  switch (d.state) {
    case "approved":
    case "learned":
      return "approved";
    case "dismissed":
      return "dismissed";
    case "modification_requested":
    case "evidence_requested":
      return "review";
    default:
      return "new";
  }
}

/** Feed items plus local records the server no longer lists (kept by their snapshot). */
export function mergeFeed(
  items: Discovery[],
  store: DiscoveryStore,
): Discovery[] {
  const ids = new Set(items.map((i) => i.id));
  const extra = Object.values(store.records)
    .map((r) => r.discovery)
    .filter((d) => !ids.has(d.id));
  return [...items, ...extra];
}

export function countByStatus(
  items: Discovery[],
  store: DiscoveryStore,
): Record<FeedStatus, number> {
  const out: Record<FeedStatus, number> = {
    new: 0,
    review: 0,
    approved: 0,
    dismissed: 0,
  };
  for (const d of items) out[statusOf(d, store)]++;
  return out;
}

/** Records one human action. Final verdicts (approved/dismissed) are never overwritten;
    a request is replaced only once the agent has produced a newer revision. */
export function recordAction(
  store: DiscoveryStore,
  d: Discovery,
  action: LocalAction,
  role: string,
  at: string,
  extra: { reason?: string; editedProposal?: string; force?: boolean } = {},
): DiscoveryStore {
  const prev = store.records[d.id];
  if (!extra.force) {
    if (prev && (prev.status === "approved" || prev.status === "dismissed"))
      return store;
    if (prev && requestIsOpen(prev, d)) return store;
  }
  const rec: DiscoveryRecord = {
    discovery: d,
    status: action,
    role,
    reason: extra.reason?.trim() || undefined,
    editedProposal: extra.editedProposal?.trim() || undefined,
    revision: d.revision,
    at,
  };
  return { records: { ...store.records, [d.id]: rec } };
}

export function markLearned(
  store: DiscoveryStore,
  id: string,
  outcome: string,
  at: string,
): DiscoveryStore {
  const r = store.records[id];
  if (!r || r.status !== "approved") return store;
  return {
    records: { ...store.records, [id]: { ...r, learned: { outcome, at } } },
  };
}

/* ---------- body of the feedback POST ---------- */

/** Indicators the server verifier accepts (VerifyKpi in the API). */
export const VERIFIER_KPIS = [
  "register_gap_pct",
  "relevo_return_min",
  "pct_over_120",
  "hygiene_share_pct",
] as const;
export interface FeedbackOutcome {
  kpi: string;
  base_start: string;
  base_end: string;
  new_start: string;
  new_end: string;
}
export interface FeedbackBody {
  verdict: FeedbackVerdict;
  reason: string;
  role: string;
  edited_proposal?: string;
  outcome?: FeedbackOutcome;
}
export function feedbackBody(
  verdict: FeedbackVerdict,
  reason: string,
  role: string,
  extra: { edited_proposal?: string; outcome?: FeedbackOutcome } = {},
): FeedbackBody {
  const body: FeedbackBody = { verdict, reason: reason.trim(), role };
  if (extra.edited_proposal?.trim())
    body.edited_proposal = extra.edited_proposal.trim();
  if (extra.outcome) body.outcome = extra.outcome;
  return body;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The server-side outcome for "learned", taken from a saved before/after comparison of the
    Medir phase. Null unless the indicator is one the server verifier accepts and the four
    dates are present: without it "learned" must NOT be sent. */
export function outcomeFromComparison(
  c:
    | {
        metric: string;
        base: { from: string; to: string };
        next: { from: string; to: string };
      }
    | null
    | undefined,
): FeedbackOutcome | null {
  if (!c || !(VERIFIER_KPIS as readonly string[]).includes(c.metric))
    return null;
  const o = {
    kpi: c.metric,
    base_start: c.base.from,
    base_end: c.base.to,
    new_start: c.next.from,
    new_end: c.next.to,
  };
  return [o.base_start, o.base_end, o.new_start, o.new_end].every((d) =>
    ISO_DAY.test(d),
  )
    ? o
    : null;
}

/** Outcome stored locally with the learning: the verifier's verdict, or "sin verificar" when there is none. */
export const UNVERIFIED = "sin verificar";
export const learnedOutcome = (
  verifierVerdict: string | null | undefined,
): string =>
  verifierVerdict && verifierVerdict.trim()
    ? verifierVerdict.trim()
    : UNVERIFIED;

/** One Spanish line for a refused or failed write (guard: 403, snapshot: 405, agent off: 409). */
export function writeErrorMessage(status: number | null, detail = ""): string {
  if (status === null)
    return "No se pudo contactar al servidor; tu decisión quedó guardada solo en este navegador.";
  if (status === 405)
    return "El servidor está en modo foto fija: no acepta cambios.";
  if (status === 403)
    return "El servidor no aceptó este navegador (revisa el origen permitido y el token local).";
  if (status === 409 && /desactivado/i.test(detail))
    return "El agente está desactivado en el servidor.";
  if (status === 409 || status === 422)
    return detail || `El servidor rechazó la solicitud (${status}).`;
  if (status === 404) return "El servidor no conoce este descubrimiento.";
  return `El servidor respondió con un error (${status}).`;
}

/* ---------- decision log copy ---------- */

export type LogOutcome =
  | "aprobada"
  | "modificada"
  | "descartada"
  | "postergada"
  | "rechazada"
  | "con cambios solicitados"
  | "con más evidencia solicitada";
/** "Propuesta por el agente (rev 2), aprobada por Gerente de operaciones". */
export const agentLogWhat = (
  revision: number,
  outcome: LogOutcome,
  roleName: string,
): string =>
  `Propuesta por el agente (rev ${revision}), ${outcome} por ${roleName}`;

const VERDICT_WORD = {
  aprobar: "aprobada",
  postergar: "postergada",
  rechazar: "rechazada",
} as const;
/** Outcome word of a registered decision; an approved but edited proposal counts as "modificada". */
export function decisionOutcome(
  verdict: keyof typeof VERDICT_WORD,
  edited: boolean,
): LogOutcome {
  return verdict === "aprobar" && edited ? "modificada" : VERDICT_WORD[verdict];
}
/** True when the human changed the agent's proposal (whitespace-insensitive). */
export const wasEdited = (proposal: string, final: string): boolean =>
  proposal.trim().replace(/\s+/g, " ") !== final.trim().replace(/\s+/g, " ");

/** Loop key for a discovery-based decision: the discovery id itself. */
export const isDiscoveryId = (id: string): boolean => /^disc-/.test(id);

/** Seed text for the Decidir phase: what the agent proposed, editable by the human. */
export function decisionSeed(
  d: Pick<Discovery, "recommended_decision" | "draft_justification">,
): {
  statement: string;
  justification: string;
} {
  return {
    statement: d.recommended_decision,
    justification: d.draft_justification,
  };
}
