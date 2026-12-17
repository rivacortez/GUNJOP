/* A discovery turned into a decision. Same three phases as the built-in cases
   (Decidir → Ejecutar → Medir) but generic: the content comes from the agent's finding,
   not from the bundled cases. The agent proposes; the human edits and registers it.
   Nothing is marked as successful without verifier evidence ("sin verificar"). */
import { Upload } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Certainty as CertaintyMark,
  EmptyState,
  PageHead,
  Panel,
  RadioChoices,
  Severity,
  Tile,
} from "../components/brecha";
import { ComparisonView } from "../components/Comparison";
import { Field, RoleSelect } from "../components/form";
import { sendFeedback } from "../data/discoveriesFeed";
import {
  CERTAINTY_LEVEL,
  SEVERITY_LEVEL,
  agentLogWhat,
  decisionOutcome,
  decisionSeed,
  feedbackBody,
  formatImpact,
  formatValue,
  learnedOutcome,
  outcomeFromComparison,
  textNotes,
  wasEdited,
  type Discovery,
} from "../domain/discoveries";
import { useDiscoveryRecords } from "../domain/discoveryStore";
import { caseById } from "../domain/cases";
import {
  DECISION_LABEL,
  useLoop,
  type DecisionVerdict,
} from "../domain/loop";
import { roleById, type RoleId } from "../domain/roles";
import { fmtDate } from "../lib/format";
import { fmtRange } from "../lib/range";
import { hashParam, useRole } from "../lib/store";
import { runAsync } from "../verify/client";
import { CASE_METRIC, type Comparison } from "../verify/compare";
import { DecisionLog, LearnSection, PhaseHead, Stepper } from "./Decision";
import { PHASES, firstOpenPhase, phaseLock, type PhaseId } from "../lib/phases";

const TODAY = new Date().toISOString().slice(0, 10);
const STAGE_PHASE: Record<string, PhaseId> = {
  decision: "decidir",
  demostracion: "decidir",
  intervencion: "ejecutar",
  medicion: "medir",
  aprendizaje: "medir",
};
const MIN = 10;

export default function DiscoveryDecision({ id }: { id: string }) {
  const { store } = useDiscoveryRecords();
  const { loops, log } = useLoop();
  const [picked, setPicked] = useState<PhaseId | null>(() => {
    const s = hashParam("etapa");
    return s && STAGE_PHASE[s] ? (STAGE_PHASE[s] ?? null) : null;
  });
  /** One line when the server did not take what we sent (the local record is kept). */
  const [syncMsg, setSyncMsg] = useState("");
  const sync = (p: Promise<string | null>) =>
    void p.then((msg) => setSyncMsg(msg ?? ""));
  const record = store.records[id];
  if (!record || (record.status !== "approved" && !loops[id]?.decision)) {
    return (
      <PageHead eyebrow="Decisión" title="Decisión no encontrada">
        <a href="#/descubrimientos">Volver a Descubrimientos</a>
      </PageHead>
    );
  }
  const d = record.discovery;
  const loop = loops[id];
  const active: PhaseId =
    picked && !phaseLock(loop, picked) ? picked : firstOpenPhase(loop);
  const go = (p: PhaseId) => {
    setPicked(p);
    window.scrollTo(0, 0);
  };
  return (
    <>
      <Breadcrumb className="no-print">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink href="#/">Inicio</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink href={`#/descubrimientos/${id}`}>
              Descubrimiento
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>Decisión</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <header className="page-head">
        <h1 className="max-w-[28ch] sm:max-w-[40ch]">{d.question}</h1>
        <div className="row gap-x-4">
          <Severity level={SEVERITY_LEVEL[d.priority]} />
          <CertaintyMark level={CERTAINTY_LEVEL[d.certainty]} />
          <span className="small muted">
            Propuesta del agente (rev {record.revision})
          </span>
        </div>
      </header>

      <Stepper loop={loop} active={active} onStep={go} />

      {syncMsg && (
        <p role="alert" className="small font-medium text-destructive">
          {syncMsg}
        </p>
      )}

      <section
        aria-label={`Fase: ${PHASES.find((p) => p.id === active)?.label}`}
        className="grid min-w-0 gap-8"
      >
        {active === "decidir" && (
          <Decide
            key="decidir"
            d={d}
            revision={record.revision}
            onApproved={() => go("ejecutar")}
            sync={sync}
          />
        )}
        {active === "ejecutar" && (
          <Execute
            key="ejecutar"
            d={d}
            revision={record.revision}
            onSaved={() => go("medir")}
          />
        )}
        {active === "medir" && (
          <Measure
            key="medir"
            d={d}
            onRestart={() => go("decidir")}
            sync={sync}
          />
        )}
      </section>

      <DecisionLog entries={log.filter((e) => e.caseId === id)} />
    </>
  );
}

