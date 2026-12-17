/* Home. Design principle: "El usuario no necesita convertirse en analista para
   mejorar su operación." The role changes the whole screen: its question, its
   numbers, what to do and its next action. Statistics stay one click below. */
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Certainty,
  PageHead,
  Panel,
  Severity,
  Src,
  Status,
} from "../components/brecha";
import { PERIOD_LABEL, shift, total, unregisteredShareOfReal } from "../data";
import { indicatorText, useActions } from "../domain/actions";
import { CASES, caseById, priorityScore, type CaseId } from "../domain/cases";
import {
  DECISIONS,
  ROLE_HOME,
  decisionFor,
  type RoleHome,
} from "../domain/decisions";
import {
  DECISION_LABEL,
  useLoop,
  type LoopState,
} from "../domain/loop";
import { roleById, type RoleId } from "../domain/roles";
import { kt, pct1 } from "../lib/format";
import { useDiscoveryView } from "../domain/discoveryStore";
import { useRole } from "../lib/store";

type Prio = NonNullable<ReturnType<typeof caseById>>["priority"];
type Cert = NonNullable<ReturnType<typeof caseById>>["certainty"];
type StatusTone = React.ComponentProps<typeof Status>["tone"];

const SEVERITY: Record<Prio, 1 | 2 | 3 | 4> = {
  critical: 4,
  serious: 3,
  warning: 2,
  neutral: 1,
};
const CERTAINTY_LEVEL: Record<Cert, 1 | 2 | 3> = {
  alta: 3,
  media: 2,
  condicionada: 1,
};
const RAIL: Record<Prio, string> = {
  critical: "bg-critical",
  serious: "bg-serious",
  warning: "bg-warning",
  neutral: "bg-axis",
};

/** One line, only when the live agent has findings waiting for a verdict. */
function DiscoveryLine() {
  const n = useDiscoveryView().counts.new;
  if (n === 0) return null;
  return (
    <p className="text-sm">
      <a href="#/descubrimientos">
        {n} {n === 1 ? "descubrimiento nuevo" : "descubrimientos nuevos"} del
        agente →
      </a>
    </p>
  );
}

export default function Home() {
  const [role] = useRole();
  return role === "todos" ? <AllHome /> : <RoleScreen role={role} />;
}

/** Headline figures: big numbers, no box per number. */
function HeroStrip({
  figures,
  note,
}: {
  figures: {
    label: string;
    value: string;
    note?: string;
    bar?: { pct: number; color: string };
  }[];
  note?: React.ReactNode;
}) {
  return (
    <div className="grid gap-5">
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {figures.map((f) => (
          <div key={f.label} className="min-w-0">
            <div className="text-sm text-muted-foreground">{f.label}</div>
            <div className="hero-number mt-1">{f.value}</div>
            {f.bar && (
              <div className="bar-track" aria-hidden="true">
                <div
                  className="bar-fill"
                  style={{ width: `${f.bar.pct}%`, background: f.bar.color }}
                />
              </div>
            )}
            {f.note && (
              <p className="mt-2 max-w-[44ch] text-sm text-muted-foreground">
                {f.note}
              </p>
            )}
          </div>
        ))}
      </div>
      {note}
    </div>
  );
}

function AllHome() {
  const { loops } = useLoop();
  const pending = DECISIONS.filter(
    (d) =>
      !loops[d.caseId]?.decision ||
      loops[d.caseId]?.decision?.verdict === "postergar",
  );
  const ordered = [...CASES]
    .sort((a, b) => priorityScore(b) - priorityScore(a))
    .map((c) => c.id);
  return (
    <div className="grid gap-8">
      <PageHead
        eyebrow="Decisiones pendientes"
        title={`Tu operación tiene ${pending.length} ${pending.length === 1 ? "situación que requiere" : "situaciones que requieren"} una decisión`}
        lede="Cada situación trae una decisión recomendada y su evidencia. Elige tu rol en «Ver como» (menú lateral) para ver solo lo que te toca."
      />
      <DiscoveryLine />
      <section aria-label="Cifras clave" className="grid gap-3">
        <HeroStrip
          figures={[
            {
              label: "Brecha de medición",
              value: kt(total.gap_t),
              note: `tonelaje por conciliar · ${pct1(unregisteredShareOfReal)} del tonelaje medido por las balanzas`,
            },
            {
              label: "Oportunidad productiva",
              value: `hasta ${kt(shift.lost_real_t_month)}`,
              note: "potencial teórico mensual en los cambios de guardia (techo, no promesa)",
            },
          ]}
        />
        <p className="text-sm text-muted-foreground">
          Datos históricos, {PERIOD_LABEL}.
        </p>
        <Src k={["impact", "shift"]} />
      </section>
      <Decisions ids={ordered} loops={loops} ranked level={2} leadPrimary />
    </div>
  );
}

