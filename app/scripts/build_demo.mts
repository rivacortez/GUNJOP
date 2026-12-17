/* Builds the retrospective check with historical data shown in the app.
   Baseline = ISO weeks W33–W35, "new period" = W36–W38. No intervention was
   documented, and the findings were discovered using the whole month, so this
   split is NOT an independent validation: it shows how the verifier works. The
   verdict is whatever the comparison returns; nothing is expected or hard-coded.
   Runs the SAME comparison code the browser runs on an uploaded CSV, and writes
   only aggregates (no rows, no names).
   Usage: node --experimental-strip-types scripts/build_demo.mts <ciclos.csv> <out.json> */
import { readFileSync, writeFileSync } from "node:fs";
import { CASE_METRIC, compare, splitAt } from "../src/verify/compare.ts";
import { parseCsv, toRows } from "../src/verify/kpis.ts";

const [csv, out] = process.argv.slice(2);
if (!csv || !out) throw new Error("usage: build_demo.mts <ciclos.csv> <out.json>");
const rows = toRows(parseCsv(readFileSync(csv, "utf8")));
const CUTOFF = "2026-08-31"; // Monday of ISO week 2026-W36
const [before, after] = splitAt(rows, CUTOFF);
const results = Object.fromEntries(Object.entries(CASE_METRIC).map(([caseId, metric]) => [caseId, compare(before, after, metric!)]));
writeFileSync(
  out,
  JSON.stringify(
    {
      schema: "brecha.demo.v1",
      cutoff: CUTOFF,
      baselineLabel: "Semanas W33–W35 (15 – 30 ago 2026)",
      nextLabel: "Semanas W36–W38 (31 ago – 14 set 2026)",
      note: "Comprobación retrospectiva con datos históricos. Los hallazgos se descubrieron usando todo el mes, por lo que esta separación no es una validación independiente; sirve para demostrar cómo funciona el verificador. No hubo intervención documentada; si aparece una diferencia, puede deberse a disponibilidad de equipos, tráfico, rutas o material.",
      results,
    },
    null,
    2,
  ) + "\n",
);
for (const [k, r] of Object.entries(results))
  console.log(k, r.metric, r.base.value?.toFixed(2), "->", r.next.value?.toFixed(2), "clusters", r.base.clusters, r.next.clusters, "ci", r.ci95?.map((v) => v.toFixed(2)), r.verdictLabel);
