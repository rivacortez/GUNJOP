/* One pending decision, as a closed loop shown in three phases:
   Decidir → Ejecutar → Medir. The six domain stages (Descubrimiento … Aprendizaje)
   are untouched; PHASES below is a pure presentation mapping over them.
   Statistics are backing, never the product: plain answers first, evidence below. */
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Panel,
  Callout,
  Certainty as CertaintyMark,
  Disclosure,
  EmptyState,
  OptionSelect,
  PageHead,
  Severity,
  RadioChoices,
  Src,
  Tile,
} from "../components/brecha";
import { plainWords } from "../lib/plain";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Lock,
  Upload,
} from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { ComparisonView } from "../components/Comparison";
import { fmtRange } from "../lib/range";
import {
  RELEVO,
  RELEVO_DEFAULT_PCT,
  RELEVO_DEFINITION,
  baseline,
  catalogue,
  demoLoop,
} from "../data";
import {
  STATES,
  indicatorText,
  useActions,
  type ActionState,
} from "../domain/actions";
import { caseById, type CaseId } from "../domain/cases";
import { SIX_QUESTIONS, decisionFor } from "../domain/decisions";
import {
  DECISION_LABEL,
  LEARNING_LABEL,
  STAGES,
  stageDone,
  useLoop,
  type DecisionVerdict,
  type LearningVerdict,
  type LoopState,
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
import { fmt0, fmt1, fmtDate, formatKpi, kt } from "../lib/format";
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
const SEV = { critical: 4, serious: 3, warning: 2, neutral: 1 } as const;
const CERT = { alta: 3, media: 2, condicionada: 1 } as const;

/* ---------- presentation phases over the six domain stages ---------- */

type PhaseId = "decidir" | "ejecutar" | "medir";
const PHASES: { id: PhaseId; label: string; stages: StageId[] }[] = [
  {
    id: "decidir",
    label: "Decidir",
    stages: ["descubrimiento", "demostracion", "decision"],
  },
  { id: "ejecutar", label: "Ejecutar", stages: ["intervencion"] },
  { id: "medir", label: "Medir", stages: ["medicion", "aprendizaje"] },
];
const STAGE_PHASE: Record<StageId, PhaseId> = {
  descubrimiento: "decidir",
  demostracion: "decidir",
  decision: "decidir",
  intervencion: "ejecutar",
  medicion: "medir",
  aprendizaje: "medir",
};

/** A phase is complete when its last stage is: an approved decision, the intervention, the closed cycle. */
function phaseDone(loop: LoopState | undefined, id: PhaseId): boolean {
  if (id === "decidir") return loop?.decision?.verdict === "aprobar";
  if (id === "ejecutar") return stageDone(loop, "intervencion");
  return stageDone(loop, "aprendizaje");
}

/** One-line reason when a phase cannot be opened yet; null when it is available. */
function phaseLock(loop: LoopState | undefined, id: PhaseId): string | null {
  if (id === "decidir") return null;
  if (!loop?.decision) return "Primero registra la decisión.";
  if (loop.decision.verdict !== "aprobar")
    return `La decisión está ${DECISION_LABEL[loop.decision.verdict].toLowerCase()}: apruébala para ejecutar.`;
  if (id === "medir" && !loop.intervention)
    return "Primero registra la intervención.";
  return null;
}

/** First phase that still needs work; the last one when the whole cycle is closed. */
function firstOpenPhase(loop: LoopState | undefined): PhaseId {
  return PHASES.find((p) => !phaseDone(loop, p.id))?.id ?? "medir";
}

/* Plain one-liners for "what to do" per case (the domain objectives stay as stored). */
const DO_THIS: Record<CaseId, { title: string; lead: string }> = {
  relevo: {
    title: "Piloto de relevo que no alargue el regreso sin carga",
    lead: "Prueba en una sola guardia un relevo que no alargue el regreso sin carga (retorno vacío) y mide cuánto baja la demora.",
  },
  registro: {
    title: "Comparar el registro de despacho con la balanza",
    lead: "Pesa algunos volquetes y compara con la balanza y con el despacho, para decidir cuál medición usar como referencia oficial.",
  },
  carga: {
    title: "Validar los límites de carga con el fabricante",
    lead: "Confirma la carga objetivo del volquete y la calibración de la balanza antes de cambiar la forma de cargar.",
  },
  telemetria: {
    title: "Reparar la telemetría de los volquetes",
    lead: "Revisa los equipos que dejan de transmitir o envían lecturas imposibles, y mide con un periodo completo después.",
  },
  higiene: {
    title: "Validar los datos al cerrar cada viaje",
    lead: "Pon reglas en el ingreso de despacho para que ningún viaje se cierre con datos faltantes o imposibles.",
  },
};

export default function Decision({ id }: { id: string }) {
  const c = caseById(id);
  const [picked, setPicked] = useState<PhaseId | null>(() => {
    const s = hashParam("etapa") as StageId | null;
    return s && STAGE_PHASE[s] ? STAGE_PHASE[s] : null;
  });
  const { loops, log } = useLoop();
  const topRef = useRef<HTMLDivElement>(null);
  if (!c) {
    return (
      <PageHead eyebrow="Decisión" title="Decisión no encontrada">
        <a href="#/">Volver al inicio</a>
      </PageHead>
    );
  }
  const d = decisionFor(c.id);
  const loop = loops[c.id];
  // A locked phase can never be shown, even from a stale link or after a new round.
  const active: PhaseId =
    picked && !phaseLock(loop, picked) ? picked : firstOpenPhase(loop);
  const caseLog = log.filter((e) => e.caseId === c.id);
  const go = (p: PhaseId) => {
    setPicked(p);
    topRef.current?.scrollIntoView({ block: "start" });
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
            <BreadcrumbPage>Caso {c.number}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <header className="page-head" ref={topRef}>
        <h1 className="max-w-[28ch] sm:max-w-[40ch]">{d.question}</h1>
        <div className="row gap-x-4">
          <Severity level={SEV[c.priority]} label={c.priorityLabel} />
          <CertaintyMark level={CERT[c.certainty]} />
          <span className="small muted">Responsable: {c.ownerLabel}</span>
        </div>
      </header>

      <Stepper loop={loop} active={active} onStep={go} />

      <section
        aria-label={`Fase: ${PHASES.find((p) => p.id === active)?.label}`}
        className="grid min-w-0 gap-8"
      >
        {active === "decidir" && (
          <DecidePhase
            key={`${c.id}-decidir`}
            id={c.id}
            onApproved={() => go("ejecutar")}
          />
        )}
        {active === "ejecutar" && (
          <ExecutePhase
            key={`${c.id}-ejecutar`}
            id={c.id}
            onSaved={() => go("medir")}
          />
        )}
        {active === "medir" && (
          <MeasurePhase
            key={`${c.id}-medir`}
            id={c.id}
            onRestart={() => go("decidir")}
          />
        )}
      </section>

      <section
        aria-labelledby="log"
        className="grid min-w-0 gap-3 border-t pt-6"
      >
        <h2 id="log" className="text-lg">
          Bitácora de esta decisión
        </h2>
        {caseLog.length ? (
          <div className="table-wrap">
            <Table>
              <TableCaption className="sr-only">
                Registros de esta decisión, del más reciente al más antiguo
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Cuándo</TableHead>
                  <TableHead scope="col">Quién</TableHead>
                  <TableHead scope="col">Etapa</TableHead>
                  <TableHead scope="col">Qué</TableHead>
                  <TableHead scope="col">Por qué</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...caseLog].reverse().map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatWhen(e.when)}
                    </TableCell>
                    <TableCell>{roleById(e.role).name}</TableCell>
                    <TableCell>
                      {STAGES.find((s) => s.id === e.stage)?.label}
                    </TableCell>
                    <TableCell>{plainWords(e.what)}</TableCell>
                    <TableCell>{plainWords(e.why)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="small muted max-w-[68ch]">
            Todavía no hay registros. Cada decisión, intervención, medición y
            aprendizaje queda anotado aquí (quién, qué, por qué, cuándo).
          </p>
        )}
        <a className="small w-fit" href="#/bitacora">
          Ver la bitácora completa, exportar o importar →
        </a>
      </section>
    </>
  );
}

