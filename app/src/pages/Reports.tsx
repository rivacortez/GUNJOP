/* Deterministic one-page brief per role: same data, same template, no generated prose. */
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Panel,
  PageHead,
  Status,
  Tile,
  type Tone,
} from "../components/brecha";
import { PERIOD_LABEL, baseline, catalogue, type KpiId } from "../data";
import {
  indicatorText,
  stateLabel,
  useActions,
  type ActionState,
} from "../domain/actions";
import { caseById } from "../domain/cases";
import { ROLE_HOME, decisionFor } from "../domain/decisions";
import { DECISION_LABEL, useLoop, type DecisionVerdict } from "../domain/loop";
import { ROLES, type RoleId } from "../domain/roles";
import { fmtDate, formatKpi } from "../lib/format";
import { CASE_SRC, sourceText } from "../lib/sources";

const ACTION_TONE: Record<ActionState, Tone> = {
  pendiente: "neutral",
  en_curso: "warning",
  hecho: "good",
  verificado: "good",
};
const VERDICT_TONE: Record<DecisionVerdict, Tone> = {
  aprobar: "good",
  postergar: "warning",
  rechazar: "neutral",
};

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
        lede="Elige tu rol: verás qué decidir, qué depende de ti y cómo sabrás si funcionó."
      />
      <ul className="m-0 grid list-none divide-y rounded-lg border bg-card p-0">
        {ROLES.map((x) => (
          <li
            key={x.id}
            className="relative grid gap-0.5 px-4 py-3 focus-within:bg-accent hover:bg-accent/50"
          >
            <h2 className="text-base">
              <a
                href={`#/reportes/${x.id}`}
                className="text-foreground no-underline after:absolute after:inset-0 after:content-[''] hover:underline"
              >
                {x.name}
                <span className="sr-only">: abrir reporte</span>
              </a>
            </h2>
            <p className="m-0 text-sm text-muted-foreground">
              {ROLE_HOME[x.id].title}
            </p>
          </li>
        ))}
      </ul>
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
    <article className="report stack gap-5">
      <div className="row no-print">
        <a href="#/reportes" className="inline-flex min-h-11 items-center">
          ← Todos los reportes
        </a>
        <Button
          type="button"
          className="no-print ml-auto min-h-11"
          onClick={() => window.print()}
        >
          Imprimir o guardar PDF
        </Button>
      </div>

      <header className="page-head">
        <div className="eyebrow">
          brecha. · reporte para {role.name} · {role.question}
        </div>
        <h1>{h.title}</h1>
        <p className="small muted">
          Datos: {PERIOD_LABEL} · emitido el {TODAY}. Datos agregados; su
          publicación requiere autorización del titular de los datos.
        </p>
      </header>

      <Panel variant="plain" aria-label="Lo que importa">
        <div className="tiles">
          {h.numbers.map((n) => (
            <Tile key={n.label} k={n.label} v={n.display} />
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
      </Panel>

      <Panel variant="plain" aria-labelledby="r-dec">
        <h2 id="r-dec">Decisiones a considerar</h2>
        <ol className="plan">
          {h.focus.map((c) => {
            const d = decisionFor(c);
            const l = loops[c]?.decision;
            return (
              <li key={c}>
                <strong>{d.question}</strong> Recomendación: {d.recommendation}.{" "}
                <span className="ml-1 whitespace-nowrap">
                  {l ? (
                    <Status tone={VERDICT_TONE[l.verdict]}>
                      {DECISION_LABEL[l.verdict]} · {fmtDate(l.date)}
                    </Status>
                  ) : (
                    <Status tone="neutral">Pendiente</Status>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      </Panel>

      {showTiers && (
        <Panel variant="plain" aria-labelledby="r-tier">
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
        </Panel>
      )}

      <Panel variant="plain" aria-labelledby="r-do">
        <h2 id="r-do">Lo que depende de ti</h2>
        {mine.length ? (
          <ul className="m-0 grid list-none divide-y rounded-lg border bg-card p-0">
            {mine.map((a) => (
              <li key={a.id} className="grid gap-1 px-4 py-3">
                <span className="font-medium">{a.title}</span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <Status tone={ACTION_TONE[a.state]}>
                    {stateLabel(a.state)}
                  </Status>
                  <span className="whitespace-nowrap">
                    {a.due ? fmtDate(a.due) : "Sin fecha"}
                  </span>
                  <span>Indicador: {indicatorText(a)}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small muted">
            No tienes acciones asignadas; participas como apoyo de las
            decisiones de arriba.
          </p>
        )}
      </Panel>

      <Panel variant="plain" aria-labelledby="r-kpi">
        <h2 id="r-kpi">Indicadores a vigilar</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead scope="col">Indicador</TableHead>
              <TableHead scope="col" className="n">
                Línea base
              </TableHead>
              <TableHead scope="col" className="n">
                Meta
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {kpiIds.slice(0, 6).map((k) => (
              <TableRow key={k}>
                <TableCell>{catalogue[k].label}</TableCell>
                <TableCell className="n">
                  {formatKpi(baseline.overall[k], catalogue[k].unit)}
                </TableCell>
                <TableCell className="n">
                  {catalogue[k].direction === "max" ? "≤ " : "≥ "}
                  {formatKpi(catalogue[k].target, catalogue[k].unit)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      <Panel variant="plain" aria-labelledby="r-open">
        <h2 id="r-open">Lo que todavía no sabemos</h2>
        <ul className="plain small">
          {h.focus.slice(0, 3).map((c) => {
            const u = caseById(c)?.unknowns[0];
            return u ? <li key={c}>{u}</li> : null;
          })}
        </ul>
      </Panel>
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
