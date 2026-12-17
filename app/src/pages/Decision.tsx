/* One pending decision, as a closed loop:
   Descubrimiento → Demostración → Decisión → Intervención → Medición → Aprendizaje.
   Statistics are backing, never the product: plain answers first, evidence below. */
import { useState } from "react";
import { ComparisonView } from "../components/Comparison";
import {
  Badge,
  CertaintyBadge,
  PageHead,
  PriorityBadge,
  Src,
} from "../components/ui";
import { RELEVO, RELEVO_DEFINITION, baseline, catalogue, demoLoop } from "../data";
import {
  STATES,
  indicatorText,
  useActions,
  type ActionState,
} from "../domain/actions";
import {
  CERTAINTY_LABEL,
  caseById,
  type CaseId,
  type Certainty,
} from "../domain/cases";
import { SIX_QUESTIONS, decisionFor } from "../domain/decisions";
import {
  DECISION_LABEL,
  LEARNING_LABEL,
  STAGES,
  currentStage,
  stageDone,
  useLoop,
  type DecisionVerdict,
  type LearningVerdict,
  type StageId,
} from "../domain/loop";
import {
  PROTOCOLS,
  RELEVO_CEIL_T,
  RELEVO_CEIL_TRIPS,
  RELEVO_NORMAL_MIN,
  RELEVO_REF_MIN,
  protocolText,
  relevoTarget,
} from "../domain/protocols";
import { ROLES, roleById, type RoleId } from "../domain/roles";
import { fmt0, fmt1, fmt2, formatKpi, kt } from "../lib/format";
import { CASE_SRC } from "../lib/sources";
import { hashParam, useRole } from "../lib/store";
import { CASE_METRIC, type Comparison } from "../verify/compare";
import { runAsync } from "../verify/client";
import { CaseChart } from "./CaseCharts";

const demo = demoLoop as {
  note: string;
  baselineLabel: string;
  nextLabel: string;
  cutoff: string;
  results: Partial<Record<CaseId, Comparison>>;
};

const TODAY = new Date().toISOString().slice(0, 10);
const certTone = (c: Certainty) =>
  c === "alta" ? "good" : c === "media" ? "warning" : "serious";