/* ---------- Decidir ---------- */

function Decide({
  d,
  revision,
  onApproved,
  sync,
}: {
  d: Discovery;
  revision: number;
  onApproved: () => void;
  sync: (p: Promise<string | null>) => void;
}) {
  const { loops, setStage } = useLoop();
  const { act } = useDiscoveryRecords();
  const [viewRole] = useRole();
  const seed = decisionSeed(d);
  const prev = loops[d.id]?.decision;
  const [verdict, setVerdict] = useState<DecisionVerdict>(
    prev?.verdict ?? "aprobar",
  );
  const [statement, setStatement] = useState(prev?.statement ?? seed.statement);
  const [why, setWhy] = useState(prev?.justification ?? seed.justification);
  const [role, setRole] = useState<RoleId>(
    prev?.role ?? (viewRole === "todos" ? "gerente" : viewRole),
  );
  const [date, setDate] = useState(prev?.date ?? TODAY);
  const [error, setError] = useState("");
  const stId = useId();
  const whyId = useId();
  const dateId = useId();
  const notes = textNotes(d);
  return (
    <>
      <section className="grid gap-4">
        <PhaseHead title="¿Qué está pasando?">{d.summary}</PhaseHead>
        <div className="tiles">
          <Tile
            k={d.impact.label || "Impacto estimado"}
            v={formatImpact(d.impact)}
          />
          {d.figures.slice(0, 2).map((f) => (
            <Tile
              key={f.label}
              k={f.label}
              v={formatValue(f.value, f.unit)}
              d={f.note ?? undefined}
            />
          ))}
        </div>
        <a className="small w-fit" href={`#/descubrimientos/${d.id}`}>
          Ver el expediente de evidencia →
        </a>
      </section>

      <form
        className="grid max-w-2xl gap-4"
        aria-labelledby="decide-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (statement.trim().length < MIN || why.trim().length < MIN) {
            setError(
              `Completa la decisión y la justificación (al menos ${MIN} caracteres cada una).`,
            );
            return;
          }
          setError("");
          const edited = wasEdited(seed.statement, statement);
          setStage(
            d.id,
            "decision",
            {
              verdict,
              statement: statement.trim(),
              justification: why.trim(),
              role,
              date,
            },
            {
              stage: "decision",
              role,
              what: agentLogWhat(
                revision,
                decisionOutcome(verdict, edited),
                roleById(role).name,
              ),
              why: why.trim(),
            },
          );
          if (!prev) {
            if (verdict === "aprobar")
              sync(
                sendFeedback(
                  d.id,
                  feedbackBody("approve", why, role, {
                    edited_proposal: edited ? statement : undefined,
                  }),
                ),
              );
            else if (verdict === "rechazar") {
              act(d, "dismissed", role, { reason: why, force: true });
              sync(sendFeedback(d.id, feedbackBody("dismiss", why, role)));
            }
          }
          if (verdict === "aprobar") onApproved();
        }}
      >
        <Panel
          className="grid gap-4 border-l-4 border-l-primary"
          aria-labelledby="decide-form"
        >
          <div className="grid gap-1">
            <h2 id="decide-form" className="eyebrow">
              Propuesta del agente — revísala y edítala
            </h2>
            {notes.length > 0 && (
              <p className="small muted">{notes.join(" · ")}</p>
            )}
          </div>
          <Field label="Decisión" required htmlFor={stId}>
            <Textarea
              id={stId}
              rows={3}
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              required
            />
          </Field>
          <Field
            label="Justificación"
            required
            htmlFor={whyId}
            error={error}
            hint={
              <span className="tabular-nums">
                {why.trim().length} de {MIN} caracteres como mínimo
              </span>
            }
          >
            <Textarea
              id={whyId}
              rows={3}
              value={why}
              onChange={(e) => {
                setWhy(e.target.value);
                if (error) setError("");
              }}
              required
              aria-invalid={error ? true : undefined}
            />
          </Field>
        </Panel>
        <RadioChoices
          legend="¿Qué decides?"
          value={verdict}
          onChange={setVerdict}
          options={[
            { value: "aprobar", label: "Aprobar" },
            { value: "postergar", label: "Postergar" },
            { value: "rechazar", label: "Rechazar" },
          ]}
        />
        <div className="action-meta">
          <RoleSelect
            value={role}
            onChange={setRole}
            label="Quién decide (rol)"
          />
          <Field label="Fecha" required htmlFor={dateId}>
            <Input
              id={dateId}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
        </div>
        <div className="row">
          <Button type="submit">Registrar decisión</Button>
          {prev && (
            <span className="small muted">
              Registrada: {DECISION_LABEL[prev.verdict]} por{" "}
              {roleById(prev.role).name}, {fmtDate(prev.date)}
            </span>
          )}
        </div>
      </form>
    </>
  );
}

