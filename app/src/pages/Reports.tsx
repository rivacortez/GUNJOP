/* Deterministic one-page brief per role: same data, same template, no generated prose. */
import { PageHead } from "../components/ui";
import { PERIOD_LABEL, baseline, catalogue, type KpiId } from "../data";
import { indicatorText, stateLabel, useActions } from "../domain/actions";
import { caseById } from "../domain/cases";
import { ROLE_HOME, decisionFor } from "../domain/decisions";
import { DECISION_LABEL, useLoop } from "../domain/loop";
import { ROLES, type RoleId } from "../domain/roles";
import { formatKpi } from "../lib/format";
import { CASE_SRC, sourceText } from "../lib/sources";

// Read once at load: render must stay pure.
const TODAY = new Date().toLocaleDateString("es-PE", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export default function Reports({ role }: { role?: string }) {
  const r = ROLES.find((x) => x.id === role);
  if (r) return <RoleReport id={r.id} />;
  return (
    <>
      <PageHead
        eyebrow="Reportes por rol"
        title="Una hoja por rol, lista para imprimir"
        lede="Cada reporte usa los mismos datos y la misma plantilla: lo que importa a ese rol, qué decisión considerar, qué depende de él, cómo sabrá si funcionó y qué sigue siendo incierto. Usa «Imprimir o guardar PDF»."
      />
      <div className="grid-3">
        {ROLES.map((x) => (
          <a
            key={x.id}
            href={`#/reportes/${x.id}`}
            className="card stack report-link"
          >
            <h2>{x.name}</h2>
            <p className="sub">{ROLE_HOME[x.id].title}</p>
            <span className="small">Abrir reporte →</span>
          </a>
        ))}
      </div>
    </>
  );
}

function RoleReport({ id }: { id: RoleId }) {
  const role = ROLES.find((x) => x.id === id)!;
  const h = ROLE_HOME[id];
  const { actions } = useActions();
  const { loops } = useLoop();
  const mine = actions.filter((a) => a.owner === id);
  const kpiIds = [
    ...new Set(h.focus.flatMap((c) => caseById(c)?.kpis ?? [])),
  ] as KpiId[];
  const showTiers = h.focus.includes("registro");

  return (
    <article className="report stack">
      <div className="row no-print">
        <a href="#/reportes">← Todos los reportes</a>
        <button
          type="button"
          className="btn primary"
          style={{ marginLeft: "auto" }}
          onClick={() => window.print()}
        >
          Imprimir o guardar PDF
        </button>
      </div>

      <header className="page-head">
        <div className="eyebrow">
          brecha. · reporte para {role.name} · {role.question}
        </div>
        <h1>{h.title}</h1>
        <p className="small muted">
          Datos: {PERIOD_LABEL} · emitido el {TODAY} · datos agregados; su
          publicación está sujeta a autorización del titular de los datos
        </p>
      </header>

      <section className="card stack" aria-label="Lo que importa">
        <div className="tiles">
          {h.numbers.map((n) => (
            <div key={n.label} className="tile">
              <div className="k">{n.label}</div>
              <div className="v">{n.display}</div>
            </div>
          ))}
        </div>
        {h.numbersNote && <p className="small muted">{h.numbersNote}</p>}
        <dl className="qa">
          <dt>¿Por qué importa?</dt>
          <dd>{h.why}</dd>
          <dt>¿Qué hacer?</dt>
          <dd>{h.todo}</dd>
          <dt>¿Cómo sabrás si funcionó?</dt>
          <dd>{h.howKnow}</dd>
        </dl>
      </section>

      <section className="card stack" aria-labelledby="r-dec">
        <h2 id="r-dec">Decisiones a considerar</h2>
        <ol className="plan">
          {h.focus.map((c) => {
            const d = decisionFor(c);
            const l = loops[c]?.decision;
            return (
              <li key={c}>
                <strong>{d.question}</strong> Recomendación: {d.recommendation}.{" "}
                <span className="muted">
                  Estado:{" "}
                  {l ? `${DECISION_LABEL[l.verdict]} (${l.date})` : "pendiente"}
                  .
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {showTiers && (
        <section className="card stack" aria-labelledby="r-tier">
          <h2 id="r-tier">Qué tan firme es la evidencia del caso 001</h2>
          <ul className="plain small">
            <li>
              <strong>
                Existe una discrepancia entre el registro de despacho y la
                balanza de los volquetes.
              </strong>{" "}
              Respaldo: directamente observable.
            </li>
            <li>
              <strong>
                La balanza parece representar mejor las variaciones de carga.
              </strong>{" "}
              Respaldo: evidencia indirecta (combustible con prueba de control y
              errores agrupados; densidad del material).
            </li>
            <li>
              <strong>La balanza mide correctamente el peso absoluto.</strong>{" "}
              Respaldo: pendiente de calibración independiente (pesaje en
              balanza de plataforma).
            </li>
          </ul>
        </section>
      )}

      <section className="card stack" aria-labelledby="r-do">
        <h2 id="r-do">Lo que depende de ti</h2>
        {mine.length ? (
          <table>
            <thead>
              <tr>
                <th scope="col">Acción</th>
                <th scope="col">Indicador</th>
                <th scope="col">Estado</th>
                <th scope="col">Fecha límite</th>
              </tr>
            </thead>
            <tbody>
              {mine.map((a) => (
                <tr key={a.id}>
                  <td>{a.title}</td>
                  <td>{indicatorText(a)}</td>
                  <td>{stateLabel(a.state)}</td>
                  <td>{a.due || "sin fecha"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="small muted">
            No tienes acciones asignadas; participas como apoyo de las
            decisiones de arriba.
          </p>
        )}
      </section>

      <section className="card stack" aria-labelledby="r-kpi">
        <h2 id="r-kpi">Indicadores a vigilar</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Indicador</th>
              <th scope="col" className="n">
                Línea base
              </th>
              <th scope="col" className="n">
                Meta
              </th>
            </tr>
          </thead>
          <tbody>
            {kpiIds.slice(0, 6).map((k) => (
              <tr key={k}>
                <td>{catalogue[k].label}</td>
                <td className="n">
                  {formatKpi(baseline.overall[k], catalogue[k].unit)}
                </td>
                <td className="n">
                  {catalogue[k].direction === "max" ? "≤ " : "≥ "}
                  {formatKpi(catalogue[k].target, catalogue[k].unit)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card stack" aria-labelledby="r-open">
        <h2 id="r-open">Lo que todavía no sabemos</h2>
        <ul className="plain small">
          {h.focus.slice(0, 3).map((c) => {
            const u = caseById(c)?.unknowns[0];
            return u ? <li key={c}>{u}</li> : null;
          })}
        </ul>
      </section>
      <p className="small muted">
        ¿De dónde sale?{" "}
        {sourceText([
          ...new Set([
            ...h.src,
            ...h.focus.flatMap((c) => CASE_SRC[c]),
            "baseline" as const,
          ]),
        ])}
        .
      </p>
    </article>
  );
}
