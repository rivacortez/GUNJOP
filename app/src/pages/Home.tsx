/* Home. Design principle: "El usuario no necesita convertirse en analista para
   mejorar su operación." The role changes the whole screen: its question, its
   numbers, what to do and its next action. Statistics stay one click below. */
import {
  Badge,
  CertaintyBadge,
  PageHead,
  PriorityBadge,
  Src,
  Tile,
} from "../components/ui";
import { shift, total, unregisteredShareOfReal } from "../data";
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
  STAGES,
  currentStage,
  useLoop,
  type LoopState,
} from "../domain/loop";
import { ROLES, roleById, type RoleId } from "../domain/roles";
import { kt, pct1 } from "../lib/format";
import { useRole } from "../lib/store";

export default function Home() {
  const [role, setRole] = useRole();
  return (
    <>
      <div
        className="role-switch no-print"
        role="group"
        aria-label="Ver la operación como"
      >
        {[{ id: "todos" as const, short: "Todos" }, ...ROLES].map((r) => (
          <button
            key={r.id}
            type="button"
            className="chip"
            aria-pressed={role === r.id}
            onClick={() => setRole(r.id)}
          >
            {r.short}
          </button>
        ))}
      </div>
      {role === "todos" ? <AllHome /> : <RoleScreen role={role} />}
      <p className="small muted">
        Demostración conceptual con datos históricos.
      </p>
    </>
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
    <>
      <PageHead
        eyebrow="brecha. · Lo que tu operación no ve, también le cuesta."
        title={`Tu operación tiene ${pending.length} ${pending.length === 1 ? "situación que requiere" : "situaciones que requieren"} una decisión`}
        lede="Cada situación trae una pregunta, una decisión recomendada y la evidencia para tomarla. Elige tu rol arriba para ver solo lo que te toca."
      />
      <section className="tiles" aria-label="Cifras clave">
        <Tile
          k="Brecha de medición"
          v={kt(total.gap_t)}
          d={`tonelaje por conciliar · ${pct1(unregisteredShareOfReal)} del tonelaje medido por las balanzas`}
          tone="critical"
          src={["impact"]}
        />
        <Tile
          k="Oportunidad productiva"
          v={`hasta ${kt(shift.lost_real_t_month)}`}
          d="potencial teórico mensual en los cambios de guardia (techo, no promesa)"
          tone="serious"
          src={["shift"]}
        />
      </section>
      <section
        className="case-list"
        aria-label="Decisiones pendientes, por prioridad"
      >
        {ordered.map((id, i) => (
          <DecisionCard key={id} caseId={id} rank={i + 1} loop={loops[id]} />
        ))}
      </section>
    </>
  );
}

export function DecisionCard({
  caseId,
  rank,
  loop,
}: {
  caseId: CaseId;
  rank?: number;
  loop?: LoopState;
}) {
  const c = caseById(caseId)!;
  const d = decisionFor(caseId);
  const stage = STAGES.find((s) => s.id === currentStage(loop));
  return (
    <a href={`#/decision/${caseId}`} className="case-card">
      <span className={`rail ${c.priority}`} aria-hidden="true" />
      <div className="body">
        <div className="row small">
          {rank != null && <span className="muted">#{rank}</span>}
          <PriorityBadge priority={c.priority} label={c.priorityLabel} />
          <CertaintyBadge certainty={c.certainty} />
          {loop?.decision ? (
            <Badge
              tone={
                loop.decision.verdict === "aprobar"
                  ? "good"
                  : loop.decision.verdict === "rechazar"
                    ? "neutral"
                    : "warning"
              }
            >
              Decisión: {DECISION_LABEL[loop.decision.verdict].toLowerCase()}
            </Badge>
          ) : (
            <Badge tone="warning">Decisión pendiente</Badge>
          )}
          <span className="muted">Etapa: {stage?.label}</span>
        </div>
        <h2>{d.question}</h2>
        <p>
          <strong>Decisión recomendada:</strong> {d.recommendation}.
        </p>
        <p className="small muted">{d.answers.saber}</p>
      </div>
      <div className="metric">
        <div className="v">{c.headline.value}</div>
        <div className="k">{c.headline.label}</div>
      </div>
    </a>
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
  return (
    <>
      <PageHead
        eyebrow={`${roleById(role).name} · ${roleById(role).question}`}
        title={h.title}
      />
      <section className="card role-hero" aria-label="Lo que importa">
        <div className="role-numbers">
          {h.numbers.map((n, i) => (
            <div key={n.label} className="role-number">
              <div className="k">{n.label}</div>
              <div
                className="hero-number"
                style={
                  i === 1 && h.bars ? { color: "var(--series-2)" } : undefined
                }
              >
                {n.display}
              </div>
              {h.bars && (
                <div className="bar-track" aria-hidden="true">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${(100 * n.value) / max}%`,
                      background:
                        i === 0 ? "var(--series-1)" : "var(--series-2)",
                    }}
                  />
                </div>
              )}
            </div>
          ))}
          {h.numbersNote && <p className="small muted">{h.numbersNote}</p>}
          <Src k={h.src} />
        </div>
        <dl className="qa role-qa">
          <dt>¿Por qué debería importarte?</dt>
          <dd>{h.why}</dd>
          <dt>¿Qué necesitas hacer?</dt>
          <dd>{h.todo}</dd>
          <dt>¿Cómo sabrás si funcionó?</dt>
          <dd>{h.howKnow}</dd>
          <dt>¿Qué no sabemos todavía?</dt>
          <dd>
            {caseById(h.primary)?.unknowns[0]}{" "}
            <a href={`#/decision/${h.primary}?etapa=demostracion`}>
              Ver la evidencia y su respaldo →
            </a>
          </dd>
        </dl>
      </section>

      <section className="card stack next-action" aria-labelledby="next">
        <h2 id="next">Tu próxima acción recomendada</h2>
        {next ? (
          <>
            <p className="lead-action">{next.title}</p>
            <div className="row">
              <a
                className="btn primary"
                href={`#/decision/${next.caseId}?etapa=intervencion`}
              >
                Abrir la intervención →
              </a>
              <span className="small muted">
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
      </section>

      <section className="case-list" aria-label="Tus decisiones">
        <h2>Tus decisiones</h2>
        {h.focus.map((id) => (
          <DecisionCard key={id} caseId={id} loop={loops[id]} />
        ))}
      </section>
    </>
  );
}
