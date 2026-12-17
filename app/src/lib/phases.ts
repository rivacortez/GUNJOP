/* Presentation phases (Decidir → Ejecutar → Medir) over the six domain stages, shared by
   the built-in decisions and the decisions that come from a discovery. */
import {
  DECISION_LABEL,
  stageDone,
  type LoopState,
  type StageId,
} from "../domain/loop";

export type PhaseId = "decidir" | "ejecutar" | "medir";
export const PHASES: { id: PhaseId; label: string; stages: StageId[] }[] = [
  {
    id: "decidir",
    label: "Decidir",
    stages: ["descubrimiento", "demostracion", "decision"],
  },
  { id: "ejecutar", label: "Ejecutar", stages: ["intervencion"] },
  { id: "medir", label: "Medir", stages: ["medicion", "aprendizaje"] },
];
export const STAGE_PHASE: Record<StageId, PhaseId> = {
  descubrimiento: "decidir",
  demostracion: "decidir",
  decision: "decidir",
  intervencion: "ejecutar",
  medicion: "medir",
  aprendizaje: "medir",
};

/** A phase is complete when its last stage is: an approved decision, the intervention, the closed cycle. */
export function phaseDone(loop: LoopState | undefined, id: PhaseId): boolean {
  if (id === "decidir") return loop?.decision?.verdict === "aprobar";
  if (id === "ejecutar") return stageDone(loop, "intervencion");
  return stageDone(loop, "aprendizaje");
}

/** One-line reason when a phase cannot be opened yet; null when it is available. */
export function phaseLock(loop: LoopState | undefined, id: PhaseId): string | null {
  if (id === "decidir") return null;
  if (!loop?.decision) return "Primero registra la decisión.";
  if (loop.decision.verdict !== "aprobar")
    return `La decisión está ${DECISION_LABEL[loop.decision.verdict].toLowerCase()}: apruébala para ejecutar.`;
  if (id === "medir" && !loop.intervention)
    return "Primero registra la intervención.";
  return null;
}

/** First phase that still needs work; the last one when the whole cycle is closed. */
export function firstOpenPhase(loop: LoopState | undefined): PhaseId {
  return PHASES.find((p) => !phaseDone(loop, p.id))?.id ?? "medir";
}


export function formatWhen(iso: string) {
  const t = new Date(iso);
  return Number.isNaN(t.getTime())
    ? iso
    : t.toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
}

