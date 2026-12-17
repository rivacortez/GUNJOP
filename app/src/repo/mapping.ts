/* Enum mapping between the domain (unchanged) and the Brecha API contract
   (api/openapi.json). Used ONLY at the repository boundary. Pure, type-only
   imports, so it runs under node --test without a bundler. */
import type { ActionState } from "../domain/actions";
import type { DecisionVerdict } from "../domain/loop";
import type { MetricId, Verdict } from "../verify/compare";

export type ApiActionState = "pendiente" | "en curso" | "hecho" | "verificado";
export type ApiDecisionStatus = "pendiente" | "aprobada" | "diferida" | "rechazada";
export type ApiVerdict =
  | "mejora significativa"
  | "empeoramiento significativo"
  | "sin diferencia significativa"
  | "datos insuficientes"
  | "condiciones no comparables";
export type ApiKpiId =
  | "register_gap_pct"
  | "unregistered_share_pct"
  | "register_tracks_scale"
  | "ore_gap_pct"
  | "relevo_return_min"
  | "relevo_lost_cycles_per_30d"
  | "pct_over_110"
  | "pct_over_120"
  | "telemetry_gap_hours_worst_truck"
  | "trucks_without_elevation"
  | "hygiene_issue_cycles";

const invert = <K extends string, V extends string>(m: Record<K, V>) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<V, K>;

const ACTION_STATE: Record<ActionState, ApiActionState> = {
  pendiente: "pendiente",
  en_curso: "en curso",
  hecho: "hecho",
  verificado: "verificado",
};
const ACTION_STATE_BACK = invert(ACTION_STATE);
export const actionStateToApi = (s: ActionState): ApiActionState =>
  ACTION_STATE[s];
export const actionStateFromApi = (s: string): ActionState =>
  ACTION_STATE_BACK[s as ApiActionState] ?? "pendiente";

const DECISION: Record<DecisionVerdict, ApiDecisionStatus> = {
  aprobar: "aprobada",
  postergar: "diferida",
  rechazar: "rechazada",
};
const DECISION_BACK = invert(DECISION);
export const decisionToApi = (d: DecisionVerdict): ApiDecisionStatus =>
  DECISION[d];
/** "pendiente" (no decision yet) maps to undefined: the domain has no such verdict. */
export const decisionFromApi = (s: string): DecisionVerdict | undefined =>
  DECISION_BACK[s as Exclude<ApiDecisionStatus, "pendiente">];

const VERDICT: Record<Verdict, ApiVerdict> = {
  mejora: "mejora significativa",
  empeora: "empeoramiento significativo",
  sin_diferencia: "sin diferencia significativa",
  insuficiente: "datos insuficientes",
  no_comparable: "condiciones no comparables",
};
const VERDICT_BACK = invert(VERDICT);
export const verdictToApi = (v: Verdict): ApiVerdict => VERDICT[v];
export const verdictFromApi = (v: string): Verdict =>
  VERDICT_BACK[v as ApiVerdict] ?? "insuficiente";

/* The API's KPI enum has no "hygiene share": the closest catalogued KPI is the
   hygiene issue count. The exact metric travels in the verification notes. */
const METRIC_KPI: Record<MetricId, ApiKpiId> = {
  register_gap_pct: "register_gap_pct",
  relevo_return_min: "relevo_return_min",
  pct_over_120: "pct_over_120",
  hygiene_share_pct: "hygiene_issue_cycles",
};
export const metricToKpi = (m: MetricId): ApiKpiId => METRIC_KPI[m];
export const metricFromKpi = (k: string, notesMetric?: string): MetricId => {
  if (notesMetric && notesMetric in METRIC_KPI) return notesMetric as MetricId;
  return k === "hygiene_issue_cycles" ? "hygiene_share_pct" : (k as MetricId);
};
