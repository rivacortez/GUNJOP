/* Browser mirror of analysis/verify.py `kpis()`. Same definitions, same rounding intent.
   Runs inside a Web Worker on a user-supplied ciclos CSV: nothing leaves the browser. */
import type { KpiValues } from "../data";

export interface CycleRow {
  reg: number | null;
  real: number | null;
  descarga: string;
  frente: string;
  /** Loading area (carguio); optional column, used to compare like-for-like routes. */
  origin: string;
  /** Truck id (camion); optional column, used for the active-trucks comparability check. */
  truck: string;
  /** Crew (turno A/B); optional column, part of the bootstrap cluster key. */
  crew: string;
  start: number; // UTC ms of the naive timestamp
  startHour: number;
  saleVacio: number;
  fin: number;
}

const SHIFT_HOURS = new Set([6, 18]);

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** "2026-08-15 00:02:15.991" (naive) -> UTC ms, hour. */
function ts(v: string | undefined): { ms: number; hour: number } | null {
  if (!v) return null;
  const m =
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?/.exec(v);
  if (!m) return null;
  const ms = Date.UTC(
    +m[1]!,
    +m[2]! - 1,
    +m[3]!,
    +m[4]!,
    +m[5]!,
    +m[6]!,
    m[7] ? Math.round(+`0.${m[7]}` * 1000) : 0,
  );
  return { ms, hour: +m[4]! };
}

