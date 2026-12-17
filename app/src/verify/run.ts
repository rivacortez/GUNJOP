/* One job on a ciclos CSV: KPIs for a period, or a before/after comparison.
   Used by the worker and, if workers are unavailable, on the main thread. */
import type { KpiResult } from "../data";
import { compare, splitAt, type Comparison, type MetricId } from "./compare";
import { kpis, parseCsv, period, toRows, weekly } from "./kpis";

export type Job =
  | { kind: "kpis"; text: string; name: string }
  | {
      kind: "compare";
      text: string;
      name: string;
      cutoff: string;
      metric: MetricId;
    };

export function run(job: Job): Omit<KpiResult, "catalogue"> | Comparison {
  const rows = toRows(parseCsv(job.text));
  if (!rows.length)
    throw new Error("No se encontraron ciclos con hora de llegada al carguío.");
  if (job.kind === "compare") {
    const [before, after] = splitAt(rows, job.cutoff);
    return compare(before, after, job.metric);
  }
  return {
    schema: "brecha.kpis.v1",
    label: job.name,
    source: "browser",
    period: period(rows),
    overall: kpis(rows),
    weekly: weekly(rows),
  };
}

