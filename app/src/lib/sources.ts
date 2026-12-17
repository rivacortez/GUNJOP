import type { CaseId } from "../domain/cases";
/* Traceability: every number in the app names the script and the derived file it
   comes from ("¿De dónde sale?"). Paths are relative to the repository root. */
export type SourceKey =
  | "impact"
  | "week"
  | "dest"
  | "origin"
  | "deciles"
  | "fuel"
  | "shift"
  | "cycleHour"
  | "quality"
  | "telemetry"
  | "baseline"
  | "demo"
  | "simulator"
  | "catalogue"
  | "findings";

export const SOURCES: Record<SourceKey, { script: string; file: string }> = {
  impact: {
    script: "analysis/01_register_and_impact.py",
    file: "data/derived/impact_total.csv",
  },
  week: {
    script: "analysis/01_register_and_impact.py",
    file: "data/derived/impact_by_week.csv",
  },
  dest: {
    script: "analysis/01_register_and_impact.py",
    file: "data/derived/impact_by_destination_type.csv",
  },
  origin: {
    script: "analysis/01_register_and_impact.py",
    file: "data/derived/impact_by_origin.csv",
  },
  deciles: {
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "data/derived/register_vs_real_deciles.csv",
  },
  fuel: {
    script: "analysis/02_fuel_time_speed.py",
    file: "data/derived/fuel_vs_payload.csv",
  },
  shift: {
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "data/derived/shift_change_loss.csv · shift_change_phases.csv",
  },
  cycleHour: {
    script: "analysis/02_fuel_time_speed.py",
    file: "data/derived/cycle_time_by_hour.csv",
  },
  quality: {
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "data/derived/data_quality_cycles.csv",
  },
  telemetry: {
    script:
      "sql/03_telemetry_quality.sql + analysis/03_shift_change_quality_ranking.py",
    file: "data/derived/telemetry_quality.csv",
  },
  baseline: {
    script: "analysis/verify.py --csv (línea base)",
    file: "app/src/data/kpis_baseline.json",
  },
  demo: {
    script:
      "app/scripts/build_demo.mts (mismo código que el verificador; gemelo: analysis/verify.py --compare-cutoff)",
    file: "app/src/data/demo_loop.json",
  },
  simulator: {
    script:
      "analysis/03_shift_change_quality_ranking.py (techo) + cálculo lineal en la app",
    file: "data/derived/shift_change_loss.csv",
  },
  findings: {
    script: "sql/01–03_*.sql · analysis/01–03_*.py",
    file: "analysis/FINDINGS.md · data/derived/*.csv",
  },
  catalogue: {
    script: "analysis/verify.py (CATALOGUE)",
    file: "app/src/data/kpis_baseline.json → catalogue",
  },
};

export const sourceText = (keys: SourceKey[]): string =>
  keys.map((k) => `${SOURCES[k].script} → ${SOURCES[k].file}`).join(" · ");

/** Sources behind each decision's numbers. */
export const CASE_SRC: Record<CaseId, SourceKey[]> = {
  registro: ["impact", "week", "dest", "deciles", "fuel"],
  relevo: ["shift", "cycleHour"],
  carga: ["impact", "origin", "fuel"],
  telemetria: ["telemetry", "quality"],
  higiene: ["quality", "baseline"],
};
