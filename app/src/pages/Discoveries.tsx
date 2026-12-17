/* Descubrimientos: a feed of findings published by the background agent (live backend
   only). The human reads each one, approves it into a decision, asks for changes or
   more evidence, or dismisses it, always with a written reason. This is a feed, not a chat.
   Without the live API the page says so in one line and shows nothing else. */
import { Sparkles } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  Certainty as CertaintyMark,
  Disclosure,
  EmptyState,
  PageHead,
  Panel,
  Segmented,
  Severity,
  Status,
} from "../components/brecha";
import { AskAgent } from "../components/AskAgent";
import { Field, RoleSelect } from "../components/form";
import { SourceBadge } from "../components/SourceBadge";
import {
  canWrite,
  loadDossier,
  loadPayload,
  loadRun,
  refreshDiscoveries,
  sendFeedback,
  startRun,
  useRefreshWhile,
} from "../data/discoveriesFeed";
import { ApiError } from "../data/remote";
import { caseById } from "../domain/cases";
import {
  CERTAINTY_LEVEL,
  NOVELTY_LABEL,
  NO_FINDINGS_TEXT,
  ORIGIN_LABEL,
  SEVERITY_LEVEL,
  SUPPORT_LABEL,
  agentLogWhat,
  feedbackBody,
  firstAction,
  formatImpact,
  impactHeadline,
  restOfAction,
  formatValue,
  knownCaseId,
  runIsDone,
  runSummaryLine,
  statusLine,
  statusOf,
  textNotes,
  writeErrorMessage,
  type Discovery,
  type Gate,
  type FeedStatus,
  type Revision,
} from "../domain/discoveries";
import {
  useDiscoveryRecords,
  useDiscoveryView,
} from "../domain/discoveryStore";
import { useLoop } from "../domain/loop";
import { roleById, type RoleId } from "../domain/roles";
import { fmtDate } from "../lib/format";
import { plainWords } from "../lib/plain";

/** Display-only tidy-up of agent text: plain words, no "189,519.0 t", no "BOTADERO_RIPIOS". */
const show = (text: string): string =>
  plainWords(text)
    .replace(/(\d)\.0(?=\s|$)/g, "$1")
    .replace(/\b([A-ZÁÉÍÓÚÑ]{2,})_(?=[A-ZÁÉÍÓÚÑ]{2,}\b)/g, "$1 ");
import { fmtRange } from "../lib/range";
import { useRole } from "../lib/store";

const UNAVAILABLE =
  "El agente de descubrimientos corre con el backend en vivo.";
const REFORMULATING = "El agente está reformulando la propuesta";
const MIN_REASON = 10;

export default function Discoveries({ id }: { id?: string }) {
  return id ? <Detail id={id} /> : <Feed />;
}

/* ---------- shared bits ---------- */

function useDefaultRole(): [RoleId, (r: RoleId) => void] {
  const [viewRole] = useRole();
  return useState<RoleId>(viewRole === "todos" ? "gerente" : viewRole);
}

const PRIORITY_WORD: Record<Discovery["priority"], string> = {
  critica: "crítica",
  alta: "alta",
  media: "media",
  baja: "baja",
};

function Marks({ d }: { d: Discovery }) {
  const notes = textNotes(d);
  return (
    <div className="row gap-x-4 gap-y-1.5">
      <Severity
        level={SEVERITY_LEVEL[d.priority]}
        label={`Prioridad ${PRIORITY_WORD[d.priority]}`}
      />
      <CertaintyMark level={CERTAINTY_LEVEL[d.certainty]} />
      <span className="small muted">{ORIGIN_LABEL[d.origin]}</span>
      {d.novelty !== "nuevo" && (
        <span className="small muted">
          {NOVELTY_LABEL[d.novelty]} · rev {d.revision}
        </span>
      )}
      {notes.map((n) => (
        <span key={n} className="small muted">
          {n}
        </span>
      ))}
    </div>
  );
}

/* ---------- feed ---------- */

type Tab = FeedStatus;
const TAB_LABEL: Record<Tab, string> = {
  new: "Nuevos",
  review: "En revisión",
  approved: "Aprobados",
  dismissed: "Descartados",
};
const EMPTY_TAB: Record<Tab, string> = {
  new: "No hay descubrimientos nuevos.",
  review: "Nada está en revisión.",
  approved: "Todavía no has aprobado ninguno.",
  dismissed: "Todavía no has descartado ninguno.",
};

