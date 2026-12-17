/* Browser code, run from the command line, for the Python/TypeScript parity test.
   Usage: node --experimental-strip-types scripts/compare_cli.mts <baseline.csv> <next.csv>
   Prints JSON: KPIs of each file and the comparison of every metric. */
import { readFileSync } from "node:fs";
import { METRICS, compare, type MetricId } from "../src/verify/compare.ts";
import { kpis, parseCsv, toRows, weekly } from "../src/verify/kpis.ts";

const [a, b] = process.argv.slice(2);
if (!a || !b) throw new Error("usage: compare_cli.mts <baseline.csv> <next.csv>");
const load = (p: string) => {
  const table = parseCsv(readFileSync(p, "utf8"));
  return table.length > 1 ? toRows(table) : [];
};
const base = load(a);
const next = load(b);
const out = {
  kpis: { base: kpis(base), next: kpis(next), weekly: weekly(next) },
  compare: Object.fromEntries((Object.keys(METRICS) as MetricId[]).map((m) => [m, compare(base, next, m)])),
};
process.stdout.write(JSON.stringify(out));
