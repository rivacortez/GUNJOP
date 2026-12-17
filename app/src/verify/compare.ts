/* Before/after comparison of one KPI, with five possible verdicts.
   Brecha must DISCOVER the outcome, never assume it. Mirrors compare() in
   analysis/verify.py line by line: same filters, same comparability thresholds,
   same seeded cluster bootstrap, same verdict. Runs in the browser worker and in
   the build-time demo script; analysis/parity_test.py checks both give the same answer.

   Method
   1. Keep the rows the KPI is defined on (e.g. cycles that start at 06 h / 18 h).
   2. Trips are NOT independent: trips of the same truck, crew and shift-day share
      driver, route and conditions. The resampling unit is the cluster
      truck × crew (turno) × shift-date, where shift-date = date of (start − 7 h),
      so a night shift that crosses midnight stays one cluster.
   3. Data sufficiency, per period: >= minN rows, >= minClusters clusters and
      >= MIN_DAYS distinct days. Otherwise: "Datos insuficientes".
   4. Comparability, with explicit tolerances (TOL). Otherwise: "Condiciones no
      comparables".
   5. Effect: difference next − base of the KPI statistic, with a 95 % percentile
      interval from a seeded cluster bootstrap (B = 2000, mulberry32, seed 20261217).
      Medians suit skewed durations; no normality assumption.
   6. Interval excludes 0 -> significant improvement / deterioration (by the KPI's
      direction); otherwise no statistically significant difference. */
import type { CaseId } from "../domain/cases";
import type { CycleRow } from "./kpis";

export type MetricId =
  | "register_gap_pct"
  | "relevo_return_min"
  | "pct_over_120"
  | "hygiene_share_pct";
export type Verdict =
  "mejora" | "empeora" | "sin_diferencia" | "insuficiente" | "no_comparable";

export const VERDICT_TEXT: Record<Verdict, { label: string; meaning: string }> =
  {
    mejora: {
      label: "Mejora significativa",
      meaning: "Existe una mejora observada; causa no atribuida.",
    },
    empeora: {
      label: "Empeoramiento significativo",
      meaning: "Existe un deterioro que requiere investigación.",
    },
    sin_diferencia: {
      label: "Sin diferencia estadísticamente significativa",
      meaning: "No hay evidencia suficiente de un cambio.",
    },
    insuficiente: {
      label: "Datos insuficientes",
      meaning: "No es posible evaluar el cambio.",
    },
    no_comparable: {
      label: "Condiciones no comparables",
      meaning: "La comparación no es concluyente.",
    },
  };

export const B = 2000;
export const SEED = 20261217;
export const MIN_DAYS = 5;

/* Comparability tolerances, per metric. Rule: about 1.5 × the largest change
   seen between any two full weeks of the baseline month (W34–W37), a stretch with
   no deliberate change, rounded up. Weeks are smaller than real evaluation
   periods, so this is a lenient, auditable bound; `python -I analysis/parity_test.py
   --calibrate` prints the week-to-week values it comes from.
   - hourTvd: max total variation distance (0–1) of the start-hour mix
   - routeTvd: max TVD of the route mix (origin -> destination class:
     CHANCADORA_OXI, CHANCADORA_SUL, STK, BOT, DIQ, IPT; dump points rotate, classes do not)
   - trucksRel: max relative change of the mean number of active trucks per day
   - orePts: max change (share, 0–1) of trips that go to ore destinations */
export interface Tolerance {
  hourTvd: number;
  routeTvd: number;
  trucksRel: number;
  orePts: number;
}
export const TOL: Record<MetricId, Tolerance> = {
  register_gap_pct: { hourTvd: 0.09, routeTvd: 0.26, trucksRel: 0.15, orePts: 0.16 },
  pct_over_120: { hourTvd: 0.09, routeTvd: 0.26, trucksRel: 0.15, orePts: 0.16 },
  hygiene_share_pct: { hourTvd: 0.09, routeTvd: 0.27, trucksRel: 0.15, orePts: 0.17 },
  relevo_return_min: { hourTvd: 0.13, routeTvd: 0.4, trucksRel: 0.15, orePts: 0.26 },
};

const SHIFT = new Set([6, 18]);
const hasBoth = (r: CycleRow) => r.reg != null && r.real != null && r.reg > 0;
const isOre = (d: string) => d.startsWith("CHANCADORA") || d.startsWith("STK");
export const destClass = (d: string) => (d.startsWith("CHANCADORA") ? d : (d.split("-")[0] ?? ""));
const routeOf = (r: CycleRow) => `${r.origin} -> ${destClass(r.descarga)}`;
const returnMin = (r: CycleRow) => (r.fin - r.saleVacio) / 60000;

function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

interface MetricSpec {
  label: string;
  unit: "%" | "min";
  better: "lower" | "higher";
  minN: number;
  minClusters: number;
  keep: (r: CycleRow) => boolean;
  stat: (rows: CycleRow[]) => number | null;
  scope: string;
}

