/* Plain-language view of a before/after comparison, in reading order:
   1. verdict, 2. before → after numbers, 3. uncertainty, 4. comparability
   checklist. The statistics live in "Detalle técnico". */
import { ArrowRight, CircleCheck, OctagonAlert } from "lucide-react";
import type { Comparison, Verdict } from "../verify/compare";
import { fmt0, fmt1, fmt2 } from "../lib/format";
import { Disclosure, Src, Status, Tile, type Tone } from "./brecha";
import type { SourceKey } from "../lib/sources";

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

const BOX: Record<Tone, string> = {
  good: "border-good",
  critical: "border-critical",
  serious: "border-serious",
  warning: "border-warning",
  neutral: "border-axis",
};

export function ComparisonView({
  c,
  src,
}: {
  c: Comparison;
  src?: SourceKey[];
}) {
  const f = (v: number | null | undefined) =>
    v == null ? "—" : c.unit === "min" ? `${fmt1(v)} min` : `${fmt2(v)} %`;
  const signed = (v: number) =>
    `${v > 0 ? "+" : v < 0 ? "−" : ""}${c.unit === "min" ? `${fmt1(Math.abs(v))} min` : `${fmt2(Math.abs(v))} puntos`}`;
  const pctText = (v: number) => `${(100 * v).toFixed(0)} %`;
  const tone = TONE[c.verdict];
  const answer = ANSWER[c.verdict];
  const failed = c.checks.filter((k) => !k.ok).length;
  return (
    <div className="stack comparison">
      <section
        aria-label="Veredicto"
        className={`flex flex-col gap-1.5 rounded-xl border-l-4 bg-muted px-4 py-4 ${BOX[tone]}`}
      >
        <p className="text-xs font-semibold tracking-[0.08em] uppercase">
          ¿Funcionó el cambio en {c.label.toLowerCase()}?
        </p>
        <p className="text-xl leading-snug font-semibold text-balance">
          {answer.title}
        </p>
        <p className="max-w-[65ch] text-sm leading-relaxed">{answer.why}</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px]">
          <Status tone={tone}>{c.verdictLabel}</Status>
          <span>{c.meaning}</span>
        </p>
      </section>

      <section aria-label="Antes y después" className="stack">
        <div className="grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr_1fr]">
          <Tile
            k="Antes"
            v={f(c.base.value)}
            d={
              <>
                {c.base.from} a {c.base.to}
                <br />
                {fmt0(c.base.n)} ciclos en {fmt0(c.base.clusters)} grupos
                camión × guardia × día
              </>
            }
          />
          <ArrowRight
            aria-hidden="true"
            className="hidden size-5 self-center text-muted-foreground md:block"
          />
          <Tile
            k="Después"
            v={f(c.next.value)}
            d={
              <>
                {c.next.from} a {c.next.to}
                <br />
                {fmt0(c.next.n)} ciclos en {fmt0(c.next.clusters)} grupos
                camión × guardia × día
              </>
            }
          />
          <Tile
            k="Cambio"
            tone={c.diff == null ? undefined : tone}
            v={c.diff == null ? "—" : signed(c.diff)}
            d={
              c.diffPct != null && c.unit === "min"
                ? `${c.diffPct > 0 ? "+" : ""}${fmt1(c.diffPct)} % sobre el valor de antes`
                : "después − antes"
            }
          />
        </div>
        <p className="text-sm">
          <span className="font-semibold">Rango probable del cambio: </span>
          {c.ci95 ? (
            <span className="tnum">
              entre {signed(c.ci95[0])} y {signed(c.ci95[1])}
            </span>
          ) : (
            "no se calculó: faltan datos"
          )}
          <span className="block text-[13px] text-muted-foreground">
            Rango de valores razonables para el cambio real (intervalo de
            confianza al 95 %). Si incluye el 0, no se puede descartar que no
            haya cambiado nada.
          </span>
        </p>
      </section>

      <section aria-labelledby="cmp-checks">
        <h4 id="cmp-checks" className="text-sm font-semibold">
          ¿Son comparables los dos periodos?
        </h4>
        <p className="text-[13px] text-muted-foreground">
          {failed === 0
            ? "Se cumplen las 4 comprobaciones."
            : `${failed} de ${c.checks.length} comprobaciones fuera de tolerancia.`}
        </p>
        <ul className="mt-2 grid list-none gap-2 p-0">
          {c.checks.map((k) => {
            const Icon = k.ok ? CircleCheck : OctagonAlert;
            return (
              <li
                key={k.id}
                className="flex min-w-0 items-start gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-sm"
              >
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
                  <strong>{k.label}:</strong>
{" "}
                  <span className="tnum text-muted-foreground">
                    {k.id === "trucks"
                      ? `${fmt1(k.base)} volquetes activos por día antes y ${fmt1(k.next)} después (cambio ${pctText(k.distance)}; máximo ${pctText(k.tolerance)}).`
                      : k.id === "material"
                        ? `viajes con mineral ${pctText(k.base)} antes y ${pctText(k.next)} después (cambio ${fmt0(100 * k.distance)} ${Math.round(100 * k.distance) === 1 ? "punto" : "puntos"}; máximo ${fmt0(100 * k.tolerance)} puntos).`
                        : `la mezcla cambió ${pctText(k.distance)} (máximo ${pctText(k.tolerance)}).`}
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
        <p className="mt-2 text-[13px] text-muted-foreground">
          Se compara solo: {c.scope}.
        </p>
      </section>

      <Disclosure title="Detalle técnico">
        <ul className="plain small">
          <li>
            Indicador: {c.label}. Diferencia = después − antes. Intervalo de 95
            % por bootstrap por conglomerados: se remuestrean grupos completos (
            {c.bootstrap.unit}), no viajes sueltos, porque los viajes de un
            mismo volquete y guardia no son independientes.{" "}
            {fmt0(c.bootstrap.B)} remuestreos, semilla {c.bootstrap.seed}{" "}
            (resultado reproducible).
          </li>
          <li>
            Datos mínimos por periodo: {fmt0(c.minN)} ciclos,{" "}
            {fmt0(c.minClusters)} grupos y {fmt0(c.minDays)} días. Si no se
            cumplen: «Datos insuficientes».
          </li>
          <li>
            Tolerancias de comparabilidad (si alguna se supera: «Condiciones no
            comparables»): mezcla de horas de inicio, distancia de variación
            total ≤ {fmt2(c.tolerances.hourTvd)}; mezcla de rutas origen → tipo
            de destino ≤ {fmt2(c.tolerances.routeTvd)}; volquetes activos por
            día, cambio relativo ≤ {pctText(c.tolerances.trucksRel)}; proporción
            de viajes con mineral, cambio ≤ {fmt0(100 * c.tolerances.orePts)}{" "}
            puntos. Cada tolerancia es ≈1,5 veces el mayor cambio observado
            entre dos semanas completas de la línea base, sin intervención.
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
      </Disclosure>
      {src && <Src k={src} />}
    </div>
  );
}