function Feed() {
  const view = useDiscoveryView(true);
  const { feed, items, counts } = view;
  const [tab, setTab] = useState<Tab>("new");
  const [now] = useState(() => Date.now());
  const shown = items.filter((d) => view.statusOf(d) === tab);
  const status = feed.status;
  useRefreshWhile(feed.phase === "ready" && counts.review > 0);
  return (
    <div className="grid gap-6">
      <PageHead
        eyebrow="Descubrimientos"
        title="Lo que el agente encontró en tus datos"
        lede="Patrones que el agente probó con evidencia. Tú decides qué hacer con cada uno."
      >
        {feed.phase === "ready" && status && (
          <p className="small muted">{statusLine(status, now)}</p>
        )}
      </PageHead>

      {feed.phase === "loading" && (
        <p role="status" className="small muted">
          Consultando al agente…
        </p>
      )}

      {(feed.phase === "unavailable" || feed.phase === "error") && (
        <div className="grid justify-items-start gap-3">
          <EmptyState title={UNAVAILABLE} />
          <div className="row">
            <SourceBadge />
            {feed.phase === "error" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refreshDiscoveries()}
              >
                Reintentar
              </Button>
            )}
          </div>
        </div>
      )}

      {feed.phase === "ready" && (
        <>
          <RunControl />
          <Segmented<Tab>
            ariaLabel="Estado de los descubrimientos"
            value={tab}
            onChange={setTab}
            options={(Object.keys(TAB_LABEL) as Tab[]).map((t) => ({
              value: t,
              label: `${TAB_LABEL[t]} (${counts[t]})`,
            }))}
          />
          {shown.length === 0 ? (
            <EmptyState
              title={
                tab === "new" && status?.state === "no_findings"
                  ? NO_FINDINGS_TEXT
                  : EMPTY_TAB[tab]
              }
            />
          ) : (
            <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2">
              {shown.map((d) => (
                <Row key={d.id} d={d} status={tab} />
              ))}
            </ul>
          )}
          <AskAgent />
        </>
      )}
    </div>
  );
}

function Row({ d, status }: { d: Discovery; status: Tab }) {
  const known = knownCaseId(d, (c) => !!caseById(c));
  const head = impactHeadline(d.impact);
  return (
    <li className="relative grid content-start gap-4 rounded-xl border bg-card p-5 transition-colors hover:border-foreground/30">
      <div className="row gap-x-4 gap-y-1">
        <Severity
          level={SEVERITY_LEVEL[d.priority]}
          label={`Prioridad ${PRIORITY_WORD[d.priority]}`}
        />
        <CertaintyMark level={CERTAINTY_LEVEL[d.certainty]} />
        {status === "review" && <Status tone="neutral">{REFORMULATING}</Status>}
      </div>
      <a
        href={`#/descubrimientos/${d.id}`}
        className="font-semibold leading-snug text-foreground no-underline after:absolute after:inset-0 after:rounded-xl hover:underline"
      >
        {show(d.question)}
      </a>
      <div className="grid gap-1">
        <p className="m-0 text-3xl font-semibold tabular-nums">
          {head.value}
          {head.unit && (
            <span className="ml-1.5 text-base font-medium text-muted-foreground">
              {head.unit}
            </span>
          )}
        </p>
        <p className="small muted m-0">{show(d.impact.label)}</p>
      </div>
      <p className="m-0 text-sm">
        <span className="font-medium">Qué hacer: </span>
        {show(firstAction(d.recommended_decision))}
      </p>
      <div className="row small mt-auto justify-between gap-y-1">
        <span className="font-medium text-primary">
          Ver evidencia y decidir →
        </span>
        {known && (
          <a href={`#/decision/${known}`} className="relative z-10 muted">
            Ya está en tus decisiones
          </a>
        )}
      </div>
    </li>
  );
}