export const METRICS: Record<MetricId, MetricSpec> = {
  register_gap_pct: {
    label: "Brecha registro–balanza (% sobre lo registrado)",
    unit: "%",
    better: "lower",
    minN: 100,
    minClusters: 30,
    keep: hasBoth,
    stat: (rows) => {
      let reg = 0;
      let real = 0;
      for (const r of rows) {
        reg += r.reg!;
        real += r.real!;
      }
      return reg ? (100 * (real - reg)) / reg : null;
    },
    scope: "viajes con peso registrado y medido",
  },
  relevo_return_min: {
    label: "Retorno vacío en el relevo (mediana, min)",
    unit: "min",
    better: "lower",
    minN: 30,
    minClusters: 20,
    keep: (r) => SHIFT.has(r.startHour),
    stat: (rows) => median(rows.map(returnMin)),
    scope: "ciclos que empiezan a las 06 h y 18 h",
  },
  pct_over_120: {
    label: "Viajes sobre 120 % de lo registrado (% de viajes)",
    unit: "%",
    better: "lower",
    minN: 100,
    minClusters: 30,
    keep: hasBoth,
    stat: (rows) =>
      rows.length
        ? (100 * rows.filter((r) => r.real! / r.reg! > 1.2).length) /
          rows.length
        : null,
    scope: "viajes con peso registrado y medido",
  },
  hygiene_share_pct: {
    label: "Ciclos con datos incompletos (% de ciclos)",
    unit: "%",
    better: "lower",
    minN: 100,
    minClusters: 30,
    keep: () => true,
    stat: (rows) =>
      rows.length
        ? (100 *
            rows.filter(
              (r) =>
                r.reg == null ||
                r.real == null ||
                r.real === 0 ||
                !r.frente.trim(),
            ).length) /
          rows.length
        : null,
    scope: "todos los ciclos",
  },
};

export const CASE_METRIC: Partial<Record<CaseId, MetricId>> = {
  registro: "register_gap_pct",
  relevo: "relevo_return_min",
  carga: "pct_over_120",
  higiene: "hygiene_share_pct",
};

export interface Check {
  id: "hour" | "route" | "trucks" | "material";
  label: string;
  base: number;
  next: number;
  distance: number;
  tolerance: number;
  ok: boolean;
}
export interface PeriodSummary {
  from: string;
  to: string;
  n: number;
  clusters: number;
  days: number;
  value: number | null;
}
export interface Comparison {
  schema: "brecha.compare.v1";
  metric: MetricId;
  label: string;
  unit: "%" | "min";
  scope: string;
  minN: number;
  minClusters: number;
  minDays: number;
  base: PeriodSummary;
  next: PeriodSummary;
  diff: number | null;
  diffPct: number | null;
  ci95: [number, number] | null;
  bootstrap: { B: number; seed: number; unit: string };
  tolerances: Tolerance;
  checks: Check[];
  verdict: Verdict;
  verdictLabel: string;
  meaning: string;
}

/** 32-bit deterministic RNG; the Python twin produces the same sequence. */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function share(
  rows: CycleRow[],
  key: (r: CycleRow) => string,
): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
  for (const [k, v] of m) m.set(k, v / (rows.length || 1));
  return m;
}
export function tvd(a: Map<string, number>, b: Map<string, number>): number {
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort();
  let s = 0;
  for (const k of keys) s += Math.abs((a.get(k) ?? 0) - (b.get(k) ?? 0));
  return s / 2;
}
const dayOf = (r: CycleRow) => new Date(r.start).toISOString().slice(0, 10);
export function trucksPerDay(rows: CycleRow[]): number {
  const m = new Map<string, Set<string>>();
  for (const r of rows) {
    const d = dayOf(r);
    const s = m.get(d);
    if (s) s.add(r.truck);
    else m.set(d, new Set([r.truck]));
  }
  let tot = 0;
  for (const d of [...m.keys()].sort()) tot += m.get(d)!.size;
  return m.size ? tot / m.size : 0;
}
/** Cluster key: truck × crew × shift-date (date of start − 7 h). */
export const clusterOf = (r: CycleRow) =>
  `${r.truck}|${r.crew}|${new Date(r.start - 7 * 3600000).toISOString().slice(0, 10)}`;
function clusters(rows: CycleRow[]): CycleRow[][] {
  const m = new Map<string, CycleRow[]>();
  for (const r of rows) {
    const k = clusterOf(r);
    const g = m.get(k);
    if (g) g.push(r);
    else m.set(k, [r]);
  }
  return [...m.keys()].sort().map((k) => m.get(k)!);
}
function summary(rows: CycleRow[], value: number | null): PeriodSummary {
  const days = [...new Set(rows.map(dayOf))].sort();
  return {
    from: days[0] ?? "—",
    to: days[days.length - 1] ?? "—",
    n: rows.length,
    clusters: clusters(rows).length,
    days: days.length,
    value,
  };
}
export const isOreRow = (r: CycleRow) => isOre(r.descarga);
export const routeKey = routeOf;