export default function Decision({ id }: { id: string }) {
  const c = caseById(id);
  const [stage, setStage] = useState<StageId | null>(
    () => (hashParam("etapa") as StageId | null) ?? null,
  );
  const { loops, log } = useLoop();
  if (!c) {
    return (
      <PageHead eyebrow="Decisión" title="Decisión no encontrada">
        <a href="#/">Volver al inicio</a>
      </PageHead>
    );
  }
  const d = decisionFor(c.id);
  const loop = loops[c.id];
  const active = stage ?? currentStage(loop);
  const caseLog = log.filter((e) => e.caseId === c.id);

  return (
    <>
      <nav className="small no-print" aria-label="Ruta">
        <a href="#/">Inicio</a> / Caso {c.number}
      </nav>
      <PageHead
        eyebrow={`Decisión pendiente · Caso ${c.number} · ${c.title}`}
        title={d.question}
      >
        <div className="row">
          <PriorityBadge priority={c.priority} label={c.priorityLabel} />
          <CertaintyBadge certainty={c.certainty} />
          <span className="small muted">Responsable: {c.ownerLabel}</span>
        </div>
      </PageHead>

      <section className="card recommendation" aria-labelledby="rec">
        <div className="eyebrow" id="rec">
          Decisión recomendada
        </div>
        <p className="rec-title">{d.recommendation}</p>
        <p className="muted">{d.recommendationDetail}</p>
      </section>

      <section className="six" aria-label="Seis preguntas">
        {SIX_QUESTIONS.map((q) => (
          <div key={q.key} className="six-item">
            <h3>{q.q}</h3>
            <p>{d.answers[q.key]}</p>
          </div>
        ))}
      </section>
      <Src
        k={[...CASE_SRC[c.id], "catalogue"]}
        label="¿De dónde salen estas cifras?"
      />

      <nav className="stepper no-print" aria-label="Ciclo de la decisión">
        <ol>
          {STAGES.map((s, i) => (
            <li key={s.id}>
              <button
                type="button"
                aria-current={active === s.id ? "step" : undefined}
                className={stageDone(loop, s.id) ? "done" : ""}
                onClick={() => setStage(s.id)}
              >
                <span className="num" aria-hidden="true">
                  {stageDone(loop, s.id) ? "✓" : i + 1}
                </span>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <section className="card stack stage" aria-live="polite">
        {active === "descubrimiento" && <Discovery id={c.id} />}
        {active === "demostracion" && <Demonstration id={c.id} />}
        {active === "decision" && <DecideStep id={c.id} />}
        {active === "intervencion" && <InterveneStep id={c.id} />}
        {active === "medicion" && <MeasureStep id={c.id} />}
        {active === "aprendizaje" && <LearnStep id={c.id} />}
      </section>

      <section className="card stack" aria-labelledby="log">
        <h2 id="log">Bitácora de esta decisión</h2>
        {caseLog.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Cuándo</th>
                  <th scope="col">Quién</th>
                  <th scope="col">Etapa</th>
                  <th scope="col">Qué</th>
                  <th scope="col">Por qué</th>
                </tr>
              </thead>
              <tbody>
                {[...caseLog].reverse().map((e) => (
                  <tr key={e.id}>
                    <td>{e.when.slice(0, 16).replace("T", " ")}</td>
                    <td>{roleById(e.role).name}</td>
                    <td>{STAGES.find((s) => s.id === e.stage)?.label}</td>
                    <td>{e.what}</td>
                    <td>{e.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="small muted">
            Todavía no hay registros. Cada decisión, intervención, medición y
            aprendizaje queda anotado aquí (quién, qué, por qué, cuándo).
          </p>
        )}
        <a className="small" href="#/bitacora">
          Ver la bitácora completa, exportar o importar →
        </a>
      </section>
    </>
  );
}

function Discovery({ id }: { id: CaseId }) {
  const c = caseById(id)!;
  return (
    <>
      <h2>Descubrimiento: ¿qué está pasando?</h2>
      {c.whatHappens.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      <div className="tiles">
        {c.impact.map((it) => (
          <div key={it.label} className="tile">
            <div className="k">{it.label}</div>
            <div className="v">{it.value}</div>
            {it.note && <div className="d">{it.note}</div>}
          </div>
        ))}
      </div>
      <Src k={CASE_SRC[id]} />
    </>
  );
}

function Demonstration({ id }: { id: CaseId }) {
  const c = caseById(id)!;
  return (
    <>
      <h2>Demostración: ¿por qué confiar?</h2>
      <p className="sub">
        Cada evidencia indica su respaldo: alto (observable y reproducible),
        medio (evidencia indirecta) o condicionado (depende de un dato que la
        operación debe confirmar).
      </p>
      <div className="evidence">
        {c.evidence.map((e, i) => (
          <div key={i} className="evidence-item">
            <Badge tone={certTone(e.certainty)}>
              {CERTAINTY_LABEL[e.certainty]}
            </Badge>
            <div>
              {e.tier && <div className="eyebrow">{e.tier}</div>}
              <p>{e.text}</p>
              <p className="small muted">¿De dónde sale? {e.source}</p>
            </div>
          </div>
        ))}
      </div>
      <CaseChart id={id} />
      <h3>¿Qué no sabemos todavía?</h3>
      <ul className="plain">
        {c.unknowns.map((u, i) => (
          <li key={i}>{u}</li>
        ))}
      </ul>
      {c.notes?.map((n, i) => (
        <p key={i} className="callout info">
          {n}
        </p>
      ))}
      <details>
        <summary>Detalle técnico y fuentes reproducibles</summary>
        <dl className="qa" style={{ marginTop: 12 }}>
          {c.technical.map((t) => (
            <div key={t.label} style={{ display: "contents" }}>
              <dt>{t.label}</dt>
              <dd>{t.value}</dd>
            </div>
          ))}
        </dl>
        <ul className="plain small" style={{ marginTop: 12 }}>
          {c.sources.map((s) => (
            <li key={s.file}>
              <code>{s.file}</code> — {s.produces}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function RoleSelect({
  value,
  onChange,
  label,
}: {
  value: RoleId;
  onChange: (r: RoleId) => void;
  label: string;
}) {
  return (
    <label className="field">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as RoleId)}
      >
        {ROLES.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function DecideStep({ id }: { id: CaseId }) {
  const d = decisionFor(id);
  const { loops, setStage } = useLoop();
  const [viewRole] = useRole();
  const prev = loops[id]?.decision;
  const [verdict, setVerdict] = useState<DecisionVerdict>(
    prev?.verdict ?? "aprobar",
  );
  const [why, setWhy] = useState(prev?.justification ?? "");
  const [role, setRole] = useState<RoleId>(
    prev?.role ?? (viewRole === "todos" ? "gerente" : viewRole),
  );
  const [date, setDate] = useState(prev?.date ?? TODAY);
  const [error, setError] = useState("");
  return (
    <>
      <h2>Decisión</h2>
      <p>
        Recomendación: <strong>{d.recommendation}</strong>. Tú decides:
        aprobar, postergar o rechazar. La justificación es obligatoria y queda
        en la bitácora.
      </p>
      {prev && (
        <p className="callout info">
          Decisión registrada: <strong>{DECISION_LABEL[prev.verdict]}</strong>{" "}
          por {roleById(prev.role).name} el {prev.date}. «{prev.justification}»
        </p>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (why.trim().length < 10) {
            setError("Escribe una justificación (al menos 10 caracteres).");
            return;
          }
          setError("");
          setStage(
            id,
            "decision",
            { verdict, justification: why.trim(), role, date },
            {
              stage: "decision",
              role,
              what: `Decisión: ${DECISION_LABEL[verdict]}`,
              why: why.trim(),
            },
          );
        }}
      >
        <fieldset className="radio-row">
          <legend>¿Qué decide?</legend>
          {(["aprobar", "postergar", "rechazar"] as DecisionVerdict[]).map(
            (v) => (
              <label key={v} className="radio">
                <input
                  type="radio"
                  name="verdict"
                  value={v}
                  checked={verdict === v}
                  onChange={() => setVerdict(v)}
                />
                {v === "aprobar"
                  ? "Aprobar"
                  : v === "postergar"
                    ? "Postergar"
                    : "Rechazar"}
              </label>
            ),
          )}
        </fieldset>
        <label className="field">
          Justificación (obligatoria)
          <textarea
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            required
            aria-invalid={error ? true : undefined}
            placeholder="Por qué se decide esto, con qué condiciones"
          />
        </label>
        <div className="action-meta">
          <RoleSelect
            value={role}
            onChange={setRole}
            label="Quién decide (rol)"
          />
          <label className="field">
            Fecha
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </label>
        </div>
        {error && (
          <p
            role="alert"
            className="small"
            style={{ color: "var(--critical)" }}
          >
            {error}
          </p>
        )}
        <div>
          <button type="submit" className="btn primary">
            Registrar decisión
          </button>
        </div>
      </form>
    </>
  );
}

function InterveneStep({ id }: { id: CaseId }) {
  const p = PROTOCOLS[id];
  const { loops, setStage } = useLoop();
  const { actions, update } = useActions();
  const prev = loops[id]?.intervention;
  const decided = loops[id]?.decision;
  const [pct, setPct] = useState(25);
  const [copied, setCopied] = useState("");
  const [procedure, setProcedure] = useState(prev?.procedure ?? p.title);
  const [owner, setOwner] = useState<RoleId>(prev?.owner ?? p.owner);
  const [from, setFrom] = useState(prev?.from ?? "");
  const [to, setTo] = useState(prev?.to ?? "");
  const t = relevoTarget(pct / 100);
  const mine = actions.filter((a) => a.caseId === id);
  const copy = async () => {
    const text = protocolText(id, p.slider ? pct / 100 : undefined);
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Propuesta copiada al portapapeles.");
    } catch {
      setCopied(
        "No se pudo copiar automáticamente; selecciona el texto de la vista previa.",
      );
    }
  };
  return (
    <>
      <h2>Intervención</h2>
      {!decided || decided.verdict !== "aprobar" ? (
        <p className="callout warn">
          La decisión aún no está aprobada. Puedes preparar la propuesta, pero la
          intervención solo debería empezar con una decisión aprobada.
        </p>
      ) : null}

      <div className="protocol">
        <div className="eyebrow">Propuesta de intervención · borrador</div>
        <h3>{p.title}</h3>
        <p>
          <strong>Responsable sugerido:</strong> {p.ownerLabel}
        </p>
        <p>
          <strong>Objetivo:</strong> {p.objective}
        </p>
        {p.slider && (
          <div className="stack">
            <label className="field">
              Objetivo de reducción del exceso de tiempo
              <div className="slider-row">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={pct}
                  onChange={(e) => setPct(Number(e.target.value))}
                  aria-valuetext={`${pct} %`}
                />
                <output className="big-out">{pct} %</output>
              </div>
            </label>
            <div className="tiles">
              <div className="tile">
                <div className="k">Retorno durante el relevo</div>
                <div className="v">{fmt1(RELEVO_REF_MIN)} min</div>
                <div className="d">
                  {RELEVO_DEFINITION} · retorno habitual {fmt1(RELEVO_NORMAL_MIN)} min · 06 h:{" "}
                  {fmt1(RELEVO.h06Min)} min · 18 h: {fmt1(RELEVO.h18Min)} min
                </div>
              </div>
              <div className="tile">
                <div className="k">Retorno objetivo</div>
                <div className="v">{fmt2(t.targetMin)} min</div>
                <div className="d">
                  {fmt1(RELEVO_REF_MIN)} − {pct} % × ({fmt1(RELEVO_REF_MIN)} −{" "}
                  {fmt1(RELEVO_NORMAL_MIN)})
                </div>
              </div>
              <div className="tile">
                <div className="k">Viajes por mes</div>
                <div className="v">{fmt0(t.trips)}</div>
                <div className="d">
                  de un techo teórico de {fmt0(RELEVO_CEIL_TRIPS)}
                </div>
              </div>
              <div className="tile">
                <div className="k">Tonelaje por mes</div>
                <div className="v">{kt(t.tonnes)}</div>
                <div className="d">
                  de un techo teórico de {kt(RELEVO_CEIL_T)}
                </div>
              </div>
            </div>
            <Src k={["shift", "simulator"]} />
          </div>
        )}
        <h4>Pasos</h4>
        <ol className="plan">
          {p.steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <h4>
          Condiciones para evaluar {p.slider ? "el piloto" : "la intervención"}
        </h4>
        <ul className="plain">
          {p.conditions.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        {!p.slider && <Src k={CASE_SRC[id]} />}
        <div className="row">
          <button type="button" className="btn" onClick={() => void copy()}>
            Copiar propuesta de intervención
          </button>
          {copied && (
            <span role="status" className="small">
              {copied}
            </span>
          )}
        </div>
        <p className="small muted">
          Escenario teórico, sujeto a validación operacional.
        </p>
      </div>

      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!procedure.trim() || !from || !to) return;
          setStage(
            id,
            "intervention",
            { procedure: procedure.trim(), owner, from, to },
            {
              stage: "intervencion",
              role: owner,
              what: `Intervención definida: ${procedure.trim()} (${from} a ${to})`,
              why: p.objective,
            },
          );
        }}
      >
        <h3>Registrar la intervención</h3>
        <label className="field">
          Procedimiento
          <textarea
            value={procedure}
            onChange={(e) => setProcedure(e.target.value)}
            required
          />
        </label>
        <div className="action-meta">
          <RoleSelect value={owner} onChange={setOwner} label="Responsable" />
          <label className="field">
            Inicio del periodo de evaluación
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              required
            />
          </label>
          <label className="field">
            Fin del periodo de evaluación
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              required
            />
          </label>
        </div>
        <div>
          <button type="submit" className="btn primary">
            Registrar intervención
          </button>
        </div>
        {prev && (
          <p className="small muted">
            Registrada: {prev.procedure} · {roleById(prev.owner).name} ·{" "}
            {prev.from} a {prev.to}
          </p>
        )}
      </form>

      <h3>Acciones de esta decisión</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Acción</th>
              <th scope="col">Responsable</th>
              <th scope="col">Indicador</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {mine.map((a) => (
              <tr key={a.id}>
                <td>{a.title}</td>
                <td>{a.ownerLabel}</td>
                <td>{indicatorText(a)}</td>
                <td>
                  <select
                    aria-label={`Estado de: ${a.title}`}
                    value={a.state}
                    onChange={(e) =>
                      update(a.id, { state: e.target.value as ActionState })
                    }
                  >
                    {STATES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a className="small" href={`#/acciones?caso=${id}`}>
        Ver en el centro de acciones →
      </a>
    </>
  );
}

function MeasureStep({ id }: { id: CaseId }) {
  const metric = CASE_METRIC[id];
  const { loops, setStage } = useLoop();
  const intervention = loops[id]?.intervention;
  const saved = loops[id]?.measurement;
  const [cutoff, setCutoff] = useState(intervention?.from || demo.cutoff);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ c: Comparison; name: string } | null>(
    null,
  );
  const demoResult = demo.results[id];
  const d = decisionFor(id);

  const load = async (f: File | undefined) => {
    if (!f || !metric) return;
    setBusy(true);
    setError("");
    try {
      const c = await runAsync<Comparison>({
        kind: "compare",
        text: await f.text(),
        name: f.name,
        cutoff,
        metric,
      });
      setResult({ c, name: f.name });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2>Medición</h2>
      <p>
        {d.answers.funciono} Línea base actual:{" "}
        {formatKpi(baseline.overall[d.kpi], catalogue[d.kpi].unit)}
        {d.kpi === "relevo_return_min" ? ` (${RELEVO_DEFINITION})` : ""}.
      </p>
      {!metric ? (
        <p className="callout warn">
          Este indicador requiere telemetría: genere el periodo nuevo con{" "}
          <code>python -I analysis/verify.py --db --from … --to …</code> y
          cárguelo en el <a href="#/verificador">verificador</a>.
        </p>
      ) : (
        <>
          <p className="sub">
            Carga un CSV de ciclos que incluya el periodo anterior y el
            posterior a la intervención. Brecha lo separa en la fecha de inicio
            y compara en condiciones comparables (misma franja horaria, rutas,
            volquetes activos y mezcla de material). Se procesa en este
            navegador; no se envía a ningún servidor.
          </p>
          <div className="row">
            <label className="field">
              Inicio de la intervención (separa antes y después)
              <input
                type="date"
                value={cutoff}
                onChange={(e) => setCutoff(e.target.value)}
              />
            </label>
            <label className="btn">
              Cargar CSV de ciclos
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => void load(e.target.files?.[0])}
              />
            </label>
          </div>
          {busy && (
            <p role="status" className="small">
              Comparando…
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="small"
              style={{ color: "var(--critical)" }}
            >
              {error}
            </p>
          )}
          {result && (
            <div className="stack">
              <h3>Resultado con {result.name}</h3>
              <ComparisonView c={result.c} />
              <div>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() =>
                    setStage(
                      id,
                      "measurement",
                      {
                        comparison: result.c,
                        source: result.name,
                        date: TODAY,
                      },
                      {
                        stage: "medicion",
                        role: intervention?.owner ?? "gerente",
                        what: `Medición: ${result.c.verdictLabel}`,
                        why: `${result.name}, corte ${cutoff}`,
                      },
                    )
                  }
                >
                  Guardar esta medición en la decisión
                </button>
              </div>
            </div>
          )}
          {saved && !result && (
            <div className="stack">
              <h3>
                Medición guardada ({saved.source}, {saved.date})
              </h3>
              <ComparisonView c={saved.comparison} />
            </div>
          )}
          {!saved && !result && (
            <p className="callout info">
              Periodo nuevo: esperando datos. Brecha no muestra un «después»
              hasta que cargas ciclos nuevos.
            </p>
          )}
        </>
      )}

      {demoResult && (
        <section className="demo stack" aria-labelledby="demo">
          <div className="eyebrow" id="demo">
            Comprobación retrospectiva con datos históricos
          </div>
          <p className="callout warn">{demo.note}</p>
          <p className="small">
            Antes: {demo.baselineLabel}. Después: {demo.nextLabel}. Calculado
            con el mismo código que usa el verificador al cargar un CSV.
          </p>
          <ComparisonView c={demoResult} src={["demo"]} />
        </section>
      )}
    </>
  );
}

function LearnStep({ id }: { id: CaseId }) {
  const { loops, setStage, restart } = useLoop();
  const [viewRole] = useRole();
  const prev = loops[id]?.learning;
  const m = loops[id]?.measurement;
  const [verdict, setVerdict] = useState<LearningVerdict>(
    prev?.verdict ?? "mantener",
  );
  const [why, setWhy] = useState(prev?.rationale ?? "");
  const [role, setRole] = useState<RoleId>(
    prev?.role ?? (viewRole === "todos" ? "gerente" : viewRole),
  );
  return (
    <>
      <h2>Aprendizaje</h2>
      <p>
        ¿Qué hacemos con la intervención? Una intervención que no funcionó
        también se registra: es aprendizaje operacional.
        {m
          ? ` Resultado medido: ${m.comparison.verdictLabel}.`
          : " Aún no hay una medición guardada."}
      </p>
      {prev && (
        <p className="callout info">
          Registrado: <strong>{LEARNING_LABEL[prev.verdict]}</strong> (
          {roleById(prev.role).name}, {prev.date}). «{prev.rationale}»
        </p>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (why.trim().length < 10) return;
          setStage(
            id,
            "learning",
            { verdict, rationale: why.trim(), role, date: TODAY },
            {
              stage: "aprendizaje",
              role,
              what: LEARNING_LABEL[verdict],
              why: why.trim(),
            },
          );
        }}
      >
        <fieldset className="radio-row">
          <legend>Decisión sobre la intervención</legend>
          {(["mantener", "modificar", "descartar"] as LearningVerdict[]).map(
            (v) => (
              <label key={v} className="radio">
                <input
                  type="radio"
                  name="learn"
                  value={v}
                  checked={verdict === v}
                  onChange={() => setVerdict(v)}
                />
                {LEARNING_LABEL[v]}
              </label>
            ),
          )}
        </fieldset>
        <label className="field">
          Fundamento (obligatorio)
          <textarea
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            required
            minLength={10}
            placeholder="Qué se aprendió y por qué se decide esto"
          />
        </label>
        <RoleSelect
          value={role}
          onChange={setRole}
          label="Quién lo registra (rol)"
        />
        <div className="row">
          <button type="submit" className="btn primary">
            Registrar aprendizaje
          </button>
          {prev && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                restart(
                  id,
                  role,
                  `Nueva vuelta después de: ${LEARNING_LABEL[prev.verdict]}`,
                )
              }
            >
              Volver a Descubrir (nueva vuelta)
            </button>
          )}
        </div>
      </form>
    </>
  );
}