/* "Analizar periodo": asks the server for a run and follows it while the page is open. */
function RunControl() {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  /** Set when the server said this data version was already analysed. */
  const [skipped, setSkipped] = useState(false);
  const fromId = useId();
  const toId = useId();

  useEffect(() => {
    if (!runId) return;
    let alive = true;
    const tick = async () => {
      try {
        const r = await loadRun(runId);
        if (!alive) return;
        if (runIsDone(r.state)) {
          setRunId(null);
          const summary = r.summary ? runSummaryLine(r.summary) : "";
          setText(
            r.state === "failed"
              ? `El análisis falló${r.message ? `: ${r.message}` : "."}`
              : summary ||
                  (r.state === "no_findings"
                    ? NO_FINDINGS_TEXT
                    : "Análisis terminado."),
          );
          void refreshDiscoveries();
        } else {
          setText("Analizando el periodo…");
        }
      } catch {
        if (alive)
          setText("No se pudo consultar el análisis; sigue en el servidor.");
      }
    };
    void tick();
    const t = setInterval(() => void tick(), 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [runId]);

  const launch = (force: boolean) => {
    setError("");
    setText("");
    setSkipped(false);
    startRun({ from: from || undefined, to: to || undefined, force })
      .then((r) => {
        setOpen(false);
        if (r.skipped) {
          setSkipped(true);
          // The server's own text mentions its `force` flag; say it in plain words instead.
          setText("Esta versión de los datos ya fue analizada.");
        } else {
          setRunId(r.run_id);
          setText("Análisis iniciado…");
        }
      })
      .catch((err: unknown) =>
        setError(
          err instanceof ApiError
            ? writeErrorMessage(err.status, err.detail)
            : err instanceof Error
              ? err.message
              : "No se pudo iniciar el análisis.",
        ),
      );
  };

  if (!canWrite()) return null;
  return (
    <section aria-label="Analizar un periodo" className="grid gap-3">
      <div className="row">
        <Button
          variant="outline"
          type="button"
          aria-expanded={open}
          disabled={!!runId}
          onClick={() => setOpen((o) => !o)}
        >
          <Sparkles aria-hidden="true" />
          Analizar periodo
        </Button>
        {text && (
          <span role="status" className="small">
            {text}
          </span>
        )}
        {skipped && (
          <Button
            variant="outline"
            size="sm"
            type="button"
            onClick={() => launch(true)}
          >
            Analizar de nuevo
          </Button>
        )}
      </div>
      {error && !open && (
        <p role="alert" className="small font-medium text-destructive">
          {error}
        </p>
      )}
      {open && (
        <form
          className="grid max-w-xl gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            launch(false);
          }}
        >
          <div className="action-meta">
            <Field label="Desde (opcional)" htmlFor={fromId}>
              <Input
                id={fromId}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field label="Hasta (opcional)" htmlFor={toId}>
              <Input
                id={toId}
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
          </div>
          {error && (
            <p role="alert" className="small font-medium text-destructive">
              {error}
            </p>
          )}
          <div className="row">
            <Button type="submit">Iniciar análisis</Button>
            <span className="small muted">
              Sin fechas, el agente usa el periodo por defecto.
            </span>
          </div>
        </form>
      )}
      {(open || runId) && (
        <p className="small muted">
          El análisis sigue en el servidor aunque cierres esta página.
        </p>
      )}
    </section>
  );
}

/* ---------- detail (the dossier) ---------- */

