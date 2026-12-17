const nf0 = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const nf12 = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 2,
});
const nf2 = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const nf3 = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

/** Typographic minus (U+2212) instead of the ASCII hyphen, so negatives read the same everywhere. */
const minus = (s: string): string => s.replace("-", "\u2212");

export const fmt0 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "—" : minus(nf0.format(v));
export const fmt1 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "—" : minus(nf1.format(v));
export const fmt2 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "—" : minus(nf2.format(v));
export const pct1 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "—" : `${minus(nf1.format(v))} %`;
export const tonnes = (v: number | null | undefined): string =>
  v == null ? "—" : `${minus(nf0.format(v))} t`;
/** Thousands of tonnes, one decimal: 27,591 -> "27.6 kt" */
export const kt = (v: number | null | undefined): string =>
  v == null ? "—" : `${minus(nf1.format(v / 1000))} kt`;
export const signed = (v: number, f: (n: number) => string = fmt0): string =>
  `${v > 0 ? "+" : v < 0 ? "−" : ""}${f(Math.abs(v))}`;

export function formatKpi(
  value: number | null | undefined,
  unit: string,
): string {
  if (value == null) return "—";
  switch (unit) {
    case "%":
      return pct1(value);
    case "r":
      return fmt2(value);
    case "min":
      return `${minus(nf12.format(value))} min`;
    case "h":
      return `${fmt1(value)} h`;
    default:
      return `${fmt0(value)} ${unit}`;
  }
}

/** Three decimals with the typographic minus, for slopes and correlations. */
export const fmt3 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "\u2014" : minus(nf3.format(v));
/** Alias kept for the Comparator's former local helper (same output). */
export const fmt2Signed = fmt3;

/** Date as day month year in es-PE: "17 dic 2026". Accepts an ISO date or Date. */
export const fmtDate = (d: string | Date): string => {
  const date = typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00`) : d;
  return Number.isNaN(date.getTime())
    ? String(d)
    : date.toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" });
};
