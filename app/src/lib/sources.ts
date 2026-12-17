import type { CaseId } from "../domain/cases";
/* Traceability: every number in the app names the script that produced it and the
   published file and key that holds it ("¿De dónde sale?"). Paths are relative to the
   repository root; the derived CSVs are not published, so the cited file is
   app/src/data/app-data.json plus its section key. */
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
    file: "app/src/data/app-data.json → impact_total",
  },
  week: {
    script: "analysis/01_register_and_impact.py",
    file: "app/src/data/app-data.json → impact_by_week",
  },
  dest: {
    script: "analysis/01_register_and_impact.py",
    file: "app/src/data/app-data.json → impact_by_destination_type",
  },
  origin: {
    script: "analysis/01_register_and_impact.py",
    file: "app/src/data/app-data.json → impact_by_origin",
  },
  deciles: {
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "app/src/data/app-data.json → register_vs_real_deciles",
  },
  fuel: {
    script: "analysis/02_fuel_time_speed.py",
    file: "app/src/data/app-data.json → fuel_vs_payload",
  },
  shift: {
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "app/src/data/app-data.json → shift_change_loss · shift_change_phases",
  },
  cycleHour: {
    script: "analysis/02_fuel_time_speed.py",
    file: "app/src/data/app-data.json → cycle_time_by_hour",
  },
  quality: {
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "app/src/data/app-data.json → data_quality_cycles",
  },
  telemetry: {
    script:
      "sql/03_telemetry_quality.sql + analysis/03_shift_change_quality_ranking.py",
    file: "app/src/data/app-data.json → telemetry_quality",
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
    file: "app/src/data/app-data.json → shift_change_loss",
  },
  findings: {
    script: "analysis/build_app_data.py · analysis/01–03_*.py",
    file: "app/src/data/app-data.json (todas las secciones)",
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