function formatWhen(iso: string) {
  const t = new Date(iso);
  return Number.isNaN(t.getTime())
    ? iso
    : t.toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
}

/* Phase header: what this phase is for, in one line. */
function PhaseHead({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="grid gap-1">
      <h2 className="text-lg">{title}</h2>
      {children && (
        <p className="max-w-[90ch] text-sm text-muted-foreground">{children}</p>
      )}
    </header>
  );
}

/* Three-step progress that always fits its width. Plain buttons with no
   background on active, hover or focus: active = filled circle + bold label,
   done = check, locked = muted with a lock and a one-line reason. */
function Stepper({
  loop,
  active,
  onStep,
}: {
  loop: LoopState | undefined;
  active: PhaseId;
  onStep: (p: PhaseId) => void;
}) {
  const idx = PHASES.findIndex((p) => p.id === active);
  const prev = PHASES[idx - 1];
  const next = PHASES[idx + 1];
  const nextLock = next ? phaseLock(loop, next.id) : null;
  return (
    <nav aria-label="Fases de la decisión" className="no-print">
      <div className="grid gap-1 md:hidden">
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={prev ? `Fase anterior: ${prev.label}` : "Fase anterior"}
            disabled={!prev}
            onClick={() => prev && onStep(prev.id)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <p className="text-center text-sm font-semibold" aria-live="polite">
            Paso {idx + 1} de {PHASES.length} · {PHASES[idx]?.label}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              next ? `Fase siguiente: ${next.label}` : "Fase siguiente"
            }
            disabled={!next || !!nextLock}
            onClick={() => next && !nextLock && onStep(next.id)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
        {nextLock && (
          <p className="flex items-center justify-center gap-1.5 text-center text-sm text-muted-foreground">
            <Lock aria-hidden="true" className="size-3.5 shrink-0" />
            {nextLock}
          </p>
        )}
      </div>
      <ol className="m-0 hidden list-none grid-cols-3 p-0 md:grid">
        {PHASES.map((p, i) => {
          const done = phaseDone(loop, p.id);
          const lock = phaseLock(loop, p.id);
          const isActive = p.id === active;
          return (
            <li key={p.id} className="relative min-w-0">
              {i > 0 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute top-4 right-1/2 left-[-50%] h-px bg-border",
                    phaseDone(loop, PHASES[i - 1]!.id) && "bg-primary",
                  )}
                />
              )}
              <button
                type="button"
                disabled={!!lock}
                aria-current={isActive ? "step" : undefined}
                onClick={() => onStep(p.id)}
                className={cn(
                  "relative z-10 mx-auto flex w-full cursor-pointer flex-col items-center gap-1.5 rounded-md bg-transparent px-2 pb-1 text-[13px] text-muted-foreground outline-none hover:bg-transparent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed",
                  isActive && "font-semibold text-foreground",
                  !isActive && !lock && "hover:text-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-grid size-8 place-items-center rounded-full border border-input bg-background text-[13px] font-semibold tabular-nums",
                    done && "border-primary text-primary",
                    isActive &&
                      "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {lock ? (
                    <Lock className="size-4" />
                  ) : done ? (
                    <Check className="size-4" />
                  ) : (
                    i + 1
                  )}
                </span>
                <span className="text-center text-sm leading-tight">
                  {p.label}
                  {done && <span className="sr-only"> (completada)</span>}
                </span>
                {lock && (
                  <span className="max-w-[24ch] text-center text-xs leading-snug">
                    {lock}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ---------- Phase 1: Decidir ---------- */

function DecidePhase({
  id,
  onApproved,
}: {
  id: CaseId;
  onApproved: () => void;
}) {
  const c = caseById(id)!;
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
  const whyId = useId();
  const dateId = useId();
  const [lead, ...more] = c.whatHappens;
  const main = c.impact.slice(0, 3);
  const rest = c.impact.slice(3);
  return (
    <>
      <section className="grid gap-4">
        <PhaseHead title="¿Qué está pasando?">
          {plainWords(lead ?? "", true)}
        </PhaseHead>
        <div className="tiles">
          {main.map((it) => (
            <Tile
              key={it.label}
              k={plainWords(it.label)}
              v={plainWords(it.value)}
              d={it.note ? plainWords(it.note) : undefined}
            />
          ))}
        </div>
      </section>

      <Panel className="border-l-4 border-l-primary" aria-labelledby="rec">
        <h2 className="eyebrow" id="rec">
          Decisión recomendada
        </h2>
        <p className="rec-title">{plainWords(d.recommendation)}</p>
        <p className="max-w-[68ch] text-muted-foreground">
          {plainWords(d.recommendationDetail, !/retorno vacío/.test(lead ?? ""))}
        </p>
        <Disclosure title="Ver evidencia" className="-mb-1">
          <Evidence id={id} more={more} rest={rest} />
        </Disclosure>
      </Panel>

      <form
        className="grid max-w-2xl gap-4"
        aria-labelledby="decide-form"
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
          if (verdict === "aprobar") onApproved();
        }}
      >
        <h2 id="decide-form" className="text-lg">
          Tu decisión
        </h2>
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
        <Field
          label="Justificación"
          required
          htmlFor={whyId}
          error={error}
          hint={
            <span className="tabular-nums">
              {why.trim().length} de 10 caracteres como mínimo
            </span>
          }
        >
          <Textarea
            id={whyId}
            rows={2}
            className="min-h-16"
            value={why}
            onChange={(e) => {
              setWhy(e.target.value);
              if (error) setError("");
            }}
            required
            aria-invalid={error ? true : undefined}
            placeholder="Por qué se decide esto, con qué condiciones"
          />
        </Field>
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
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CircleCheck
                aria-hidden="true"
                className="size-4 shrink-0"
                style={{ color: "var(--good-text)" }}
              />
              Registrada: {DECISION_LABEL[prev.verdict]} por{" "}
              {roleById(prev.role).name}, {fmtDate(prev.date)}
            </span>
          )}
        </div>
      </form>
    </>
  );
}

/* Everything that backs the recommendation, behind "Ver evidencia". */
function Evidence({
  id,
  more,
  rest,
}: {
  id: CaseId;
  more: string[];
  rest: { label: string; value: string; note?: string }[];
}) {
  const c = caseById(id)!;
  const d = decisionFor(id);
  return (
    <div className="grid gap-6">
      {(more.length > 0 || rest.length > 0) && (
        <div className="grid gap-3">
          {more.map((p, i) => (
            <p key={i} className="max-w-[78ch] text-sm">
              {plainWords(p)}
            </p>
          ))}
          {rest.length > 0 && (
            <dl className="qa">
              {rest.map((it) => (
                <div key={it.label} className="contents">
                  <dt>{plainWords(it.label)}</dt>
                  <dd>
                    <strong className="tabular-nums">
                      {plainWords(it.value)}
                    </strong>
                    <span className="text-muted-foreground">
                      {it.note ? ` · ${plainWords(it.note)}` : ""}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}

      <div className="grid gap-2">
        <h3>¿Por qué confiar?</h3>
        <p className="max-w-[78ch] text-sm text-muted-foreground">
          Cada evidencia indica su respaldo: alto (observable y reproducible),
          medio (indirecta) o condicionado (depende de un dato que la operación
          debe confirmar).
        </p>
        <ul className="m-0 grid list-none divide-y p-0">
          {c.evidence.map((e, i) => (
            <li key={i} className="grid gap-1.5 py-3 first:pt-2">
              <CertaintyMark level={CERT[e.certainty]} />
              <p className="max-w-[78ch]">{plainWords(e.text)}</p>
            </li>
          ))}
        </ul>
      </div>

      <CaseChart id={id} />

      <div className="grid gap-2">
        <h3>¿Qué no sabemos todavía?</h3>
        <ul className="plain">
          {c.unknowns.map((u, i) => (
            <li key={i}>{plainWords(u)}</li>
          ))}
        </ul>
      </div>

      {c.notes && c.notes.length > 0 && (
        <Callout tone="info">
          {c.notes.length === 1 ? (
            plainWords(c.notes[0]!)
          ) : (
            <ul className="plain">
              {c.notes.map((n, i) => (
                <li key={i}>{plainWords(n)}</li>
              ))}
            </ul>
          )}
        </Callout>
      )}

      <div className="grid gap-2">
        <h3>Las seis preguntas detrás de esta decisión</h3>
        <dl className="grid border-t text-sm">
          {SIX_QUESTIONS.map((q) => (
            <div
              key={q.key}
              className="grid gap-x-6 gap-y-1 border-b py-3 sm:grid-cols-[200px_minmax(0,1fr)]"
            >
              <dt className="font-semibold">{q.q}</dt>
              <dd className="m-0 max-w-[68ch] leading-relaxed text-muted-foreground">
                {plainWords(d.answers[q.key])}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <Disclosure title="Ver detalle: fuentes y detalle técnico">
        <div className="grid gap-4">
          <ul className="plain small">
            {c.evidence.map((e, i) => (
              <li key={i} className="break-words">
                {e.tier && <strong>{e.tier}. </strong>}
                ¿De dónde sale? {plainWords(e.source)}
              </li>
            ))}
          </ul>
          <dl className="qa">
            {c.technical.map((t) => (
              <div key={t.label} className="contents">
                <dt>{plainWords(t.label)}</dt>
                <dd>{plainWords(t.value)}</dd>
              </div>
            ))}
          </dl>
          <ul className="plain small">
            {c.sources.map((s) => (
              <li key={s.file}>
                <code>{s.file}</code> — {s.produces}
              </li>
            ))}
          </ul>
          <Src
            k={[...CASE_SRC[id], "catalogue"]}
            label="¿De dónde salen estas cifras?"
          />
        </div>
      </Disclosure>
    </div>
  );
}

function Field({
  label,
  required,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Label htmlFor={htmlFor}>{label}</Label>
        {required && (
          <span className="text-xs text-muted-foreground">obligatorio</span>
        )}
      </div>
      {children}
      {error ? (
        <p role="alert" className="small font-medium text-destructive">
          {error}
        </p>
      ) : (
        hint && <p className="small muted">{hint}</p>
      )}
    </div>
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
    <Field label={label}>
      <OptionSelect
        ariaLabel={label}
        value={value}
        onChange={(v) => onChange(v as RoleId)}
        options={ROLES.map((r) => ({ value: r.id, label: r.name }))}
      />
    </Field>
  );
}

/* ---------- Phase 2: Ejecutar ---------- */

function ExecutePhase({ id, onSaved }: { id: CaseId; onSaved: () => void }) {
  const p = PROTOCOLS[id];
  const say = DO_THIS[id];
  const { loops, setStage } = useLoop();
  const { actions, update } = useActions();
  const prev = loops[id]?.intervention;
  const [pct, setPct] = useState(RELEVO_DEFAULT_PCT);
  const [copied, setCopied] = useState("");
  const sliderId = useId();
  const sliderLabel = useId();
  const procId = useId();
  const fromId = useId();
  const toId = useId();
  const [procedure, setProcedure] = useState(prev?.procedure ?? p.title);
  const [owner, setOwner] = useState<RoleId>(prev?.owner ?? p.owner);
  const [from, setFrom] = useState(prev?.from ?? TODAY);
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
      <section className="grid gap-4" aria-labelledby="do-this">
        <header className="grid gap-1">
          <h2 id="do-this" className="text-lg">
            {say.title}
          </h2>
          <p className="max-w-[90ch] text-sm text-muted-foreground">
            {say.lead}
          </p>
          <p className="small muted">
            Responsable sugerido: {p.ownerLabel} · Borrador
          </p>
        </header>

        {p.slider && (
          <div className="grid gap-4">
            <div className="grid max-w-xl gap-1.5">
              <div id={sliderLabel} className="text-sm font-medium">
                ¿Cuánto quieres reducir la demora del relevo?
              </div>
              <div className="flex items-center gap-4">
                <Slider
                  id={sliderId}
                  min={0}
                  max={100}
                  step={5}
                  value={[pct]}
                  onValueChange={([v]) => setPct(v ?? 0)}
                  aria-labelledby={sliderLabel}
                  aria-valuetext={`${pct} %`}
                />
                <output
                  htmlFor={sliderId}
                  aria-live="polite"
                  className="min-w-16 text-right text-xl font-semibold tabular-nums"
                >
                  {pct} %
                </output>
              </div>
              <p className="small muted">
                0 % deja todo como hoy; 100 % llega al regreso habitual (
                {fmt1(RELEVO_NORMAL_MIN)} min).
              </p>
            </div>
            <p className="max-w-[68ch] text-base" aria-live="polite">
              {pct === 0 ? (
                <>
                  Con <strong>0 %</strong> todo queda como hoy: el regreso sin
                  carga sigue en <strong>{fmt1(RELEVO_REF_MIN)} min</strong>.
                </>
              ) : (
                <>
                  Con <strong>{pct} %</strong>, el regreso sin carga baja de{" "}
                  {fmt1(RELEVO_REF_MIN)} a{" "}
                  <strong>{fmt1(t.targetMin)} min</strong>: unos{" "}
                  <strong>{fmt0(t.trips)} viajes</strong> y{" "}
                  <strong>{kt(t.tonnes)}</strong> más al mes{" "}
                  <span className="text-muted-foreground">
                    (máximo posible: {fmt0(RELEVO_CEIL_TRIPS)} viajes,{" "}
                    {kt(RELEVO_CEIL_T)}).
                  </span>
                </>
              )}
            </p>
            <Disclosure title="Ver cómo se calcula">
              <ul className="plain small">
                <li>
                  Regreso sin carga durante el relevo: {fmt1(RELEVO_REF_MIN)}{" "}
                  min ({plainWords(RELEVO_DEFINITION)}). Regreso habitual{" "}
                  {fmt1(RELEVO_NORMAL_MIN)} min · 06 h: {fmt1(RELEVO.h06Min)}{" "}
                  min · 18 h: {fmt1(RELEVO.h18Min)} min.
                </li>
                <li>
                  Regreso objetivo = {fmt1(RELEVO_REF_MIN)} − {pct} % × (
                  {fmt1(RELEVO_REF_MIN)} − {fmt1(RELEVO_NORMAL_MIN)}).
                </li>
                <li>Escenario teórico, sujeto a validación operacional.</li>
              </ul>
              <Src k={["shift", "simulator"]} />
            </Disclosure>
          </div>
        )}

        <Disclosure
          title={`Ver pasos y condiciones ${p.slider ? "del piloto" : "de la intervención"}`}
        >
          <div className="grid gap-4">
            <div className="grid gap-2">
              <h3>Pasos</h3>
              <ol className="plan">
                {p.steps.map((s) => (
                  <li key={s}>{plainWords(s)}</li>
                ))}
              </ol>
            </div>
            <div className="grid gap-2">
              <h3>Condiciones para evaluar</h3>
              <ul className="plain">
                {p.conditions.map((s) => (
                  <li key={s}>{plainWords(s)}</li>
                ))}
              </ul>
            </div>
            {!p.slider && <Src k={CASE_SRC[id]} />}
          </div>
        </Disclosure>
        <div className="row">
          <Button variant="outline" type="button" onClick={() => void copy()}>
            Copiar propuesta
          </Button>
          {copied && (
            <span role="status" className="small">
              {copied}
            </span>
          )}
        </div>
      </section>

      <form
        className="grid max-w-3xl gap-4 border-t pt-6"
        aria-labelledby="register-iv"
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
              what: `Intervención definida: ${procedure.trim()} (${fmtRange(from, to)})`,
              why: p.objective,
            },
          );
          onSaved();
        }}
      >
        <h2 id="register-iv" className="text-lg">
          Registra la intervención
        </h2>
        <Field label="Procedimiento" required htmlFor={procId}>
          <Textarea
            id={procId}
            rows={2}
            className="min-h-16"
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
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CircleCheck
                aria-hidden="true"
                className="size-4 shrink-0"
                style={{ color: "var(--good-text)" }}
              />
              Registrada: {roleById(prev.owner).name},{" "}
              {fmtRange(prev.from, prev.to)}
            </span>
          )}
        </div>
      </form>

      <Disclosure
        title={`Ver acciones de esta decisión (${mine.length})`}
        className="-mt-4"
      >
        <div className="grid gap-3">
          <div className="table-wrap">
            <Table>
              <TableCaption className="sr-only">
                Acciones de esta decisión, con responsable, indicador y estado
              </TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Acción</TableHead>
                  <TableHead scope="col">Responsable</TableHead>
                  <TableHead scope="col">Indicador</TableHead>
                  <TableHead scope="col">Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mine.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{plainWords(a.title)}</TableCell>
                    <TableCell>{a.ownerLabel}</TableCell>
                    <TableCell>{plainWords(indicatorText(a))}</TableCell>
                    <TableCell>
                      <OptionSelect
                        size="sm"
                        ariaLabel={`Estado de: ${a.title}`}
                        value={a.state}
                        onChange={(v) =>
                          update(a.id, { state: v as ActionState })
                        }
                        options={STATES.map((st) => ({
                          value: st.id,
                          label: st.label,
                        }))}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <a className="small w-fit" href={`#/acciones?caso=${id}`}>
            Ver en el centro de acciones →
          </a>
        </div>
      </Disclosure>
    </>
  );
}

/* ---------- Phase 3: Medir (measurement, then learning) ---------- */

const DEMO_HEADING = /^Comprobación retrospectiva con datos históricos\.\s*/;

function MeasurePhase({
  id,
  onRestart,
}: {
  id: CaseId;
  onRestart: () => void;
}) {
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
  const cutoffId = useId();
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
      <section className="grid gap-4">
        <PhaseHead title="Mide si funcionó">
          {plainWords(d.answers.funciono)} Línea base actual:{" "}
          {plainWords(
            formatKpi(baseline.overall[d.kpi], catalogue[d.kpi].unit),
          )}
          {d.kpi === "relevo_return_min"
            ? ` (${plainWords(RELEVO_DEFINITION)})`
            : ""}
          .
        </PhaseHead>
        {!metric ? (
          <Callout tone="warn">
            Este indicador requiere telemetría: genere el periodo nuevo con{" "}
            <code>python -I analysis/verify.py --db --from … --to …</code> y
            cárguelo en el <a href="#/verificador">verificador</a>.
          </Callout>
        ) : (
          <div className="grid gap-3">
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
                asChild
                variant="outline"
                className="cursor-pointer has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
              >
                <label>
                  <Upload aria-hidden="true" />
                  Cargar ciclos
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    aria-label="Archivo CSV de ciclos"
                    onChange={(e) => {
                      void load(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
              </Button>
              <p className="small muted sm:pb-2">
                CSV de ciclos · se procesa en este navegador, no se envía a
                ningún servidor.
              </p>
            </div>
            <Disclosure title="Cómo se compara">
              <p className="small max-w-[68ch]">
                Brecha separa el CSV en la fecha de inicio y compara el antes y
                el después en condiciones comparables: misma franja horaria,
                rutas, volquetes activos y mezcla de material.
              </p>
            </Disclosure>
            {busy && (
              <p role="status" className="small">
                Comparando…
              </p>
            )}
            {error && (
              <p role="alert" className="small font-medium text-destructive">
                {error}
              </p>
            )}
            {result && (
              <div className="grid gap-5">
                <h3>Resultado con {result.name}</h3>
                <ComparisonView c={result.c} />
                <div>
                  <Button
                    type="button"
                    variant="outline"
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
                    Guardar medición
                  </Button>
                </div>
              </div>
            )}
            {saved && !result && (
              <div className="grid gap-5">
                <h3>
                  Medición guardada ({saved.source}, {fmtDate(saved.date)})
                </h3>
                <ComparisonView c={saved.comparison} />
              </div>
            )}
            {!saved && !result && (
              <EmptyState title="Periodo nuevo: esperando datos. Carga ciclos para ver el «después»." />
            )}
          </div>
        )}
      </section>

      {demoResult && (
        <section className="grid gap-5 border-t pt-6" aria-labelledby="demo">
          <div className="grid gap-3">
            <h3 id="demo">Comprobación retrospectiva con datos históricos</h3>
            <Callout tone="warn">
              {plainWords(demo.note.replace(DEMO_HEADING, ""))}
            </Callout>
          </div>
          <ComparisonView
            c={demoResult}
            src={["demo"]}
            captions={{ base: demo.baselineLabel, next: demo.nextLabel }}
          />
        </section>
      )}

      <LearnSection id={id} onRestart={onRestart} />
    </>
  );
}

function LearnSection({
  id,
  onRestart,
}: {
  id: CaseId;
  onRestart: () => void;
}) {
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
  const [error, setError] = useState("");
  const whyId = useId();
  return (
    <form
      className="grid max-w-2xl gap-4 border-t pt-6"
      aria-labelledby="learn"
      onSubmit={(e) => {
        e.preventDefault();
        if (why.trim().length < 10) {
          setError("Escribe un fundamento (al menos 10 caracteres).");
          return;
        }
        setError("");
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
      <PhaseHead title="¿Qué haces con la intervención?">
        Una que no funcionó también se registra: es aprendizaje operacional.
        {m
          ? ` Resultado medido: ${m.comparison.verdictLabel}.`
          : " Aún no hay una medición guardada."}
      </PhaseHead>
      <RadioChoices
        legend="Decisión sobre la intervención"
        value={verdict}
        onChange={setVerdict}
        options={(
          ["mantener", "modificar", "descartar"] as LearningVerdict[]
        ).map((v) => ({ value: v, label: LEARNING_LABEL[v] }))}
      />
      <Field
        label="Fundamento"
        required
        htmlFor={whyId}
        error={error}
        hint={
          <span className="tabular-nums">
            {why.trim().length} de 10 caracteres como mínimo
          </span>
        }
      >
        <Textarea
          id={whyId}
          rows={2}
          className="min-h-16"
          value={why}
          onChange={(e) => {
            setWhy(e.target.value);
            if (error) setError("");
          }}
          required
          aria-invalid={error ? true : undefined}
          placeholder="Qué se aprendió y por qué se decide esto"
        />
      </Field>
      <RoleSelect
        value={role}
        onChange={setRole}
        label="Quién lo registra (rol)"
      />
      <div className="row">
        <Button type="submit">Cerrar el ciclo</Button>
        {prev && (
          <Button
            variant="outline"
            type="button"
            onClick={() => {
              restart(
                id,
                role,
                `Nueva vuelta después de: ${LEARNING_LABEL[prev.verdict]}`,
              );
              onRestart();
            }}
          >
            Empezar una nueva vuelta
          </Button>
        )}
        {prev && (
          <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <CircleCheck
              aria-hidden="true"
              className="size-4 shrink-0"
              style={{ color: "var(--good-text)" }}
            />
            Ciclo cerrado: {LEARNING_LABEL[prev.verdict]} (
            {roleById(prev.role).name}, {fmtDate(prev.date)})
          </span>
        )}
      </div>
    </form>
  );
}
