/* Plain-language view of a before/after comparison, answer first:
   verdict (once) + one sentence, Antes / Después / Cambio in one row, a
   one-line comparability summary. Everything else sits behind "Ver detalle". */
import { CircleCheck, OctagonAlert } from "lucide-react";
import type { Comparison, Verdict } from "../verify/compare";
import { fmt0, fmt1, fmt2 } from "../lib/format";
import { fmtRange } from "../lib/range";
import { Disclosure, type Tone } from "./brecha";
import { plainWords } from "../lib/plain";
import { sourceText, type SourceKey } from "../lib/sources";

const TONE: Record<Verdict, Tone> = {
  mejora: "good",
  empeora: "critical",
  sin_diferencia: "neutral",
  insuficiente: "warning",
  no_comparable: "serious",
};

/* The answer to "¿funcionó el cambio?", in the words a shift manager uses. */
const ANSWER: Record<Verdict, { title: string; why: string }> = {
  mejora: {
    title: "Sí, el indicador mejoró",
    why: "El cambio es mayor que la variación normal entre semanas. Mejoró, pero esto no prueba que la causa fue tu intervención.",
  },
  empeora: {
    title: "No, empeoró",
    why: "El indicador está peor que antes y el cambio supera la variación normal. Conviene investigar qué pasó.",
  },
  sin_diferencia: {
    title: "No se nota un cambio",
    why: "La diferencia es parecida a la variación normal entre semanas. Con estos datos no se puede afirmar que algo cambió.",
  },
  insuficiente: {
    title: "Faltan datos para decidir",
    why: "Alguno de los dos periodos tiene muy pocos ciclos, grupos o días. Carga más datos y vuelve a comparar.",
  },
  no_comparable: {
    title: "No se puede comparar",
    why: "Los dos periodos son demasiado distintos (flota, rutas, horarios o material). Cualquier diferencia podría venir de ahí, no del cambio.",
  },
};

const RULE: Record<Tone, string> = {
  good: "border-good",
  critical: "border-critical",
  serious: "border-serious",
  warning: "border-warning",
  neutral: "border-axis",
};

function Figure({
  label,
  value,
  caption,
}: {
  label: string;
  value: string;
  caption: string;
}) {
  // "10,5 min" -> number + muted unit, same treatment as Tile.
  const m = /^(.*?\d[\d.,\s]*)(\s[^\d\s].*)$/.exec(value);
  return (
    <div className="min-w-0 border-l pl-3 first:border-l-0 first:pl-0 last:col-span-2 last:border-l-0 last:border-t last:pt-3 last:pl-0 sm:pl-5 sm:last:col-span-1 sm:last:border-t-0 sm:last:border-l sm:last:pt-0 sm:last:pl-5">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl leading-tight font-semibold tracking-tight tabular-nums">
        {m ? (
          <>
            {m[1]}
            <span className="ml-1 text-[0.6em] font-medium text-muted-foreground">
              {m[2]!.trim()}
            </span>
          </>
        ) : (
          value
        )}
      </div>
      <div className="mt-1 text-sm text-muted-foreground">{caption}</div>
    </div>
  );
}

