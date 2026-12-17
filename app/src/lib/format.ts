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

export const fmt0 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "—" : nf0.format(v);
export const fmt1 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "—" : nf1.format(v);
export const fmt2 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "—" : nf2.format(v);
export const pct1 = (v: number | null | undefined): string =>
  v == null || Number.isNaN(v) ? "—" : `${nf1.format(v)} %`;
export const tonnes = (v: number | null | undefined): string =>
  v == null ? "—" : `${nf0.format(v)} t`;
/** Thousands of tonnes, one decimal: 27,591 -> "27.6 kt" */
export const kt = (v: number | null | undefined): string =>
  v == null ? "—" : `${nf1.format(v / 1000)} kt`;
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
      return `${nf12.format(value)} min`;
    case "h":
      return `${fmt1(value)} h`;
    default:
      return `${fmt0(value)} ${unit}`;
  }
}
