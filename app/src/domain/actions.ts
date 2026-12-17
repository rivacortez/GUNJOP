/* Action center store: tasks per case, persisted through repo/ (localStorage by default). */
import { useCallback, useSyncExternalStore } from "react";
import { catalogue, type KpiId } from "../data";
import { repository } from "../repo";
import { CASES, type CaseId } from "./cases";
import type { RoleId } from "./roles";

export type ActionState = "pendiente" | "en_curso" | "hecho" | "verificado";
export const STATES: { id: ActionState; label: string }[] = [
  { id: "pendiente", label: "Pendiente" },
  { id: "en_curso", label: "En curso" },
  { id: "hecho", label: "Hecho" },
  { id: "verificado", label: "Verificado" },
];
export const stateLabel = (s: ActionState): string =>
  STATES.find((x) => x.id === s)?.label ?? s;

export interface Action {
  id: string;
  caseId: CaseId;
  title: string;
  owner: RoleId;
  ownerLabel: string;
  state: ActionState;
  due: string;
  notes: string;
  kpi?: KpiId;
  check?: string;
  origin: "sugerida" | "manual";
}

/** "Indicador" shown next to an action: a catalogued KPI or, when none applies,
    the plan's completion check. Looked up in the plan too, so actions saved
    before a check existed still show it. */
export function indicatorText(a: Action): string {
  if (a.kpi) return catalogue[a.kpi].label;
  const check =
    a.check ??
    CASES.flatMap((c) => c.plan).find((p) => p.id === a.id)?.check;
  return check ?? "sin indicador definido";
}


export function seedActions(): Action[] {
  return CASES.flatMap((c) =>
    c.plan.map((p) => ({
      id: p.id,
      caseId: c.id,
      title: p.title,
      owner: p.owner,
      ownerLabel: p.ownerLabel,
      state: "pendiente" as const,
      due: "",
      notes: "",
      kpi: p.kpi,
      check: p.check,
      origin: "sugerida" as const,
    })),
  );
}

function isAction(x: unknown): x is Action {
  if (typeof x !== "object" || x === null) return false;
  const a = x as Record<string, unknown>;
  return (
    typeof a.id === "string" &&
    typeof a.title === "string" &&
    typeof a.caseId === "string" &&
    typeof a.state === "string"
  );
}

function valid(x: unknown): Action[] | null {
  return Array.isArray(x) && x.every(isAction) ? x : null;
}

// Persistence goes through the repository (browser localStorage only; no write API).
let current: Action[] = valid(repository.peek?.("actions")) ?? seedActions();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function reload() {
  repository
    .load("actions")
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

function commit(next: Action[]) {
  current = next;
  repository.save("actions", next).catch(() => {
    /* save failed: the value stays in memory for this session */
  });
  notify();
}

function subscribe(l: () => void) {
  listeners.add(l);
  const off = repository.watch("actions", reload);
  return () => {
    listeners.delete(l);
    off();
  };
}

export function useActions() {
  const actions = useSyncExternalStore(subscribe, () => current);
  const update = useCallback((id: string, patch: Partial<Action>) => {
    commit(current.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  }, []);
  const add = useCallback((a: Omit<Action, "id" | "origin">) => {
    commit([
      ...current,
      { ...a, id: `manual-${Date.now().toString(36)}`, origin: "manual" },
    ]);
  }, []);
  const remove = useCallback(
    (id: string) => commit(current.filter((a) => a.id !== id)),
    [],
  );
  const reset = useCallback(() => commit(seedActions()), []);
  const replaceAll = useCallback((next: Action[]) => commit(next), []);
  return { actions, update, add, remove, reset, replaceAll };
}

export function exportActions(actions: Action[]): string {
  return JSON.stringify(
    {
      schema: "brecha.actions.v1",
      exported: new Date().toISOString(),
      actions,
    },
    null,
    2,
  );
}

export function parseImport(text: string): Action[] {
  const parsed: unknown = JSON.parse(text);
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed as { actions?: unknown }).actions;
  if (!Array.isArray(list) || !list.every(isAction))
    throw new Error("El archivo no tiene el formato de acciones de Brecha.");
  return list;
}