/* ---------- Ejecutar ---------- */

function Execute({
  d,
  revision,
  onSaved,
}: {
  d: Discovery;
  revision: number;
  onSaved: () => void;
}) {
  const { loops, setStage } = useLoop();
  const prev = loops[d.id]?.intervention;
  const decided = loops[d.id]?.decision;
  const [procedure, setProcedure] = useState(
    prev?.procedure ?? decided?.statement ?? d.recommended_decision,
  );
  const [owner, setOwner] = useState<RoleId>(
    prev?.owner ?? decided?.role ?? "gerente",
  );
  const [from, setFrom] = useState(prev?.from ?? TODAY);
  const [to, setTo] = useState(prev?.to ?? "");
  const procId = useId();
  const fromId = useId();
  const toId = useId();
  return (
    <form
      className="grid max-w-3xl gap-4"
      aria-labelledby="register-iv"
      onSubmit={(e) => {
        e.preventDefault();
        if (!procedure.trim() || !from || !to) return;
        setStage(
          d.id,
          "intervention",
          { procedure: procedure.trim(), owner, from, to },
          {
            stage: "intervencion",
            role: owner,
            what: `Intervención definida: ${procedure.trim()} (${fmtRange(from, to)})`,
            why: `Propuesta del agente (rev ${revision})`,
          },
        );
        onSaved();
      }}
    >
      <PhaseHead title="Ejecuta la decisión">
        Define qué se hará, quién responde y entre qué fechas se evalúa.
        {d.owner_suggested
          ? ` Responsable sugerido: ${d.owner_suggested}.`
          : ""}
      </PhaseHead>
      <h2 id="register-iv" className="sr-only">
        Registra la intervención
      </h2>
      <Field label="Procedimiento" required htmlFor={procId}>
        <Textarea
          id={procId}
          rows={3}
          value={procedure}
          onChange={(e) => setProcedure(e.target.value)}
          required
        />
      </Field>
      <div className="action-meta">
        <RoleSelect value={owner} onChange={setOwner} label="Responsable" />
        <Field label="Inicio de la evaluación" required htmlFor={fromId}>
          <Input
            id={fromId}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
        </Field>
        <Field label="Fin de la evaluación" required htmlFor={toId}>
          <Input
            id={toId}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            required
          />
        </Field>
      </div>
      <div className="row">
        <Button type="submit">Registrar intervención</Button>
        {prev && (
          <span className="small muted">
            Registrada: {roleById(prev.owner).name},{" "}
            {fmtRange(prev.from, prev.to)}
          </span>
        )}
      </div>
    </form>
  );
}

/* ---------- Medir ---------- */

