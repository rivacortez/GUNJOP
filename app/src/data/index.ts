/* Data-access module: the ONLY place that reads static datasets — publish-safe
   aggregates (analysis/build_app_data.py), baseline KPIs (analysis/verify.py) and
   the retrospective demo (app/scripts/build_demo.mts). They are bundled today, so
   the app needs no network. To serve them later from public/data or the API,
   change the imports below to fetches; pages and domain code import from here only. */
import appDataJson from "./app-data.json";
import baselineJson from "./kpis_baseline.json";
import demoJson from "./demo_loop.json";

export type Num = number;

export interface ImpactRow {
  n: Num;
  reg_t: Num;
  real_t: Num;
  gap_t: Num;
  gap_pct: Num;
  mean_reg: Num;
  mean_real: Num;
  pct_over_110: Num;
  pct_over_120: Num;
  pct_under_90: Num;
  n_over_120: Num;
}
export type ImpactWeek = ImpactRow & { iso_week: string };
export type ImpactDay = ImpactRow & { day: string };
export type ImpactDest = ImpactRow & { destination_type: string };
export type ImpactOrigin = ImpactRow & { carguio: string };
export type ImpactLoader = ImpactRow & { pala: string };
export type CrusherDay = ImpactRow & { crusher: string; day: string };

export interface AppData {
  impact_total: ImpactRow[];
  impact_by_week: ImpactWeek[];
  impact_by_day: ImpactDay[];
  impact_by_destination_type: ImpactDest[];
  impact_by_origin: ImpactOrigin[];
  impact_by_loader: ImpactLoader[];
  impact_crusher_by_day: CrusherDay[]
  impact_by_origin_loader: (ImpactRow & { origin_loader: string })[];
  register_vs_real_deciles: {
    decile_of_real: Num;
    n: Num;
    mean_real_t: Num;
    mean_register_t: Num;
  }[];
  register_drivers: {
    dimension: string;
    value: string;
    n: Num;
    mean_register: Num;
    sd_register: Num;
    corr_register_real: Num;
  }[];
  ranking_pala_register_vs_real: {
    pala: string;
    mean_real_t: Num;
    mean_register_t: Num;
    rank_by_real: Num;
    rank_by_register: Num;
  }[];
  ranking_carguio_register_vs_real: {
    carguio: string;
    mean_real_t: Num;
    mean_register_t: Num;
    rank_by_real: Num;
    rank_by_register: Num;
  }[];
  fuel_vs_payload: Record<string, Num>;
  crusher_queue_by_hour: {
    crusher: string;
    hour: Num;
    n: Num;
    mean_excess_min: Num;
    excess_truck_hours: Num;
  }[];
  loading_time_by_loader: {
    pala: string;
    n: Num;
    p10_min: Num;
    median_min: Num;
    p90_min: Num;
    truck_hours_above_p10: Num;
  }[];
  gaps_by_window: {
    window: string;
    n_gaps: Num;
    truck_hours: Num;
    engine_on_parked_hours: Num;
    fuel_units: Num;
  }[];
  cycle_time_by_hour: {
    start_hour: Num;
    n: Num;
    median_min: Num;
    mean_min: Num;
    truck_hours_above_overall_median: Num;
  }[];
  shift_change_phases: {
    group: string;
    n: Num;
    median_loading: Num;
    median_haul_loaded: Num;
    median_dump: Num;
    median_return_empty: Num;
  }[];
  shift_change_loss: Record<string, Num>;
  speed_by_leg: {
    leg: string;
    grade: string;
    n: Num;
    p50_vmax: Num;
    p90_vmax: Num;
    p99_vmax: Num;
    max_vmax: Num;
    n_vmax_ge_50: Num;
    n_vmax_ge_60: Num;
  }[];
  data_quality_cycles: Record<string, Num>;
  telemetry_quality: {
    camion: string;
    n_rows: Num;
    gaps_over_5min: Num;
    hours_in_gaps_over_5min: Num;
    counter_decreases: Num;
    counter_jumps_over_10: Num;
    negative_flow: Num;
    null_elevation: Num;
    negative_elevation: Num | null;
    speed_over_70: Num;
  }[];
}

export type KpiId =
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

export interface KpiDef {
  case: string;
  target: number;
  direction: "max" | "min";
  unit: string;
  requires: "ciclos" | "telemetria";
  label: string;
}

export type KpiValues = Partial<Record<string, number | null>>;

export interface KpiResult {
  schema: string;
  label: string;
  source: "csv" | "db" | "browser";
  period: { from: string; to: string };
  overall: KpiValues;
  weekly: (KpiValues & { week: string })[];
  telemetry_per_truck?:
    { camion: string; gap_hours: number; no_elevation: boolean }[] | null;
  catalogue: Record<KpiId, KpiDef>;
}

export const data = appDataJson as unknown as AppData;
export const baseline = baselineJson as unknown as KpiResult;
export const catalogue = baseline.catalogue;

export const total = data.impact_total[0] as ImpactRow;
export const fuel = data.fuel_vs_payload;
export const shift = data.shift_change_loss;

/* ONE definition of "retorno durante el relevo", used on every screen: median
   empty-return minutes of cycles starting at 06 h AND 18 h together (verify.py KPI
   relevo_return_min). The 06 h / 18 h split is shown only as a detail line. */
const medianReturn = (g: string) =>
  data.shift_change_phases.find((p) => p.group === g)?.median_return_empty;
export const RELEVO = {
  returnMin: baseline.overall.relevo_return_min ?? 22.8,
  normalMin: medianReturn("other") ?? 5.5,
  h06Min: medianReturn("06h") ?? 23.7,
  h18Min: medianReturn("18h") ?? 22.4,
};
export const quality = data.data_quality_cycles;

export function dest(name: string): ImpactDest | undefined {
  return data.impact_by_destination_type.find(
    (d) => d.destination_type === name,
  );
}
export function origin(name: string): ImpactOrigin | undefined {
  return data.impact_by_origin.find((d) => d.carguio === name);
}
export function phase(group: string) {
  return data.shift_change_phases.find((p) => p.group === group);
}

/** Ore = crushers + stockpiles (classification by destination name; an assumption). */
export const ore = (() => {
  const rows = data.impact_by_destination_type.filter(
    (d) =>
      d.destination_type.startsWith("CHANCADORA") ||
      d.destination_type === "STK",
  );
  const reg = rows.reduce((a, r) => a + r.reg_t, 0);
  const real = rows.reduce((a, r) => a + r.real_t, 0);
  return { reg, real, gap: real - reg, gapPct: (100 * (real - reg)) / reg };
})();

export const unregisteredShareOfReal = (100 * total.gap_t) / total.real_t;
export const PERIOD_LABEL = "15 de agosto – 15 de setiembre de 2026";
export const PERIOD_DAYS = 31;
export const N_TRUCKS = 6;

/** Retrospective demo results (raw shape; typed where it is used). */
export const demoLoop: unknown = demoJson;
