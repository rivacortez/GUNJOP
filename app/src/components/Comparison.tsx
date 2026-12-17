/* Plain-language view of a before/after comparison. The verdict and what it means
   come first; the statistics live in "Detalle técnico". */
import type { Comparison, Verdict } from "../verify/compare";
import { fmt0, fmt1, fmt2 } from "../lib/format";
import { Badge, Src, type Tone } from "./ui";
import type { SourceKey } from "../lib/sources";

const TONE: Record<Verdict, Tone> = {
  mejora: "good",
  empeora: "critical",
  sin_diferencia: "neutral",
  insuficiente: "warning",
  no_comparable: "serious",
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
  return (
    <div className="stack comparison">
      <div className="verdict">
        <Badge tone={TONE[c.verdict]}>{c.verdictLabel}</Badge>
        <strong>{c.meaning}</strong>
      </div>
      <div className="tiles">
        <div className="tile">
          <div className="k">
            Antes · {c.base.from} a {c.base.to}
          </div>
          <div className="v">{f(c.base.value)}</div>
          <div className="d">
            {fmt0(c.base.n)} ciclos en {fmt0(c.base.clusters)} grupos volquete ×
            guardia
          </div>
        </div>
        <div className="tile">
          <div className="k">
            Después · {c.next.from} a {c.next.to}
          </div>
          <div className="v">{f(c.next.value)}</div>
          <div className="d">
            {fmt0(c.next.n)} ciclos en {fmt0(c.next.clusters)} grupos volquete ×
            guardia
          </div>
        </div>
        <div className="tile">
          <div className="k">Cambio</div>
          <div className="v">{c.diff == null ? "—" : signed(c.diff)}</div>
          <div className="d">
            {c.ci95
              ? `entre ${signed(c.ci95[0])} y ${signed(c.ci95[1])} con 95 % de confianza`
              : "no se calculó: faltan datos"}
            {c.diffPct != null && c.unit === "min"
              ? ` · ${c.diffPct > 0 ? "+" : ""}${fmt1(c.diffPct)} % sobre el valor de antes`
              : ""}
          </div>
        </div>
      </div>
      <div>
        <h4>¿Son comparables los dos periodos?</h4>
        <ul className="checks">
          {c.checks.map((k) => (
            <li key={k.id} className={k.ok ? "ok" : "bad"}>
              <span aria-hidden="true">{k.ok ? "✓" : "✗"}</span>{" "}
              <strong>{k.label}:</strong>{" "}
              {k.id === "trucks"
                ? `${fmt1(k.base)} volquetes activos por día antes y ${fmt1(k.next)} después (cambio ${pctText(k.distance)}; máximo ${pctText(k.tolerance)}).`
                : k.id === "material"
                  ? `viajes con mineral ${pctText(k.base)} antes y ${pctText(k.next)} después (cambio ${fmt0(100 * k.distance)} ${Math.round(100 * k.distance) === 1 ? "punto" : "puntos"}; máximo ${fmt0(100 * k.tolerance)}).`
                  : `la mezcla cambió ${pctText(k.distance)} (máximo ${pctText(k.tolerance)}).`}
              {!k.ok && " Fuera de tolerancia."}
            </li>
          ))}
        </ul>
        <p className="small muted">Se compara solo: {c.scope}.</p>
      </div>
      <details>
        <summary className="small">Detalle técnico</summary>
        <ul className="plain small" style={{ marginTop: 8 }}>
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
      </details>
      {src && <Src k={src} />}
    </div>
  );
}
