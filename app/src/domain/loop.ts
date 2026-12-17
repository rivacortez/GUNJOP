/* Closed loop per decision: Descubrir → Demostrar → Decidir → Intervenir → Medir →
   Aprender (and back to Descubrir), plus a decision log (who, what, why, when).
   Persisted through repo/ (localStorage by default); JSON export/import to share. */
import { useCallback, useSyncExternalStore } from "react";
import { repository } from "../repo";
import type { Comparison } from "../verify/compare";
import type { RoleId } from "./roles";

export type StageId =
  | "descubrimiento"
  | "demostracion"
  | "decision"
  | "intervencion"
  | "medicion"
  | "aprendizaje";
export const STAGES: { id: StageId; label: string; short: string }[] = [
  { id: "descubrimiento", label: "Descubrimiento", short: "Descubrir" },
  { id: "demostracion", label: "Demostración", short: "Demostrar" },
  { id: "decision", label: "Decisión", short: "Decidir" },
  { id: "intervencion", label: "Intervención", short: "Intervenir" },
  { id: "medicion", label: "Medición", short: "Medir" },
  { id: "aprendizaje", label: "Aprendizaje", short: "Aprender" },
];

export type DecisionVerdict = "aprobar" | "postergar" | "rechazar";
export const DECISION_LABEL: Record<DecisionVerdict, string> = {
  aprobar: "Aprobada",
  postergar: "Postergada",
  rechazar: "Rechazada",
};
export type LearningVerdict = "mantener" | "modificar" | "descartar";
export const LEARNING_LABEL: Record<LearningVerdict, string> = {
  mantener: "Mantener la intervención",
  modificar: "Modificar la intervención",
  descartar: "Descartar la intervención",
};

export interface LoopState {
  decision?: {
    verdict: DecisionVerdict;
    /** Discovery-based decisions: the (edited) decision text proposed by the agent. */
    statement?: string;
    justification: string;
    role: RoleId;
    date: string;
  };
  intervention?: { procedure: string; owner: RoleId; from: string; to: string };
  measurement?: { comparison: Comparison; source: string; date: string };
  /** Discovery-based decisions have no CSV comparison: a written measurement note instead. */
  note?: { text: string; role: RoleId; date: string };
  learning?: {
    verdict: LearningVerdict;
    rationale: string;
    role: RoleId;
    date: string;
  };
}
export interface LogEntry {
  id: string;
  /** Built-in case id, or the id of a discovery ("disc-…") turned into a decision. */
  caseId: string;
  stage: StageId;
  role: RoleId;
  what: string;
  why: string;
  when: string;
}
export interface LoopStore {
  loops: Partial<Record<string, LoopState>>;
  log: LogEntry[];
}

const empty = (): LoopStore => ({ loops: {}, log: [] });
function valid(x: unknown): LoopStore | null {
  if (typeof x !== "object" || x === null) return null;
  const p = x as Partial<LoopStore>;
  return { loops: p.loops ?? {}, log: Array.isArray(p.log) ? p.log : [] };
}

// Persistence goes through the repository (browser localStorage only; no write API).
let current: LoopStore = valid(repository.peek?.("loop")) ?? empty();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
function reload() {
  repository
    .load("loop")
    .then((v) => {
      const ok = valid(v);
      if (ok) {
        current = ok;
        notify();
      }
    })
    .catch(() => {
      /* backend unreachable: keep what we have */
    });
}
// Always read once at start: instant for localStorage, the server in API mode
// (peek above already gave the last local copy for the first render).
reload();
function commit(next: LoopStore) {
  current = next;
  repository.save("loop", next).catch(() => {
    /* save failed: the value stays in memory for this session */
  });
  notify();
}
function subscribe(l: () => void) {
  listeners.add(l);
  const off = repository.watch("loop", reload);
  return () => {
    listeners.delete(l);
    off();
  };
}

/** The first stage that still needs work; Descubrimiento and Demostración are done by Brecha. */
export function currentStage(s: LoopState | undefined): StageId {
  if (!s?.decision) return "decision";
  if (s.decision.verdict !== "aprobar") return "decision";
  if (!s.intervention) return "intervencion";
  if (!s.measurement) return "medicion";
  if (!s.learning) return "aprendizaje";
  return "aprendizaje";
}
export function stageDone(s: LoopState | undefined, id: StageId): boolean {
  switch (id) {
    case "descubrimiento":
    case "demostracion":
      return true;
    case "decision":
      return !!s?.decision;
    case "intervencion":
      return !!s?.intervention;
    case "medicion":
      return !!s?.measurement;
    case "aprendizaje":
      return !!s?.learning;
  }
}

export function useLoop() {
  const store = useSyncExternalStore(subscribe, () => current);
  const log = useCallback((e: Omit<LogEntry, "id" | "when">) => {
    const entry: LogEntry = {
      ...e,
      id: `log-${Date.now().toString(36)}-${current.log.length}`,
      when: new Date().toISOString(),
    };
    return entry;
  }, []);
  const setStage = useCallback(
    <K extends keyof LoopState>(
      caseId: string,
      key: K,
      value: LoopState[K],
      entry: Omit<LogEntry, "id" | "when" | "caseId">,
    ) => {
      const prev = current.loops[caseId] ?? {};
      commit({
        loops: { ...current.loops, [caseId]: { ...prev, [key]: value } },
        log: [...current.log, log({ ...entry, caseId })],
      });
    },
    [log],
  );
  /** Start a new round of the loop: keep the log, clear the stages. */
  const restart = useCallback(
    (caseId: string, role: RoleId, why: string) => {
      const loops = { ...current.loops };
      delete loops[caseId];
      commit({
        loops,
        log: [
          ...current.log,
          log({
            caseId,
            stage: "descubrimiento",
            role,
            what: "Nueva vuelta del ciclo",
            why,
          }),
        ],
      });
    },
    [log],
  );
  /** Log-only entry (no stage change), e.g. a dismissed discovery. */
  const addLog = useCallback(
    (caseId: string, entry: Omit<LogEntry, "id" | "when" | "caseId">) =>
      commit({ loops: current.loops, log: [...current.log, log({ ...entry, caseId })] }),
    [log],
  );
  const replaceAll = useCallback((next: LoopStore) => commit(next), []);
  const clear = useCallback(() => commit(empty()), []);
  return {
    loops: store.loops,
    log: store.log,
    setStage,
    restart,
    addLog,
    replaceAll,
    clear,
  };
}

export function exportLoop(): string {
  return JSON.stringify(
    {
      schema: "brecha.loop.v1",
      exported: new Date().toISOString(),
      ...current,
    },
    null,
    2,
  );
}
export function parseLoop(text: string): LoopStore {
  const p = JSON.parse(text) as Partial<LoopStore> & { schema?: string };
  if (
    p.schema !== "brecha.loop.v1" ||
    typeof p.loops !== "object" ||
    !Array.isArray(p.log)
  )
    throw new Error(
      "El archivo no es una bitácora de Brecha (schema brecha.loop.v1).",
    );
  return { loops: p.loops ?? {}, log: p.log };
}