export function ComparisonView({
  c,
  src,
  captions,
}: {
  c: Comparison;
  src?: SourceKey[];
  /** Overrides the date caption under Antes / Después (e.g. week labels). */
  captions?: { base: string; next: string };
}) {
  const f = (v: number | null | undefined) =>
    v == null ? "—" : c.unit === "min" ? `${fmt1(v)} min` : `${fmt2(v)} %`;
  const signed = (v: number) =>
    `${v > 0 ? "+" : v < 0 ? "−" : ""}${c.unit === "min" ? `${fmt1(Math.abs(v))} min` : `${fmt2(Math.abs(v))} puntos`}`;
  const pctText = (v: number) => `${(100 * v).toFixed(0)} %`;
  const tone = TONE[c.verdict];
  const answer = ANSWER[c.verdict];
  const bad = c.checks.filter((k) => !k.ok);
  const detail = (k: Comparison["checks"][number]) =>
    k.id === "trucks"
      ? `${fmt1(k.base)} volquetes activos por día antes y ${fmt1(k.next)} después (cambio ${pctText(k.distance)}; máximo ${pctText(k.tolerance)}).`
      : k.id === "material"
        ? `viajes con mineral ${pctText(k.base)} antes y ${pctText(k.next)} después (cambio ${fmt0(100 * k.distance)} ${Math.round(100 * k.distance) === 1 ? "punto" : "puntos"}; máximo ${fmt0(100 * k.tolerance)} puntos).`
        : `la mezcla cambió ${pctText(k.distance)} (máximo ${pctText(k.tolerance)}).`;
  return (
    <div className="grid min-w-0 gap-5 comparison">
      <section
        aria-label="Veredicto"
        className={`grid gap-1 border-l-4 pl-4 ${RULE[tone]}`}
      >
        <p className="text-sm text-muted-foreground">
          ¿Funcionó el cambio en {plainWords(c.label).toLowerCase()}?
        </p>
        <p className="text-xl leading-snug font-semibold text-balance">
          {answer.title}
        </p>
        <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
          {answer.why}
        </p>
      </section>

      <section
        aria-label="Antes y después"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3"
      >
        <Figure
          label="Antes"
          value={f(c.base.value)}
          caption={captions?.base ?? fmtRange(c.base.from, c.base.to)}
        />
        <Figure
          label="Después"
          value={f(c.next.value)}
          caption={captions?.next ?? fmtRange(c.next.from, c.next.to)}
        />
        <Figure
          label="Cambio"
          value={c.diff == null ? "—" : signed(c.diff)}
          caption={
            c.diffPct != null && c.unit === "min"
              ? `${c.diffPct > 0 ? "+" : ""}${fmt1(c.diffPct)} % sobre antes`
              : "después − antes"
          }
        />
      </section>

      {bad.length === 0 ? (
        <p className="flex items-center gap-2 text-sm">
          <CircleCheck
            aria-hidden="true"
            className="size-4 shrink-0"
            style={{ color: "var(--good-text)" }}
          />
          {c.checks.length} de {c.checks.length} comprobaciones de
          comparabilidad
        </p>
      ) : (
        <div className="grid gap-2" role="group" aria-label="Comparabilidad">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <OctagonAlert
              aria-hidden="true"
              className="size-4 shrink-0"
              style={{ color: "var(--status-critical-fg)" }}
            />
            {bad.length} de {c.checks.length} comprobaciones fuera de tolerancia
          </p>
          <ul className="m-0 grid list-none gap-1 p-0 pl-6 text-sm">
            {bad.map((k) => (
              <li key={k.id}>
                <strong>{k.label}:</strong>{" "}
                <span className="tnum text-muted-foreground">{detail(k)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Disclosure title="Ver detalle" className="-mt-3">
        <div className="grid gap-4 text-sm">
          <p>
            <span className="font-semibold">{c.verdictLabel}.</span> {c.meaning}
          </p>
          <p>
            <span className="font-semibold">Rango probable del cambio: </span>
            {c.ci95 ? (
              <span className="tnum">
                entre {signed(c.ci95[0])} y {signed(c.ci95[1])}
              </span>
            ) : (
              "no se calculó: faltan datos"
            )}
            <span className="block text-muted-foreground">
              Intervalo de confianza al 95 %: valores razonables para el cambio
              real. Si incluye el 0, no se puede descartar que no haya cambiado
              nada.
            </span>
          </p>
          <div>
            <h4 className="text-sm font-semibold">
              ¿Son comparables los dos periodos?
            </h4>
            <ul className="mt-2 grid list-none gap-1.5 p-0">
              {c.checks.map((k) => {
                const Icon = k.ok ? CircleCheck : OctagonAlert;
                return (
                  <li key={k.id} className="flex min-w-0 items-start gap-2">
                    <Icon
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0"
                      style={{
                        color: k.ok
                          ? "var(--good-text)"
                          : "var(--status-critical-fg)",
                      }}
                    />
                    <span className="min-w-0">
                      <span className="sr-only">
                        {k.ok ? "Cumple: " : "No cumple: "}
                      </span>
                      <strong>{k.label}:</strong>{" "}
                      <span className="tnum text-muted-foreground">
                        {detail(k)}
                      </span>
                      {!k.ok && (
                        <span className="ml-1 font-medium text-destructive">
                          Fuera de tolerancia.
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-muted-foreground">
              Se compara solo: {c.scope}.
            </p>
          </div>
          <p className="text-muted-foreground">
            Antes: {fmt0(c.base.n)} ciclos en {fmt0(c.base.clusters)} grupos
            camión × guardia × día. Después: {fmt0(c.next.n)} ciclos en{" "}
            {fmt0(c.next.clusters)} grupos.
          </p>
          <ul className="plain text-muted-foreground">
            <li>
              Indicador: {c.label}. Diferencia = después − antes. Intervalo de
              95 % por bootstrap por conglomerados: se remuestrean grupos
              completos ({c.bootstrap.unit}), no viajes sueltos, porque los
              viajes de un mismo volquete y guardia no son independientes.{" "}
              {fmt0(c.bootstrap.B)} remuestreos, semilla {c.bootstrap.seed}{" "}
              (resultado reproducible).
            </li>
            <li>
              Datos mínimos por periodo: {fmt0(c.minN)} ciclos,{" "}
              {fmt0(c.minClusters)} grupos y {fmt0(c.minDays)} días. Si no se
              cumplen: «Datos insuficientes».
            </li>
            <li>
              Tolerancias de comparabilidad (si alguna se supera: «Condiciones
              no comparables»): mezcla de horas de inicio, distancia de
              variación total ≤ {fmt2(c.tolerances.hourTvd)}; mezcla de rutas
              origen → tipo de destino ≤ {fmt2(c.tolerances.routeTvd)};
              volquetes activos por día, cambio relativo ≤{" "}
              {pctText(c.tolerances.trucksRel)}; proporción de viajes con
              mineral, cambio ≤ {fmt0(100 * c.tolerances.orePts)} puntos. Cada
              tolerancia es ≈1,5 veces el mayor cambio observado entre dos
              semanas completas de la línea base, sin intervención.
            </li>
            <li>
              Distancias observadas:{" "}
              {c.checks
                .map((k) => `${k.label.toLowerCase()} ${fmt2(k.distance)}`)
                .join(" · ")}
              .
            </li>
            <li>
              Mismo cálculo en el navegador y en analysis/verify.py (prueba de
              paridad: analysis/parity_test.py).
            </li>
          </ul>
          {src && (
            <p className="rounded-md border-l-2 border-input bg-muted px-3 py-2 font-mono text-xs break-words">
              {sourceText(src)}
            </p>
          )}
        </div>
      </Disclosure>
    </div>
  );
}
