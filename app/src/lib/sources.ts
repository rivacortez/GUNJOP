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

export const SOURCES: Record<
  SourceKey,
  { label: string; script: string; file: string }
> = {
  impact: {
    label: "Impacto total del registro",
    script: "analysis/01_register_and_impact.py",
    file: "app/src/data/app-data.json → impact_total",
  },
  week: {
    label: "Impacto por semana",
    script: "analysis/01_register_and_impact.py",
    file: "app/src/data/app-data.json → impact_by_week",
  },
  dest: {
    label: "Impacto por tipo de destino",
    script: "analysis/01_register_and_impact.py",
    file: "app/src/data/app-data.json → impact_by_destination_type",
  },
  origin: {
    label: "Impacto por origen",
    script: "analysis/01_register_and_impact.py",
    file: "app/src/data/app-data.json → impact_by_origin",
  },
  deciles: {
    label: "Registro frente a carga real, por deciles",
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "app/src/data/app-data.json → register_vs_real_deciles",
  },
  fuel: {
    label: "Combustible frente a carga útil",
    script: "analysis/02_fuel_time_speed.py",
    file: "app/src/data/app-data.json → fuel_vs_payload",
  },
  shift: {
    label: "Pérdida en el cambio de guardia",
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "app/src/data/app-data.json → shift_change_loss · shift_change_phases",
  },
  cycleHour: {
    label: "Tiempo de ciclo por hora",
    script: "analysis/02_fuel_time_speed.py",
    file: "app/src/data/app-data.json → cycle_time_by_hour",
  },
  quality: {
    label: "Calidad de datos de los ciclos",
    script: "analysis/03_shift_change_quality_ranking.py",
    file: "app/src/data/app-data.json → data_quality_cycles",
  },
  telemetry: {
    label: "Calidad de la telemetría",
    script:
      "sql/03_telemetry_quality.sql + analysis/03_shift_change_quality_ranking.py",
    file: "app/src/data/app-data.json → telemetry_quality",
  },
  baseline: {
    label: "Línea base de indicadores",
    script: "analysis/verify.py --csv (línea base)",
    file: "app/src/data/kpis_baseline.json",
  },
  demo: {
    label: "Demostración con datos históricos",
    script:
      "app/scripts/build_demo.mts (mismo código que el verificador; gemelo: analysis/verify.py --compare-cutoff)",
    file: "app/src/data/demo_loop.json",
  },
  simulator: {
    label: "Simulador del cambio de guardia",
    script:
      "analysis/03_shift_change_quality_ranking.py (techo) + cálculo lineal en la app",
    file: "app/src/data/app-data.json → shift_change_loss",
  },
  findings: {
    label: "Hallazgos del análisis",
    script: "analysis/build_app_data.py · analysis/01–03_*.py",
    file: "app/src/data/app-data.json (todas las secciones)",
  },
  catalogue: {
    label: "Catálogo de indicadores",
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

/** Short human name of a source. */
export const sourceLabel = (k: SourceKey): string => SOURCES[k].label;