export function compare(
  baseAll: CycleRow[],
  nextAll: CycleRow[],
  metric: MetricId,
): Comparison {
  const spec = METRICS[metric];
  const tol = TOL[metric];
  const base = baseAll.filter(spec.keep);
  const next = nextAll.filter(spec.keep);
  const vb = spec.stat(base);
  const vn = spec.stat(next);

  const dh = tvd(
    share(base, (r) => String(r.startHour)),
    share(next, (r) => String(r.startHour)),
  );
  const dr = tvd(share(base, routeOf), share(next, routeOf));
  const tb = trucksPerDay(baseAll);
  const tn = trucksPerDay(nextAll);
  const ob = base.length ? base.filter(isOreRow).length / base.length : 0;
  const on = next.length ? next.filter(isOreRow).length / next.length : 0;
  const dt = tb ? Math.abs(tn / tb - 1) : 1;
  const dm = Math.abs(on - ob);
  const checks: Check[] = [
    {
      id: "hour",
      label: "Franja horaria",
      base: 0,
      next: 0,
      distance: dh,
      tolerance: tol.hourTvd,
      ok: dh <= tol.hourTvd,
    },
    {
      id: "route",
      label: "Rutas (origen → destino)",
      base: 0,
      next: 0,
      distance: dr,
      tolerance: tol.routeTvd,
      ok: dr <= tol.routeTvd,
    },
    {
      id: "trucks",
      label: "Volquetes activos por día",
      base: tb,
      next: tn,
      distance: dt,
      tolerance: tol.trucksRel,
      ok: dt <= tol.trucksRel,
    },
    {
      id: "material",
      label: "Mezcla de material",
      base: ob,
      next: on,
      distance: dm,
      tolerance: tol.orePts,
      ok: dm <= tol.orePts,
    },
  ];

  const sb = summary(base, vb);
  const sn = summary(next, vn);
  const out: Comparison = {
    schema: "brecha.compare.v1",
    metric,
    label: spec.label,
    unit: spec.unit,
    scope: spec.scope,
    minN: spec.minN,
    minClusters: spec.minClusters,
    minDays: MIN_DAYS,
    base: sb,
    next: sn,
    diff: vb != null && vn != null ? vn - vb : null,
    diffPct:
      vb != null && vn != null && vb !== 0 ? (100 * (vn - vb)) / vb : null,
    ci95: null,
    bootstrap: { B, seed: SEED, unit: "volquete × guardia × fecha de guardia" },
    tolerances: tol,
    checks,
    verdict: "insuficiente",
    verdictLabel: "",
    meaning: "",
  };

  const enough =
    out.diff != null &&
    [sb, sn].every(
      (p) =>
        p.n >= spec.minN &&
        p.clusters >= spec.minClusters &&
        p.days >= MIN_DAYS,
    );
  if (enough) {
    const cb = clusters(base);
    const cn = clusters(next);
    const rnd = mulberry32(SEED);
    const draw = (cs: CycleRow[][]) => {
      const o: CycleRow[] = [];
      for (let i = 0; i < cs.length; i++)
        for (const r of cs[Math.floor(rnd() * cs.length)]!) o.push(r);
      return o;
    };
    const diffs: number[] = [];
    for (let b = 0; b < B; b++) {
      const s0 = spec.stat(draw(cb))!;
      const s1 = spec.stat(draw(cn))!;
      diffs.push(s1 - s0);
    }
    diffs.sort((x, y) => x - y);
    out.ci95 = [
      diffs[Math.floor(0.025 * B)]!,
      diffs[Math.ceil(0.975 * B) - 1]!,
    ];
  }

  if (!enough) out.verdict = "insuficiente";
  else if (checks.some((c) => !c.ok)) out.verdict = "no_comparable";
  else if (out.ci95![0] > 0 || out.ci95![1] < 0) {
    const improved = spec.better === "lower" ? out.diff! < 0 : out.diff! > 0;
    out.verdict = improved ? "mejora" : "empeora";
  } else out.verdict = "sin_diferencia";
  out.verdictLabel = VERDICT_TEXT[out.verdict].label;
  out.meaning = VERDICT_TEXT[out.verdict].meaning;
  return out;
}

/** Split one file at a cut-off day: before = baseline, from that day on = new period. */
export function splitAt(
  rows: CycleRow[],
  cutoffIso: string,
): [CycleRow[], CycleRow[]] {
  const cut = Date.parse(`${cutoffIso}T00:00:00Z`);
  return [
    rows.filter((r) => r.start < cut),
    rows.filter((r) => r.start >= cut),
  ];
}
