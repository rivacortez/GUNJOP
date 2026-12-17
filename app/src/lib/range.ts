const MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "set",
  "oct",
  "nov",
  "dic",
];

/** "15–30 ago 2026", or "15 ago – 2 set 2026" across months (es-PE, no ISO in the UI). */
export function fmtRange(from: string, to: string): string {
  const [fy, fm, fd] = from.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = to.slice(0, 10).split("-").map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return `${from} a ${to}`;
  const m = (i: number) => MONTHS[i - 1] ?? "";
  if (fy === ty && fm === tm) return `${fd}–${td} ${m(tm)} ${ty}`;
  if (fy === ty) return `${fd} ${m(fm)} – ${td} ${m(tm)} ${ty}`;
  return `${fd} ${m(fm)} ${fy} – ${td} ${m(tm)} ${ty}`;
}
