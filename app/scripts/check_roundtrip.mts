/* Round-trip check: the browser KPI code (kpis.ts) must reproduce verify.py exactly.
   Usage: node --experimental-strip-types scripts/check_roundtrip.mts <ciclos.csv> <kpis_baseline.json> */
import { readFileSync } from "node:fs";
import { kpis, parseCsv, toRows, weekly } from "../src/verify/kpis.ts";
const rows = toRows(parseCsv(readFileSync(process.argv[2]!, "utf8")));
const base = JSON.parse(readFileSync(process.argv[3]!, "utf8"));
const o = kpis(rows) as Record<string, number | null>;
let same = 0, diff: string[] = [], keys = 0;
for (const [k, v] of Object.entries(base.overall)) { if (!(k in o)) continue; keys++; if (o[k] === v) same++; else diff.push(`${k}: ts=${o[k]} py=${v}`); }
const w = weekly(rows) as any[];
let wsame = 0, wkeys = 0, wdiff: string[] = [];
base.weekly.forEach((bw: any, i: number) => { for (const [k, v] of Object.entries(bw)) { wkeys++; if (w[i]?.[k] === v) wsame++; else wdiff.push(`${bw.week} ${k}: ts=${w[i]?.[k]} py=${v}`); } });
console.log(`overall ${same}/${keys}`, diff, `weekly ${wsame}/${wkeys}`, wdiff.slice(0, 10));
