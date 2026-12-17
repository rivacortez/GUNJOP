/* Default periods for a verification against the live source. Pure (no DOM, no bundled data), so it
   runs under node --test. All dates are ISO days (YYYY-MM-DD), inclusive on both ends. */

export interface DayRange {
  from: string;
  to: string;
}
export interface Periods {
  base: DayRange;
  next: DayRange;
}
export type Suggestion = { periods: Periods } | { problem: string };

const DAY_MS = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDay = (s: unknown): s is string =>
  typeof s === "string" && ISO.test(s) && !Number.isNaN(Date.parse(s));

const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

export function addDays(iso: string, n: number): string {
  return new Date(ms(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days between two ISO days (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((ms(b) - ms(a)) / DAY_MS);
}

/** Needs at least this many days in total to propose two periods. */
export const MIN_SPLIT_DAYS = 4;

/** Verifier default: the first half of the available data is the base, the second half the new period. */
export function splitHalves(range: DayRange): Suggestion {
  if (!isIsoDay(range.from) || !isIsoDay(range.to) || range.to < range.from)
    return { problem: "La base no informó las fechas con datos." };
  const total = daysBetween(range.from, range.to) + 1;
  if (total < MIN_SPLIT_DAYS)
    return { problem: "La base aún tiene muy pocos días para comparar." };
  const half = Math.floor(total / 2);
  const baseTo = addDays(range.from, half - 1);
  return {
    periods: {
      base: { from: range.from, to: baseTo },
      next: { from: addDays(baseTo, 1), to: range.to },
    },
  };
}

/** Decision default. Base = the decision's baseline period, cut the day before the intervention
    starts; new = from the intervention start to the last day with data. */
export function afterIntervention(
  available: DayRange,
  baseline: DayRange,
  start: string,
): Suggestion {
  if (!isIsoDay(start)) return { problem: "Indica cuándo empezó el cambio." };
  if (!isIsoDay(available.from) || !isIsoDay(available.to))
    return { problem: "La base no informó las fechas con datos." };
  if (start > available.to)
    return {
      problem: "Aún no hay datos de la base después de esa fecha.",
    };
  const baseFrom =
    baseline.from > available.from ? baseline.from : available.from;
  const dayBefore = addDays(start, -1);
  const baseTo = baseline.to < dayBefore ? baseline.to : dayBefore;
  if (baseTo < baseFrom)
    return {
      problem:
        "No hay datos de la base antes de esa fecha para usar de referencia.",
    };
  const nextFrom = start > available.from ? start : available.from;
  return {
    periods: {
      base: { from: baseFrom, to: baseTo },
      next: { from: nextFrom, to: available.to },
    },
  };
}

/** The four dates are complete and each period runs forward. */
export function validPeriods(p: Periods): boolean {
  return (
    [p.base.from, p.base.to, p.next.from, p.next.to].every(isIsoDay) &&
    p.base.from <= p.base.to &&
    p.next.from <= p.next.to
  );
}
