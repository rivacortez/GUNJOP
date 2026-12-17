/* One pending decision, as a closed loop:
   Descubrimiento → Demostración → Decisión → Intervención → Medición → Aprendizaje.
   Statistics are backing, never the product: plain answers first, evidence below. */
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { Check, ChevronLeft, ChevronRight, Upload } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { ComparisonView } from "../components/Comparison";
import { fmtRange } from "../lib/range";
import {
  RELEVO,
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
import { fmt0, fmt1, fmt2, fmtDate, formatKpi, kt } from "../lib/format";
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
      <PageHead
        eyebrow={`Decisión pendiente · Caso ${c.number} · ${c.title}`}
        title={d.question}
      >
        <div className="row">
          <Severity level={SEV[c.priority]} label={c.priorityLabel} />
          <CertaintyMark level={CERT[c.certainty]} />
          <span className="small muted">Responsable: {c.ownerLabel}</span>
        </div>
      </PageHead>

      <Panel className="border-l-4 border-l-primary" aria-labelledby="rec">
        <h2 className="eyebrow" id="rec">
          Decisión recomendada
        </h2>
        <p className="rec-title">{d.recommendation}</p>
        <p className="max-w-[68ch] text-muted-foreground">
          {d.recommendationDetail}
        </p>
        <Disclosure title="Ver las seis preguntas" className="-mb-1">
          <h3 className="sr-only">Seis preguntas sobre esta decisión</h3>
          <dl className="grid border-t text-sm">
            {SIX_QUESTIONS.map((q) => (
              <div
                key={q.key}
                className="grid gap-x-6 gap-y-1 border-b py-3 sm:grid-cols-[200px_minmax(0,1fr)]"
              >
                <dt className="font-semibold">{q.q}</dt>
                <dd className="m-0 max-w-[68ch] leading-relaxed text-muted-foreground">
                  {d.answers[q.key]}
                </dd>
              </div>
            ))}
          </dl>
          <Src
            k={[...CASE_SRC[c.id], "catalogue"]}
            label="¿De dónde salen estas cifras?"
          />
        </Disclosure>
      </Panel>

      <Tabs
        value={active}
        onValueChange={(v) => setStage(v as StageId)}
        className="gap-6"
      >
        <Stepper loop={loop} active={active} onStep={setStage} />
        <TabsContent value={active} asChild>
          <section
            aria-label="Contenido de la etapa"
            className="grid min-w-0 gap-6"
          >
            {active === "descubrimiento" && <Discovery id={c.id} />}
            {active === "demostracion" && <Demonstration id={c.id} />}
            {active === "decision" && <DecideStep id={c.id} />}
            {active === "intervencion" && <InterveneStep id={c.id} />}
            {active === "medicion" && <MeasureStep id={c.id} />}
            {active === "aprendizaje" && <LearnStep id={c.id} />}
          </section>
        </TabsContent>
      </Tabs>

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
                    <TableCell>{e.what}</TableCell>
                    <TableCell>{e.why}</TableCell>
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

/* Stage header: what this stage is for, in one line. */
function StageHead({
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

/* Progress-line stepper that always fits its width. Keeps Tabs semantics
   (arrow keys, aria-selected) from md up; below that it collapses to
   "Paso n de 6 · Etapa" with previous / next. */
function Stepper({
  loop,
  active,
  onStep,
}: {
  loop: Parameters<typeof stageDone>[0];
  active: StageId;
  onStep: (s: StageId) => void;
}) {
  const idx = STAGES.findIndex((s) => s.id === active);
  const prev = STAGES[idx - 1];
  const next = STAGES[idx + 1];
  return (
    <>
      <div className="no-print flex items-center justify-between gap-2 md:hidden">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={prev ? `Etapa anterior: ${prev.label}` : "Etapa anterior"}
          disabled={!prev}
          onClick={() => prev && onStep(prev.id)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <p className="text-center text-sm font-semibold" aria-live="polite">
          Paso {idx + 1} de {STAGES.length} · {STAGES[idx]?.label}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={
            next ? `Etapa siguiente: ${next.label}` : "Etapa siguiente"
          }
          disabled={!next}
          onClick={() => next && onStep(next.id)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
      <TabsList
        aria-label="Ciclo de la decisión"
        variant="bare"
        className="no-print hidden grid-cols-6 gap-0 rounded-none md:grid"
      >
        {STAGES.map((s, i) => {
          const done = stageDone(loop, s.id);
          return (
            <TabsTrigger
              key={s.id}
              value={s.id}
              className={cn(
                "group/step relative h-auto min-h-11 min-w-0 flex-col items-center justify-start gap-1.5 rounded-none border-0 bg-transparent px-1 pt-0 pb-1 text-[13px] font-medium whitespace-normal text-muted-foreground shadow-none! data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-foreground",
                i > 0 &&
                  "before:absolute before:top-4 before:right-1/2 before:left-[-50%] before:h-px before:bg-border",
                i > 0 &&
                  stageDone(loop, STAGES[i - 1]!.id) &&
                  "before:bg-primary",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "relative z-10 inline-grid size-8 place-items-center rounded-full border border-input bg-background text-[13px] font-semibold tabular-nums",
                  done && "border-primary text-primary",
                  "group-data-[state=active]/step:border-primary group-data-[state=active]/step:bg-primary group-data-[state=active]/step:text-primary-foreground",
                )}
              >
                {done ? <Check className="size-4" /> : i + 1}
              </span>
              <span className="text-center leading-tight">
                {s.label}
                {done && <span className="sr-only"> (completada)</span>}
              </span>
            </TabsTrigger>
          );
        })}
      </TabsList>
    </>
  );
}

function Discovery({ id }: { id: CaseId }) {
  const c = caseById(id)!;
  const [lead, ...more] = c.whatHappens;
  const main = c.impact.slice(0, 3);
  const rest = c.impact.slice(3);
  return (
    <>
      <StageHead title="¿Qué está pasando?">{lead}</StageHead>
      <div className="grid gap-3">
        <div className="tiles">
          {main.map((it) => (
            <Tile key={it.label} k={it.label} v={it.value} d={it.note} />
          ))}
        </div>
        {(more.length > 0 || rest.length > 0) && (
          <Disclosure title="Ver detalle">
            <div className="grid gap-3">
              {more.map((p, i) => (
                <p key={i} className="max-w-[78ch] text-sm">
                  {p}
                </p>
              ))}
              {rest.length > 0 && (
                <dl className="qa">
                  {rest.map((it) => (
                    <div key={it.label} className="contents">
                      <dt>{it.label}</dt>
                      <dd>
                        <strong className="tabular-nums">{it.value}</strong>
                        <span className="text-muted-foreground">
                          {" "}
                          · {it.note}
                        </span>
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </Disclosure>
        )}
        <Src k={CASE_SRC[id]} />
      </div>
    </>
  );
}

function Demonstration({ id }: { id: CaseId }) {
  const c = caseById(id)!;
  return (
    <>
      <StageHead title="¿Por qué confiar?">
        Cada evidencia indica su respaldo: alto (observable y reproducible),
        medio (indirecta) o condicionado (depende de un dato que la operación
        debe confirmar).
      </StageHead>
      <ul className="m-0 grid list-none divide-y p-0">
        {c.evidence.map((e, i) => (
          <li key={i} className="grid gap-1.5 py-3 first:pt-0">
            <CertaintyMark level={CERT[e.certainty]} />
            <p className="max-w-[78ch]">{e.text}</p>
          </li>
        ))}
      </ul>
      <CaseChart id={id} />
      <div className="grid gap-2">
        <h3>¿Qué no sabemos todavía?</h3>
        <ul className="plain">
          {c.unknowns.map((u, i) => (
            <li key={i}>{u}</li>
          ))}
        </ul>
      </div>
      {c.notes && c.notes.length > 0 && (
        <Callout tone="info">
          {c.notes.length === 1 ? (
            c.notes[0]
          ) : (
            <ul className="plain">
              {c.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
        </Callout>
      )}
      <Disclosure title="Ver detalle: fuentes de cada evidencia y detalle técnico">
        <div className="grid gap-4">
          <ul className="plain small">
            {c.evidence.map((e, i) => (
              <li key={i} className="break-words">
                {e.tier && <strong>{e.tier}. </strong>}
                ¿De dónde sale? {e.source}
              </li>
            ))}
          </ul>
          <dl className="qa">
            {c.technical.map((t) => (
              <div key={t.label} className="contents">
                <dt>{t.label}</dt>
                <dd>{t.value}</dd>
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
        </div>
      </Disclosure>
    </>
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

function DecideStep({ id }: { id: CaseId }) {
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
  return (
    <>
      <StageHead title="Decisión">
        Tú decides: aprobar, postergar o rechazar la recomendación. La
        justificación queda en la bitácora.
      </StageHead>
      {prev && (
        <Callout tone="info">
          Decisión registrada: <strong>{DECISION_LABEL[prev.verdict]}</strong>{" "}
          por {roleById(prev.role).name} el {fmtDate(prev.date)}. «
          {prev.justification}»
        </Callout>
      )}
      <form
        className="grid max-w-2xl gap-6"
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
        <RadioChoices
          legend="¿Qué decide?"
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
        <div>
          <Button type="submit">Registrar decisión</Button>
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
  const sliderId = useId();
  const sliderLabel = useId();
  const procId = useId();
  const fromId = useId();
  const toId = useId();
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
      <StageHead title="Intervención">{p.objective}</StageHead>
      {!decided || decided.verdict !== "aprobar" ? (
        <Callout tone="warn">
          La decisión aún no está aprobada. Puedes preparar la propuesta, pero
          la intervención solo debería empezar con una decisión aprobada.
        </Callout>
      ) : null}

      <section className="grid gap-4" aria-labelledby="iv-proposal">
        <div className="grid gap-1">
          <h3 id="iv-proposal">{p.title}</h3>
          <p className="small muted">
            Borrador · Responsable sugerido: {p.ownerLabel}
          </p>
        </div>
        {p.slider && (
          <div className="grid gap-4">
            <div className="grid max-w-xl gap-1.5">
              <div id={sliderLabel} className="text-sm font-medium">
                Objetivo de reducción del exceso de tiempo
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
                0 % deja todo como está; 100 % llega al retorno habitual (
                {fmt1(RELEVO_NORMAL_MIN)} min).
              </p>
            </div>
            <div className="tiles">
              <Tile
                k="Retorno objetivo"
                v={`${fmt2(t.targetMin)} min`}
                d={`hoy ${fmt1(RELEVO_REF_MIN)} min durante el relevo`}
              />
              <Tile
                k="Viajes por mes"
                v={fmt0(t.trips)}
                d={`de un techo teórico de ${fmt0(RELEVO_CEIL_TRIPS)}`}
              />
              <Tile
                k="Tonelaje por mes"
                v={kt(t.tonnes)}
                d={`de un techo teórico de ${kt(RELEVO_CEIL_T)}`}
              />
            </div>
            <Disclosure title="Ver cómo se calcula">
              <ul className="plain small">
                <li>
                  Retorno durante el relevo: {fmt1(RELEVO_REF_MIN)} min (
                  {RELEVO_DEFINITION}). Retorno habitual{" "}
                  {fmt1(RELEVO_NORMAL_MIN)} min · 06 h: {fmt1(RELEVO.h06Min)}{" "}
                  min · 18 h: {fmt1(RELEVO.h18Min)} min.
                </li>
                <li>
                  Retorno objetivo = {fmt1(RELEVO_REF_MIN)} − {pct} % × (
                  {fmt1(RELEVO_REF_MIN)} − {fmt1(RELEVO_NORMAL_MIN)}).
                </li>
                <li>Escenario teórico, sujeto a validación operacional.</li>
              </ul>
              <Src k={["shift", "simulator"]} />
            </Disclosure>
          </div>
        )}
        <div className="grid gap-2">
          <h4>Pasos</h4>
          <ol className="plan">
            {p.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
        <Disclosure
          title={`Ver condiciones para evaluar ${p.slider ? "el piloto" : "la intervención"}`}
        >
          <ul className="plain">
            {p.conditions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {!p.slider && <Src k={CASE_SRC[id]} />}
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
        }}
      >
        <h3>Registrar la intervención</h3>
        <Field label="Procedimiento" required htmlFor={procId}>
          <Textarea
            id={procId}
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
              Registrada: {prev.procedure} · {roleById(prev.owner).name} ·{" "}
              {fmtRange(prev.from, prev.to)}
            </span>
          )}
        </div>
      </form>

      <Disclosure title={`Ver acciones de esta decisión (${mine.length})`}>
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
                    <TableCell>{a.title}</TableCell>
                    <TableCell>{a.ownerLabel}</TableCell>
                    <TableCell>{indicatorText(a)}</TableCell>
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

const DEMO_HEADING = /^Comprobación retrospectiva con datos históricos\.\s*/;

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
      <StageHead title="Medición">
        {d.answers.funciono} Línea base actual:{" "}
        {formatKpi(baseline.overall[d.kpi], catalogue[d.kpi].unit)}
        {d.kpi === "relevo_return_min" ? ` (${RELEVO_DEFINITION})` : ""}.
      </StageHead>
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
              variant={result || saved ? "outline" : "default"}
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
              CSV de ciclos · se procesa en este navegador, no se envía a ningún
              servidor.
            </p>
          </div>
          <Disclosure title="Cómo se compara">
            <p className="small max-w-[68ch]">
              Brecha separa el CSV en la fecha de inicio y compara el antes y el
              después en condiciones comparables: misma franja horaria, rutas,
              volquetes activos y mezcla de material.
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

      {demoResult && (
        <section className="grid gap-5 border-t pt-6" aria-labelledby="demo">
          <div className="grid gap-3">
            <h3 id="demo">Comprobación retrospectiva con datos históricos</h3>
            <Callout tone="warn">{demo.note.replace(DEMO_HEADING, "")}</Callout>
          </div>
          <ComparisonView
            c={demoResult}
            src={["demo"]}
            captions={{ base: demo.baselineLabel, next: demo.nextLabel }}
          />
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
  const whyId = useId();
  return (
    <>
      <StageHead title="Aprendizaje">
        ¿Qué hacemos con la intervención? Una que no funcionó también se
        registra: es aprendizaje operacional.
        {m
          ? ` Resultado medido: ${m.comparison.verdictLabel}.`
          : " Aún no hay una medición guardada."}
      </StageHead>
      {prev && (
        <Callout tone="info">
          Registrado: <strong>{LEARNING_LABEL[prev.verdict]}</strong> (
          {roleById(prev.role).name}, {fmtDate(prev.date)}). «{prev.rationale}»
        </Callout>
      )}
      <form
        className="grid max-w-2xl gap-6"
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
          hint={
            <span className="tabular-nums">
              {why.trim().length} de 10 caracteres como mínimo
            </span>
          }
        >
          <Textarea
            id={whyId}
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            required
            minLength={10}
            placeholder="Qué se aprendió y por qué se decide esto"
          />
        </Field>
        <RoleSelect
          value={role}
          onChange={setRole}
          label="Quién lo registra (rol)"
        />
        <div className="row">
          <Button type="submit">Registrar aprendizaje</Button>
          {prev && (
            <Button
              variant="outline"
              type="button"
              onClick={() =>
                restart(
                  id,
                  role,
                  `Nueva vuelta después de: ${LEARNING_LABEL[prev.verdict]}`,
                )
              }
            >
              Volver a Descubrir (nueva vuelta)
            </Button>
          )}
        </div>
      </form>
    </>
  );
}