/** Keep identifiers such as CA-03 from breaking across lines. */
function nowrapIds(text: string): React.ReactNode {
  return text.split(/\b([A-Z]{2}-\d+)\b/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function stateOf(loop?: LoopState): { tone: StatusTone; text: string } {
  const v = loop?.decision?.verdict;
  if (!v) return { tone: "warning", text: "Decisión pendiente" };
  return {
    tone: v === "aprobar" ? "good" : v === "rechazar" ? "neutral" : "warning",
    text: `Decisión: ${DECISION_LABEL[v].toLowerCase()}`,
  };
}

/** First decision as a lead block; the rest as compact ruled rows. */
function Decisions({
  ids,
  loops,
  ranked,
  level,
  leadPrimary,
}: {
  ids: CaseId[];
  loops: Record<string, LoopState | undefined>;
  ranked?: boolean;
  level: 2 | 3;
  leadPrimary?: boolean;
}) {
  const [first, ...rest] = ids;
  if (!first) return null;
  const H = level === 2 ? "h2" : "h3";
  return (
    <section
      aria-label="Decisiones pendientes, por prioridad"
      className="grid gap-4"
    >
      <LeadDecision
        caseId={first}
        loop={loops[first]}
        H={H}
        rank={ranked ? 1 : undefined}
        primary={leadPrimary}
      />
      {rest.length > 0 && (
        <ul className="m-0 list-none divide-y rounded-xl border bg-card p-0">
          {rest.map((id, i) => (
            <DecisionRow
              key={id}
              caseId={id}
              loop={loops[id]}
              H={H}
              rank={ranked ? i + 2 : undefined}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function LeadDecision({
  caseId,
  loop,
  H,
  rank,
  primary,
}: {
  caseId: CaseId;
  loop?: LoopState;
  H: "h2" | "h3";
  rank?: number;
  primary?: boolean;
}) {
  const c = caseById(caseId)!;
  const d = decisionFor(caseId);
  const st = stateOf(loop);
  const cta = loop?.decision ? "Continuar" : "Tomar la decisión";
  return (
    <article className="relative grid gap-x-8 gap-y-4 overflow-hidden rounded-xl border bg-card py-5 pr-5 pl-7 ">
      <span
        aria-hidden="true"
        className={cn("absolute inset-y-0 left-0 w-1.5", RAIL[c.priority])}
      />
      <div className="grid min-w-0 content-start gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {rank != null && (
            <span className="text-sm font-semibold text-muted-foreground">
              Prioridad #{rank}
            </span>
          )}
          <Severity level={SEVERITY[c.priority]} label={c.priorityLabel} />
          <Certainty level={CERTAINTY_LEVEL[c.certainty]} />
          <Status tone={st.tone}>{st.text}</Status>
        </div>
        <H className="max-w-[56ch] text-xl">
          <a
            href={`#/decision/${caseId}`}
            className="text-foreground no-underline hover:underline"
          >
            {nowrapIds(d.question)}
          </a>
        </H>
        <p className="max-w-[72ch]">
          <strong>Decisión recomendada:</strong> {nowrapIds(d.recommendation)}.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant={primary ? "default" : "outline"}>
          <a href={`#/decision/${caseId}`} aria-label={`${cta}: ${d.question}`}>
            {cta}
            <ArrowRight aria-hidden="true" />
          </a>
        </Button>
      </div>
    </article>
  );
}

function DecisionRow({
  caseId,
  loop,
  H,
  rank,
}: {
  caseId: CaseId;
  loop?: LoopState;
  H: "h2" | "h3";
  rank?: number;
}) {
  const c = caseById(caseId)!;
  const d = decisionFor(caseId);
  const st = stateOf(loop);
  return (
    <li className="relative grid gap-x-6 gap-y-2 py-4 pr-4 pl-6 md:grid-cols-[2rem_minmax(0,1fr)_minmax(0,300px)_150px_2.75rem] md:items-center">
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-y-3 left-0 w-1 rounded-r",
          RAIL[c.priority],
        )}
      />
      <span className="text-sm font-semibold text-muted-foreground">
        {rank != null ? `#${rank}` : ""}
      </span>
      <div className="min-w-0">
        <H className="text-base font-semibold">
          <a
            href={`#/decision/${caseId}`}
            className="text-foreground no-underline hover:underline"
          >
            {nowrapIds(d.question)}
          </a>
        </H>
        <p className="mt-0.5 max-w-[60ch] text-sm text-muted-foreground">
          {nowrapIds(d.recommendation)}.
        </p>
      </div>
      <div className="tnum md:text-right">
        <div className="text-lg font-semibold whitespace-nowrap">
          {c.headline.value}
        </div>
        <div className="text-xs text-muted-foreground">
          {nowrapIds(c.headline.label)}
        </div>
      </div>
      <div className="grid gap-1">
        <Severity level={SEVERITY[c.priority]} label={c.priorityLabel} />
        <Status tone={st.tone}>{st.text}</Status>
      </div>
      <Button
        asChild
        variant="ghost"
        size="icon"
        className="hidden justify-self-end md:inline-flex"
      >
        <a href={`#/decision/${caseId}`} aria-label={`Abrir: ${d.question}`}>
          <ArrowRight aria-hidden="true" />
        </a>
      </Button>
    </li>
  );
}

function RoleScreen({ role }: { role: RoleId }) {
  const h: RoleHome = ROLE_HOME[role];
  const { loops } = useLoop();
  const { actions } = useActions();
  // The role's primary decision first, then its focus order, then the rest.
  const rank = (c: CaseId) =>
    c === h.primary ? -1 : h.focus.includes(c) ? h.focus.indexOf(c) : 99;
  const next = actions
    .filter(
      (a) =>
        a.owner === role && a.state !== "hecho" && a.state !== "verificado",
    )
    .sort((a, b) => rank(a.caseId) - rank(b.caseId))[0];
  const max = Math.max(...h.numbers.map((n) => n.value));
  const qa: [string, React.ReactNode][] = [
    ["Por qué importa", h.why],
    ["Qué hacer", h.todo],
    ["Cómo medirlo", h.howKnow],
    [
      "Qué falta saber",
      <>
        {caseById(h.primary)?.unknowns[0]}{" "}
        <a href={`#/decision/${h.primary}?etapa=demostracion`}>
          Ver la evidencia y su respaldo →
        </a>
      </>,
    ],
  ];
  return (
    <div className="grid gap-8">
      <PageHead
        eyebrow={`${roleById(role).name} · ${roleById(role).question}`}
        title={h.title}
      />
      <DiscoveryLine />
      <section aria-label="Lo que importa" className="grid gap-5">
        <HeroStrip
          figures={h.numbers.map((n, i) => ({
            label: n.label,
            value: n.display,
            bar: h.bars
              ? {
                  pct: (100 * n.value) / max,
                  color: i === 0 ? "var(--series-1)" : "var(--series-2)",
                }
              : undefined,
          }))}
          note={
            <>
              {h.numbersNote && (
                <p className="max-w-[68ch] text-sm text-muted-foreground">
                  {h.numbersNote}
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                Datos históricos, {PERIOD_LABEL}.
              </p>
              <Src k={h.src} />
            </>
          }
        />
        <dl className="m-0 grid gap-x-10 gap-y-5 border-t pt-5 md:grid-cols-2">
          {qa.map(([label, text]) => (
            <div key={label} className="max-w-[68ch]">
              <dt className="eyebrow mb-1">{label}</dt>
              <dd className="m-0">{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Panel variant="plain" aria-labelledby="next">
        <h2 id="next">Tu próxima acción recomendada</h2>
        {next ? (
          <>
            <p className="lead-action">{next.title}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild>
                <a href={`#/decision/${next.caseId}?etapa=intervencion`}>
                  Abrir la intervención
                  <ArrowRight aria-hidden="true" />
                </a>
              </Button>
              <span className="text-sm text-muted-foreground">
                Parte de: {decisionFor(next.caseId).question} · indicador:{" "}
                {indicatorText(next)}
              </span>
            </div>
          </>
        ) : (
          <p>
            No tienes acciones pendientes. Revisa la decisión principal:{" "}
            <a href={`#/decision/${h.primary}`}>
              {decisionFor(h.primary).question}
            </a>
          </p>
        )}
      </Panel>

      <div className="grid gap-4 border-t pt-6">
        <h2>Tus decisiones</h2>
        <Decisions ids={h.focus} loops={loops} level={3} />
      </div>
    </div>
  );
}