const num = (v: string | undefined): number | null => {
  if (v == null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const REQUIRED = [
  "toneladas",
  "toneladas_reales",
  "descarga",
  "frente",
  "llega_carguio",
  "sale_vacio",
  "fin",
] as const;

export function toRows(table: string[][]): CycleRow[] {
  const header = table[0];
  if (!header) throw new Error("El archivo está vacío.");
  const idx = Object.fromEntries(header.map((h, i) => [h.trim(), i]));
  const missing = REQUIRED.filter((c) => idx[c] == null);
  if (missing.length)
    throw new Error(
      `Faltan columnas: ${missing.join(", ")}. Usa el mismo formato que la tabla ciclos.`,
    );
  const get = (r: string[], c: (typeof REQUIRED)[number]) =>
    r[idx[c] as number];
  const out: CycleRow[] = [];
  for (let i = 1; i < table.length; i++) {
    const r = table[i]!;
    const start = ts(get(r, "llega_carguio"));
    if (!start) continue;
    out.push({
      reg: num(get(r, "toneladas")),
      real: num(get(r, "toneladas_reales")),
      descarga: get(r, "descarga") ?? "",
      frente: get(r, "frente") ?? "",
      origin: idx["carguio"] == null ? "" : (r[idx["carguio"] as number] ?? ""),
      truck: idx["camion"] == null ? "" : (r[idx["camion"] as number] ?? ""),
      crew: idx["turno"] == null ? "" : (r[idx["turno"] as number] ?? ""),
      start: start.ms,
      startHour: start.hour,
      saleVacio: ts(get(r, "sale_vacio"))?.ms ?? start.ms,
      fin: ts(get(r, "fin"))?.ms ?? start.ms,
    });
  }
  return out;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}
function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
function corr(xs: number[], ys: number[]): number | null {
  if (xs.length < 3) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
const r = (v: number | null, nd = 2): number | null =>
  v == null || !Number.isFinite(v) ? null : Number(v.toFixed(nd));
const isOre = (d: string) => d.startsWith("CHANCADORA") || d.startsWith("STK");

export function kpis(rows: CycleRow[]): KpiValues {
  const out: KpiValues = { n_cycles: rows.length };
  if (!rows.length) return out;
  const both = rows.filter(
    (x) => x.reg != null && x.real != null,
  ) as (CycleRow & { reg: number; real: number })[];
  const reg = both.reduce((a, x) => a + x.reg, 0);
  const real = both.reduce((a, x) => a + x.real, 0);
  out.n_with_both = both.length;
  out.reg_t = r(reg, 1);
  out.real_t = r(real, 1);
  out.gap_t = r(real - reg, 1);
  out.register_gap_pct = reg ? r((100 * (real - reg)) / reg) : null;
  out.unregistered_share_pct = real ? r((100 * (real - reg)) / real) : null;
  const clean = both.filter((x) => x.real >= 150);
  out.register_tracks_scale = r(
    corr(
      clean.map((x) => x.reg),
      clean.map((x) => x.real),
    ),
    3,
  );
  const ore = both.filter((x) => isOre(x.descarga));
  const oreReg = ore.reduce((a, x) => a + x.reg, 0);
  const oreReal = ore.reduce((a, x) => a + x.real, 0);
  out.ore_gap_t = r(oreReal - oreReg, 1);
  out.ore_gap_pct = oreReg ? r((100 * (oreReal - oreReg)) / oreReg) : null;
  for (const [crusher, key] of [
    ["CHANCADORA_OXI", "oxi"],
    ["CHANCADORA_SUL", "sul"],
  ] as const) {
    const c = both.filter((x) => x.descarga === crusher);
    out[`crusher_${key}_reg_t`] = r(
      c.reduce((a, x) => a + x.reg, 0),
      1,
    );
    out[`crusher_${key}_real_t`] = r(
      c.reduce((a, x) => a + x.real, 0),
      1,
    );
  }
  const ratio = both.filter((x) => x.reg).map((x) => x.real / x.reg);
  out.pct_over_110 = ratio.length
    ? r((100 * ratio.filter((v) => v > 1.1).length) / ratio.length)
    : null;
  out.pct_over_120 = ratio.length
    ? r((100 * ratio.filter((v) => v > 1.2).length) / ratio.length)
    : null;
  out.n_over_120 = ratio.filter((v) => v > 1.2).length;
  const ret = (x: CycleRow) => (x.fin - x.saleVacio) / 60000;
  const shift = rows.filter((x) => SHIFT_HOURS.has(x.startHour));
  const other = rows.filter((x) => !SHIFT_HOURS.has(x.startHour));
  out.relevo_return_min = shift.length ? r(median(shift.map(ret)), 1) : null;
  out.normal_return_min = other.length ? r(median(other.map(ret)), 1) : null;
  const perHour = new Array<number>(24).fill(0);
  for (const x of rows) perHour[x.startHour]!++;
  const typical = median(perHour.filter((_, h) => !SHIFT_HOURS.has(h)));
  const lost = [...SHIFT_HOURS].reduce(
    (a, h) => a + Math.max(0, typical - perHour[h]!),
    0,
  );
  let minStart = Infinity;
  let maxStart = -Infinity;
  for (const x of rows) {
    if (x.start < minStart) minStart = x.start;
    if (x.start > maxStart) maxStart = x.start;
  }
  const days = Math.max(1, (maxStart - minStart) / 86400000);
  const reals = rows.map((x) => x.real).filter((v): v is number => !!v);
  const meanReal = reals.length ? mean(reals) : 0;
  out.relevo_lost_cycles = Math.round(lost);
  out.relevo_lost_t = Math.round(lost * meanReal);
  out.relevo_lost_cycles_per_30d = r((lost * 30) / days, 1);
  out.period_days = r(days, 1);
  const noReg = rows.filter((x) => x.reg == null).length;
  const noReal = rows.filter((x) => x.real == null).length;
  const zeroReal = rows.filter((x) => x.real === 0).length;
  const noFrente = rows.filter((x) => !x.frente.trim()).length;
  Object.assign(out, {
    cycles_without_register: noReg,
    cycles_without_real: noReal,
    cycles_real_zero: zeroReal,
    cycles_without_frente: noFrente,
    hygiene_issue_cycles: noReg + noReal + zeroReal + noFrente,
  });
  return out;
}

export function isoWeek(ms: number): string {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  const thursday = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3),
  );
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((thursday.getTime() - firstThursday.getTime()) / 86400000 -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    );
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function weekly(rows: CycleRow[]): (KpiValues & { week: string })[] {
  const groups = new Map<string, CycleRow[]>();
  for (const x of rows) {
    const w = isoWeek(x.start);
    const g = groups.get(w);
    if (g) g.push(x);
    else groups.set(w, [x]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([week, v]) => ({ week, ...kpis(v) }) as KpiValues & { week: string });
}

export function period(rows: CycleRow[]): { from: string; to: string } {
  let a = Infinity;
  let b = -Infinity;
  for (const x of rows) {
    if (x.start < a) a = x.start;
    if (x.start > b) b = x.start;
  }
  return {
    from: new Date(a).toISOString().slice(0, 10),
    to: new Date(b).toISOString().slice(0, 10),
  };
}