function Detail({ id }: { id: string }) {
  const view = useDiscoveryView(true);
  const { store } = view;
  const [dossier, setDossier] = useState<{
    discovery: Discovery;
    revisions: Revision[];
  } | null>(null);
  const live = view.feed.phase === "ready";
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  useRefreshWhile(live && view.counts.review > 0);

  useEffect(() => {
    let alive = true;
    if (view.feed.phase === "ready")
      void loadDossier(id).then((r) => alive && setDossier(r));
    return () => {
      alive = false;
    };
  }, [id, view.feed.phase, view.feed.items]);

  const fromFeed = view.items.find((d) => d.id === id);
  const d = dossier?.discovery ?? fromFeed ?? store.records[id]?.discovery;

  const back = (
    <Breadcrumb className="no-print">
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink href="#/">Inicio</BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          {d ? (
            <BreadcrumbLink href="#/descubrimientos">
              Descubrimientos
            </BreadcrumbLink>
          ) : (
            <BreadcrumbPage>Descubrimientos</BreadcrumbPage>
          )}
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );

  if (!d) {
    return (
      <>
        {back}
        <h1 className="sr-only">Descubrimiento</h1>
        {view.feed.phase === "loading" ? (
          <p role="status" className="small muted">
            Consultando al agente…
          </p>
        ) : view.feed.phase === "ready" ? (
          <EmptyState title="No encontramos este descubrimiento.">
            <a href="#/descubrimientos">Ver todos los descubrimientos →</a>
          </EmptyState>
        ) : (
          <EmptyState title={UNAVAILABLE} />
        )}
      </>
    );
  }

  const status = statusOf(d, store);
  const known = knownCaseId(d, (c) => !!caseById(c));
  const head = impactHeadline(d.impact);
  const hasCi = d.impact.ci_low !== null && d.impact.ci_high !== null;
  const how = restOfAction(d.recommended_decision);
  return (
    <>
      {back}
      <header className="page-head">
        <h1 className="max-w-[28ch] sm:max-w-[40ch]">{show(d.question)}</h1>
        <Marks d={d} />
      </header>

      {/* 1. The answer: one number, what it means, why it matters. */}
      <section
        aria-labelledby="found"
        className="grid max-w-4xl gap-4 rounded-xl border bg-card p-5 sm:p-6"
      >
        <h2 id="found" className="eyebrow">
          Lo que encontró
        </h2>
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] sm:items-end">
          <div className="grid gap-1">
            <p className="m-0 text-4xl font-semibold tabular-nums">
              {head.value}
              {head.unit && (
                <span className="ml-2 text-lg font-medium text-muted-foreground">
                  {head.unit}
                </span>
              )}
            </p>
            <p className="m-0 text-sm">{show(d.impact.label)}</p>
            {hasCi && (
              <p className="small muted m-0">
                Rango probable: {formatImpact(d.impact).split("rango ")[1]}
              </p>
            )}
          </div>
          {d.figures.length > 1 && (
            <dl className="m-0 grid gap-2 sm:border-l sm:pl-5">
              {d.figures.slice(0, 3).map((f) => (
                <div
                  key={f.label}
                  className="flex items-baseline justify-between gap-4"
                >
                  <dt className="small muted">{show(f.label)}</dt>
                  <dd className="m-0 text-sm font-semibold tabular-nums">
                    {formatValue(f.value, f.unit)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {d.why_it_matters && (
          <p className="m-0 max-w-[78ch] border-t pt-4 text-sm">
            <span className="font-medium">Por qué importa: </span>
            {show(d.why_it_matters)}
          </p>
        )}
        {known && (
          <a className="small w-fit" href={`#/decision/${known}`}>
            Ya está en tus decisiones: {caseById(known)?.title ?? known} →
          </a>
        )}
      </section>

      {/* 2. What to do, with the human's choice right under it. */}
      <Panel
        className="max-w-4xl border-l-4 border-l-primary"
        aria-labelledby="rec"
      >
        <h2 className="eyebrow" id="rec">
          Qué te propone el agente
        </h2>
        <p className="m-0 text-lg font-semibold leading-snug">
          {show(firstAction(d.recommended_decision))}
        </p>
        {how && <p className="m-0 max-w-[78ch] text-sm">{show(how)}</p>}
        {d.owner_suggested && (
          <p className="small muted m-0">
            Responsable sugerido: {d.owner_suggested}
          </p>
        )}
        <div className="border-t pt-4">
          <Actions d={d} status={status} />
        </div>
      </Panel>

      {/* 3. Questions for the agent, then how it was proven (collapsed). */}
      <AskAgent
        discoveryId={d.id}
        resultIds={d.result_ids}
        onOpenEvidence={() => {
          setEvidenceOpen(true);
          window.setTimeout(
            () =>
              document
                .getElementById("evidence")
                ?.scrollIntoView({ behavior: "smooth", block: "start" }),
            150,
          );
        }}
      />

      <Disclosure
        id="evidence"
        open={evidenceOpen}
        onOpenChange={setEvidenceOpen}
        title="¿Cómo lo comprobó? Ver evidencia"
      >
        <p className="max-w-[78ch] text-sm">{show(d.summary)}</p>
        <Dossier d={d} revisions={dossier?.revisions ?? []} live={live} />
      </Disclosure>
    </>
  );
}

function Dl({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="qa">
      {rows
        .filter(([, v]) => v !== null && v !== "" && v !== undefined)
        .map(([k, v]) => (
          <div key={k} className="contents">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

const AUTHOR_LABEL: Record<string, string> = {
  agent: "agente",
  followup: "agente (a tu solicitud)",
  human: "persona",
};

const CHECK_LABEL: Record<string, string> = {
  existence: "Existencia",
  magnitude: "Magnitud",
  consistency: "Consistencia",
  contradiction: "Sin contradicciones",
  reproducibility: "Reproducibilidad",
  actionability: "Accionable",
  novelty: "Novedad",
  multiple_comparisons: "Comparaciones múltiples",
};

/* Evidence Gate: every named check with its result and detail. All-pass collapses to one line. */
function GateChecklist({ gate }: { gate: Gate }) {
  const ok = gate.checks.filter((c) => c.passed).length;
  const list = (
    <ul className="m-0 grid list-none gap-1.5 p-0 text-sm">
      {gate.checks.map((c) => (
        <li key={c.name} className="flex gap-2">
          <span aria-hidden="true">{c.passed ? "✓" : "✗"}</span>
          <span>
            <span className="font-medium">{CHECK_LABEL[c.name] ?? c.name}</span>
            <span className="sr-only">
              {c.passed ? ": cumple" : ": no cumple"}
            </span>
            {c.detail && (
              <span className="text-muted-foreground"> · {c.detail}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="grid gap-2">
      <h3>Compuerta de evidencia</h3>
      <p className="small">
        {gate.passed ? "✓" : "✗"} {ok} de {gate.checks.length} comprobaciones
        {gate.passed ? "" : "; falló la compuerta"}
      </p>
      {list}
    </div>
  );
}

const NUMERIC = /^[-−+]?[\d.,\s]+(%|[a-zA-Z/]{0,8})?$/;

function Dossier({
  d,
  revisions,
  live,
}: {
  d: Discovery;
  revisions: Revision[];
  live: boolean;
}) {
  const e = d.evidence;
  const history: Revision[] = revisions.length
    ? revisions
    : [
        {
          revision: d.revision,
          at: d.created_at,
          author: "agent",
          text_source: d.text_source,
          summary: "",
          recommended_decision: "",
          gate: null,
        },
      ];
  const gate = history.find((r) => r.revision === d.revision)?.gate ?? null;
  return (
    <div className="grid gap-6">
      <Dl
        rows={[
          ["Hipótesis", d.hypothesis],
          ["Método", e.method],
          ["Observaciones (n)", e.n === null ? "" : formatValue(e.n, "")],
          ["Clústeres", e.clusters === null ? "" : formatValue(e.clusters, "")],
          ["Semilla", e.seed === null ? "" : String(e.seed)],
          ["Periodo", e.period ? fmtRange(e.period.from, e.period.to) : ""],
          ["Nivel de respaldo", SUPPORT_LABEL[d.support_level]],
          ["Cómo verificarlo", d.verification_method],
          ["Novedad", NOVELTY_LABEL[d.novelty]],
          [
            "Limitaciones",
            d.limitations.length > 1 ? (
              <ul className="plain m-0">
                {d.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            ) : (
              (d.limitations[0] ?? "")
            ),
          ],
          [
            "Resultados",
            d.result_ids.length ? (
              <span className="break-words">
                {d.result_ids.map((r, i) => (
                  <span key={r}>
                    {i > 0 && ", "}
                    <code>{r}</code>
                  </span>
                ))}
              </span>
            ) : (
              ""
            ),
          ],
        ]}
      />

      {d.alternatives.length > 0 && (
        <div className="grid gap-2">
          <h3>Alternativas evaluadas</h3>
          <ul className="plain">
            {d.alternatives.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      {e.table && (
        <ul
          aria-label="Tabla de evidencia"
          className="m-0 grid list-none divide-y rounded-lg border bg-card p-0 sm:hidden"
        >
          {e.table.rows.map((r, ri) => (
            <li key={ri} className="grid gap-1 px-4 py-3 text-sm">
              <span className="font-medium break-words">{r[0]}</span>
              <dl className="m-0 grid gap-x-4 gap-y-0.5 [grid-template-columns:minmax(0,1fr)_auto]">
                {r.slice(1).map((cell, ci) => (
                  <div key={ci} className="contents">
                    <dt className="text-muted-foreground">
                      {e.table?.columns[ci + 1]}
                    </dt>
                    <dd className="m-0 text-right tabular-nums">{cell}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}

      {e.table && (
        <div className="table-wrap hidden sm:block">
          <Table>
            <TableHeader>
              <TableRow>
                {e.table.columns.map((c, i) => (
                  <TableHead
                    key={c}
                    scope="col"
                    className={i > 0 ? "text-right" : undefined}
                  >
                    {c}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {e.table.rows.map((r, ri) => (
                <TableRow key={ri}>
                  {r.map((cell, ci) => (
                    <TableCell
                      key={ci}
                      className={
                        ci > 0 && NUMERIC.test(cell)
                          ? "text-right tabular-nums"
                          : undefined
                      }
                    >
                      {cell}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {gate && <GateChecklist gate={gate} />}

      <Payload id={d.id} live={live} />

      <div className="grid gap-2">
        <h3>Historial de revisiones</h3>
        <ol className="m-0 grid list-none gap-3 border-l p-0 pl-4">
          {history.map((r) => (
            <li key={r.revision} className="grid gap-0.5 text-sm">
              <span className="font-medium">
                Revisión {r.revision}
                {r.revision === d.revision ? " (actual)" : ""}
                <span className="font-normal text-muted-foreground">
                  {" "}
                  · {AUTHOR_LABEL[r.author] ?? r.author}
                  {r.at && ` · ${fmtDate(r.at)}`}
                  {r.gate && !r.gate.passed && " · no pasó la compuerta"}
                </span>
              </span>
              {r.summary && (
                <span className="text-muted-foreground">{r.summary}</span>
              )}
              {r.recommended_decision &&
                r.recommended_decision !== d.recommended_decision && (
                  <span className="text-muted-foreground">
                    Decisión propuesta: {r.recommended_decision}
                  </span>
                )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Payload({ id, live }: { id: string; live: boolean }) {
  const [state, setState] = useState<
    | { s: "idle" }
    | { s: "loading" }
    | { s: "ok"; text: string }
    | { s: "none"; msg: string }
  >({ s: "idle" });
  if (!live) return null;
  const load = () => {
    setState({ s: "loading" });
    loadPayload(id)
      .then((p) => setState({ s: "ok", text: JSON.stringify(p, null, 2) }))
      .catch((e: unknown) =>
        setState({
          s: "none",
          msg:
            e instanceof ApiError && e.status === 404
              ? "No se envió nada al modelo: el texto salió de la plantilla."
              : "No se pudo leer lo enviado al modelo.",
        }),
      );
  };
  return (
    <div className="grid gap-2">
      {state.s !== "ok" && (
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          disabled={state.s === "loading"}
          onClick={load}
        >
          Ver lo que se envió al modelo
        </Button>
      )}
      {state.s === "none" && <p className="small muted">{state.msg}</p>}
      {state.s === "ok" && (
        <>
          <h3>Lo que se envió al modelo</h3>
          <pre className="m-0 whitespace-pre-wrap break-words rounded-md border bg-muted p-3 text-xs">
            {state.text}
          </pre>
        </>
      )}
    </div>
  );
}

/* ---------- actions: four human verdicts, each with a written reason ---------- */

type Mode = "modify" | "evidence" | "dismiss";
const MODE = {
  modify: {
    button: "Pedir cambios",
    submit: "Enviar cambios",
    verdict: "modify",
    action: "modification_requested",
    outcome: "con cambios solicitados",
    stage: "descubrimiento",
    label: "¿Qué debe cambiar?",
  },
  evidence: {
    button: "Pedir más evidencia",
    submit: "Pedir evidencia",
    verdict: "request_evidence",
    action: "evidence_requested",
    outcome: "con más evidencia solicitada",
    stage: "descubrimiento",
    label: "¿Qué evidencia falta?",
  },
  dismiss: {
    button: "Descartar",
    submit: "Descartar descubrimiento",
    verdict: "dismiss",
    action: "dismissed",
    outcome: "descartada",
    stage: "aprendizaje",
    label: "¿Por qué lo descartas?",
  },
} as const;

function Actions({ d, status }: { d: Discovery; status: FeedStatus }) {
  const { store, act } = useDiscoveryRecords();
  const { addLog } = useLoop();
  const [viewRole] = useRole();
  const [mode, setMode] = useState<Mode | null>(null);
  /** One line when the server did not take the verdict (the local record is kept). */
  const [syncMsg, setSyncMsg] = useState("");
  const rec = store.records[d.id];
  const note = syncMsg ? (
    <p role="alert" className="small font-medium text-destructive">
      {syncMsg}
    </p>
  ) : null;

  if (status === "review")
    return (
      <section aria-label="Estado" className="grid gap-1">
        <Status tone="neutral">{REFORMULATING}</Status>
        {note}
        {rec?.reason && (
          <p className="small muted max-w-[78ch]">Tu solicitud: {rec.reason}</p>
        )}
      </section>
    );
  if (status === "approved")
    return (
      <section aria-label="Estado" className="grid gap-1">
        <p className="text-sm">
          Aprobada
          {rec ? ` por ${roleById(rec.role as RoleId).name}` : ""}.{" "}
          <a href={`#/decision/${d.id}`}>Abrir la decisión →</a>
        </p>
        {rec?.learned && (
          <p className="small muted">
            Aprendizaje cerrado: {rec.learned.outcome}.
          </p>
        )}
      </section>
    );
  if (status === "dismissed")
    return (
      <section aria-label="Estado" className="grid gap-1">
        <p className="text-sm">Descartado.</p>
        {note}
        {rec?.reason && (
          <p className="small muted max-w-[78ch]">Motivo: {rec.reason}</p>
        )}
      </section>
    );

  const role: RoleId = viewRole === "todos" ? "gerente" : viewRole;
  return (
    <section
      aria-label="Tu decisión sobre este descubrimiento"
      className="grid gap-4"
    >
      <div className="row">
        <Button
          type="button"
          onClick={() => {
            act(d, "approved", role);
            window.location.hash = `#/decision/${d.id}`;
          }}
        >
          Aprobar propuesta
        </Button>
        {(Object.keys(MODE) as Mode[]).map((m) => (
          <Button
            key={m}
            type="button"
            variant="outline"
            aria-expanded={mode === m}
            onClick={() => setMode(mode === m ? null : m)}
          >
            {MODE[m].button}
          </Button>
        ))}
      </div>
      <p className="small muted m-0">
        Aprobar lleva la propuesta a una decisión que tú revisas y registras. El
        agente no ejecuta nada.
      </p>
      {mode && (
        <ReasonForm
          key={mode}
          d={d}
          mode={mode}
          onDone={(roleId, reason, edited) => {
            const m = MODE[mode];
            act(d, m.action, roleId, { reason, editedProposal: edited });
            void sendFeedback(
              d.id,
              feedbackBody(m.verdict, reason, roleId, {
                edited_proposal: edited,
              }),
            ).then((msg) => setSyncMsg(msg ?? ""));
            addLog(d.id, {
              stage: m.stage,
              role: roleId,
              what: agentLogWhat(d.revision, m.outcome, roleById(roleId).name),
              why: reason,
            });
            setMode(null);
          }}
        />
      )}
    </section>
  );
}

function ReasonForm({
  d,
  mode,
  onDone,
}: {
  d: Discovery;
  mode: Mode;
  onDone: (role: RoleId, reason: string, edited?: string) => void;
}) {
  const m = MODE[mode];
  const [role, setRole] = useDefaultRole();
  const [reason, setReason] = useState("");
  const [proposal, setProposal] = useState(d.recommended_decision);
  const [error, setError] = useState("");
  const reasonId = useId();
  const proposalId = useId();
  return (
    <form
      className="grid max-w-2xl gap-4 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim().length < MIN_REASON) {
          setError(`Escribe un motivo (al menos ${MIN_REASON} caracteres).`);
          return;
        }
        // The server requires the edited proposal on "modify" (even if unchanged).
        if (mode === "modify" && !proposal.trim()) {
          setError("Escribe cómo debería quedar la propuesta.");
          return;
        }
        onDone(role, reason.trim(), mode === "modify" ? proposal : undefined);
      }}
    >
      <Field
        label={m.label}
        required
        htmlFor={reasonId}
        error={error}
        hint={
          <span className="tabular-nums">
            {reason.trim().length} de {MIN_REASON} caracteres como mínimo
          </span>
        }
      >
        <Textarea
          id={reasonId}
          rows={2}
          className="min-h-16"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) setError("");
          }}
          aria-invalid={error ? true : undefined}
        />
      </Field>
      {mode === "modify" && (
        <Field
          label="Propuesta con tus cambios"
          required
          htmlFor={proposalId}
          hint="Parte de la propuesta del agente; edítala para decirle cómo debería quedar."
        >
          <Textarea
            id={proposalId}
            rows={3}
            value={proposal}
            onChange={(e) => setProposal(e.target.value)}
          />
        </Field>
      )}
      <div className="action-meta">
        <RoleSelect
          value={role}
          onChange={setRole}
          label="Quién lo pide (rol)"
        />
      </div>
      <div>
        <Button type="submit" variant="outline">
          {m.submit}
        </Button>
      </div>
    </form>
  );
}