function Measure({
  d,
  onRestart,
  sync,
}: {
  d: Discovery;
  onRestart: () => void;
  sync: (p: Promise<string | null>) => void;
}) {
  const { loops, setStage } = useLoop();
  const { learned } = useDiscoveryRecords();
  const loop = loops[d.id];
  const noteSaved = loop?.note;
  const measurement = loop?.measurement;
  const [text, setText] = useState(noteSaved?.text ?? "");
  const [role, setRole] = useState<RoleId>(
    noteSaved?.role ?? loop?.intervention?.owner ?? "gerente",
  );
  const [error, setError] = useState("");
  const noteId = useId();

  // The CSV verifier applies only when the finding maps to a built-in indicator.
  const mapped = d.known_case && caseById(d.known_case) ? d.known_case : null;
  const metric = mapped ? CASE_METRIC[mapped] : undefined;
  const [cutoff, setCutoff] = useState(loop?.intervention?.from ?? TODAY);
  const [busy, setBusy] = useState(false);
  const [vError, setVError] = useState("");
  const [result, setResult] = useState<{ c: Comparison; name: string } | null>(
    null,
  );
  const cutoffId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const load = async (f: File | undefined) => {
    if (!f || !metric) return;
    setBusy(true);
    setVError("");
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
      setVError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const verdictLabel = measurement?.comparison.verdictLabel;
  return (
    <>
      <section className="grid gap-4">
        <PhaseHead title="Mide si funcionó">
          {d.verification_method
            ? `Cómo verificarlo: ${d.verification_method}`
            : "Anota qué mediste y qué encontraste."}
        </PhaseHead>
        <form
          className="grid max-w-2xl gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length < MIN) {
              setError(`Escribe la medición (al menos ${MIN} caracteres).`);
              return;
            }
            setError("");
            setStage(
              d.id,
              "note",
              { text: text.trim(), role, date: TODAY },
              {
                stage: "medicion",
                role,
                what: "Medición anotada",
                why: text.trim(),
              },
            );
          }}
        >
          <Field
            label="Qué mediste"
            required
            htmlFor={noteId}
            error={error}
            hint="Indicador, periodo y resultado, con tus palabras."
          >
            <Textarea
              id={noteId}
              rows={3}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (error) setError("");
              }}
              aria-invalid={error ? true : undefined}
            />
          </Field>
          <div className="action-meta">
            <RoleSelect
              value={role}
              onChange={setRole}
              label="Quién mide (rol)"
            />
          </div>
          <div className="row">
            <Button type="submit" variant="outline">
              Guardar medición
            </Button>
            {noteSaved && (
              <span className="small muted">
                Guardada el {fmtDate(noteSaved.date)}
              </span>
            )}
          </div>
        </form>

        {metric ? (
          <div className="grid gap-3 border-t pt-4">
            <p className="small max-w-[68ch]">
              Este hallazgo coincide con un indicador del verificador. Carga los
              ciclos para compararlos antes y después.
            </p>
            <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
              <Field label="Inicio de la intervención" htmlFor={cutoffId}>
                <Input
                  id={cutoffId}
                  type="date"
                  value={cutoff}
                  onChange={(e) => setCutoff(e.target.value)}
                />
              </Field>
              <Button
                type="button"
                variant="outline"
                onClick={() => fileRef.current?.click()}
              >
                <Upload aria-hidden="true" />
                Cargar ciclos
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                aria-label="Archivo CSV de ciclos"
                onChange={(e) => {
                  void load(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <p className="small muted sm:pb-2">
                Se procesa en este navegador, no se envía a ningún servidor.
              </p>
            </div>
            {busy && (
              <p role="status" className="small">
                Comparando…
              </p>
            )}
            {vError && (
              <p role="alert" className="small font-medium text-destructive">
                {vError}
              </p>
            )}
            {result && (
              <div className="grid gap-4">
                <h3>Resultado con {result.name}</h3>
                <ComparisonView c={result.c} />
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setStage(
                        d.id,
                        "measurement",
                        {
                          comparison: result.c,
                          source: result.name,
                          date: TODAY,
                        },
                        {
                          stage: "medicion",
                          role: loop?.intervention?.owner ?? "gerente",
                          what: `Medición: ${result.c.verdictLabel}`,
                          why: `${result.name}, corte ${cutoff}`,
                        },
                      )
                    }
                  >
                    Guardar resultado del verificador
                  </Button>
                </div>
              </div>
            )}
            {measurement && !result && (
              <div className="grid gap-4">
                <h3>
                  Resultado guardado ({measurement.source},{" "}
                  {fmtDate(measurement.date)})
                </h3>
                <ComparisonView c={measurement.comparison} />
              </div>
            )}
          </div>
        ) : (
          <EmptyState title="Sin verificador para este hallazgo: el aprendizaje se registrará como «sin verificar»." />
        )}
      </section>

      <LearnSection
        id={d.id}
        onRestart={onRestart}
        resultText={
          noteSaved
            ? " Sin resultado del verificador: se registrará como «sin verificar»."
            : " Aún no hay una medición guardada."
        }
        onClosed={(verdict, rationale, who) => {
          // Local record: the verifier's label, or "sin verificar".
          learned(d.id, learnedOutcome(verdictLabel));
          // The server only learns from a verifier-backed before/after window of a supported
          // indicator; without one nothing is sent and the learning stays local.
          const outcome = outcomeFromComparison(measurement?.comparison);
          if (outcome)
            sync(
              sendFeedback(
                d.id,
                feedbackBody("learned", `${verdict}: ${rationale}`, who, {
                  outcome,
                }),
              ),
            );
        }}
      />
    </>
  );
}
