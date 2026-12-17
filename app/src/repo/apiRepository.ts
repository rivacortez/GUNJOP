/* Repository over the Brecha API (FastAPI, contract in api/openapi.json, routes
   under /api/v1). The domain stores still load and save whole collections; this
   class translates a collection snapshot into the resource calls the API expects,
   by diffing it against the last state read from the server.

   Raw CSV rows never pass through here: a measurement is sent as a verification
   SUMMARY (POST /verifications: periods, n, clusters, effect, CI, checks, verdict). */
import type { Action } from "../domain/actions";
import { CASES, type CaseId } from "../domain/cases";
import type { LogEntry, LoopState, LoopStore, StageId } from "../domain/loop";
import { roleById, type RoleId } from "../domain/roles";
import {
  B,
  METRICS,
  MIN_DAYS,
  SEED,
  TOL,
  VERDICT_TEXT,
  type Check,
  type Comparison,
} from "../verify/compare";
import {
  actionStateFromApi,
  actionStateToApi,
  decisionFromApi,
  decisionToApi,
  metricFromKpi,
  metricToKpi,
  verdictFromApi,
  verdictToApi,
  type ApiActionState,
  type ApiDecisionStatus,
  type ApiKpiId,
  type ApiVerdict,
} from "./mapping";
import type { Collection, Collections, Repository } from "./repository";

/* ---------- wire types (subset of openapi.json) ---------- */
interface ActionOut {
  id: string;
  case_id: CaseId;
  title: string;
  owner_role: RoleId;
  state: ApiActionState;
  due_date: string | null;
  notes: string;
  kpi_id: ApiKpiId | null;
  origin: "sugerida" | "manual";
}
interface DecisionOut {
  case_id: CaseId;
  status: ApiDecisionStatus;
  justification: string;
  author_role: RoleId | null;
  updated_at: string;
}
interface InterventionOut {
  id: string;
  case_id: CaseId;
  owner_role: RoleId;
  free_text: string;
  window_start: string | null;
  window_end: string | null;
  updated_at: string;
}
interface PeriodStats {
  period: { start: string; end: string };
  n: number;
  clusters: number;
}
interface VerificationIn {
  case_id: CaseId;
  kpi_id: ApiKpiId;
  author_role: RoleId;
  baseline: PeriodStats;
  new: PeriodStats;
  effect: number | null;
  ci_low: number | null;
  ci_high: number | null;
  unit: string;
  verdict: ApiVerdict;
  checks: { id: string; label: string; passed: boolean; detail: string }[];
  notes: string;
}
type VerificationOut = VerificationIn & { id: string; created_at: string };
interface LearningOut {
  case_id: CaseId;
  outcome: "mantener" | "modificar" | "descartar";
  rationale: string;
  author_role: RoleId;
  updated_at: string;
}
interface LogEntryOut {
  id: number;
  case_id: CaseId;
  stage: StageId;
  actor_role: RoleId | null;
  what: string;
  why: string;
  created_at: string;
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const PLAN = CASES.flatMap((c) => c.plan.map((p) => ({ ...p, caseId: c.id })));
const day = (iso: string) => iso.slice(0, 10);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const json = (v: unknown) => JSON.stringify(v);

/** Ids that must survive a reload: domain id -> server id (actions) and local
    log ids already appended to the server. */
interface IdMaps {
  actions: Record<string, string>;
  log: Record<string, number>;
  /** Server records this client has seen ("decision:relevo", ...). Only these may be
      reset or deleted because they are missing from a snapshot: a snapshot built
      offline before the first load must never wipe what it never saw. */
  known: Record<string, true>;
}
const IDS_KEY = "brecha.api.ids.v1";

interface LoopCache {
  decisions: Partial<Record<CaseId, LoopState["decision"]>>;
  interventions: Partial<
    Record<CaseId, { id: string; value: LoopState["intervention"] }>
  >;
  verifications: Partial<
    Record<CaseId, { id: string; value: LoopState["measurement"] }>
  >;
  learning: Partial<Record<CaseId, LoopState["learning"]>>;
}

export class ApiRepository implements Repository {
  readonly kind = "api" as const;
  private readonly base: string;
  private readonly timeoutMs: number;
  private readonly storage: Pick<Storage, "getItem" | "setItem"> | null;
  private actionsCache: Map<string, Action> | null = null; // server id -> domain view
  private loopCache: LoopCache | null = null;

  constructor(
    baseUrl: string,
    opts: {
      timeoutMs?: number;
      storage?: Pick<Storage, "getItem" | "setItem"> | null;
    } = {},
  ) {
    // Accept the bare host or a URL that already ends in /api/v1.
    this.base = `${baseUrl.replace(/\/+$/, "").replace(/\/api\/v1$/, "")}/api/v1`;
    this.timeoutMs = opts.timeoutMs ?? 20_000;
    this.storage =
      opts.storage !== undefined
        ? opts.storage
        : typeof localStorage === "undefined"
          ? null
          : localStorage;
  }

  /* ---------- transport ---------- */
  private async req<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.base}${path}`, {
        method,
        signal: ctl.signal,
        headers:
          body === undefined
            ? { Accept: "application/json" }
            : {
                Accept: "application/json",
                "Content-Type": "application/json",
              },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!res.ok)
        throw new ApiError(res.status, `API ${method} ${path}: ${res.status}`);
      return (res.status === 204 ? undefined : await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Health check; used to wake the free-tier server. */
  async ping(): Promise<void> {
    await this.req("GET", "/health");
  }

  private ids(): IdMaps {
    try {
      const raw = this.storage?.getItem(IDS_KEY);
      const p = raw ? (JSON.parse(raw) as Partial<IdMaps>) : {};
      return { actions: p.actions ?? {}, log: p.log ?? {}, known: p.known ?? {} };
    } catch {
      return { actions: {}, log: {}, known: {} };
    }
  }
  private saveIds(m: IdMaps) {
    try {
      this.storage?.setItem(IDS_KEY, JSON.stringify(m));
    } catch {
      /* storage disabled: ids live for this session only */
    }
  }

  /* ---------- Repository ---------- */
  async load<C extends Collection>(c: C): Promise<Collections[C] | null> {
    // Reading for the domain marks every record as seen (see IdMaps.known).
    return (c === "actions" ? this.loadActions(true) : this.loadLoop(true)) as Promise<
      Collections[C] | null
    >;
  }

  async save<C extends Collection>(c: C, value: Collections[C]): Promise<void> {
    if (c === "actions") await this.saveActions(value as Action[]);
    else await this.saveLoop(value as LoopStore);
  }

  watch(): () => void {
    return () => {}; // no push channel; ResilientRepository re-reads after reconnecting
  }

  /* ---------- actions ---------- */
  private toDomain(a: ActionOut, taken: Set<string>): Action {
    const plan = PLAN.find(
      (p) => p.caseId === a.case_id && p.title === a.title,
    );
    const id = plan && !taken.has(plan.id) ? plan.id : a.id;
    taken.add(id);
    return {
      id,
      caseId: a.case_id,
      title: a.title,
      owner: a.owner_role,
      ownerLabel: roleById(a.owner_role)?.name ?? a.owner_role,
      state: actionStateFromApi(a.state),
      due: a.due_date ?? "",
      notes: a.notes,
      kpi: a.kpi_id ?? undefined,
      check: plan?.check,
      origin: a.origin,
    };
  }

  private async loadActions(markKnown: boolean): Promise<Action[]> {
    const rows = await this.req<ActionOut[]>("GET", "/actions?limit=500");
    const taken = new Set<string>();
    const ids = this.ids();
    this.actionsCache = new Map();
    const out = rows.map((r) => {
      const a = this.toDomain(r, taken);
      this.actionsCache!.set(r.id, a);
      // Only a read for the domain makes the record "known"; a read done just to
      // diff a queued offline snapshot must not (it would let us delete it).
      if (markKnown || ids.actions[a.id] === r.id) ids.actions[a.id] = r.id;
      return a;
    });
    this.saveIds(ids);
    return out;
  }

  private async saveActions(next: Action[]): Promise<void> {
    if (!this.actionsCache) await this.loadActions(false);
    const cache = this.actionsCache!;
    const ids = this.ids();
    const seen = new Set<string>();
    for (const a of next) {
      // Same record on the server: by stored id, else by plan id (same case + title).
      const serverId =
        ids.actions[a.id] ?? [...cache].find(([, v]) => v.id === a.id)?.[0];
      const before = serverId ? cache.get(serverId) : undefined;
      if (!serverId || !before) {
        // The server owns the suggested-action catalogue: an untouched local seed
        // (e.g. created while offline on first run) is not a user write, so it is
        // not posted. Any edit makes it one, and then it is posted.
        if (isPristineSeed(a)) continue;
        const created = await this.req<ActionOut>("POST", "/actions", {
          case_id: a.caseId,
          title: clip(a.title, 300),
          owner_role: a.owner,
          state: actionStateToApi(a.state),
          due_date: a.due || null,
          notes: clip(a.notes, 2000),
          kpi_id: a.kpi ?? null,
          origin: a.origin,
        });
        ids.actions[a.id] = created.id;
        cache.set(created.id, a);
        seen.add(created.id);
        continue;
      }
      seen.add(serverId);
      // Unknown to this client and untouched: it never saw the server's version,
      // so its default values must not overwrite it.
      if (ids.actions[a.id] === undefined && isPristineSeed(a)) continue;
      ids.actions[a.id] = serverId;
      const patch: Record<string, unknown> = {};
      if (before.title !== a.title) patch.title = clip(a.title, 300);
      if (before.owner !== a.owner) patch.owner_role = a.owner;
      if (before.state !== a.state) patch.state = actionStateToApi(a.state);
      if (before.due !== a.due) patch.due_date = a.due || null;
      if (before.notes !== a.notes) patch.notes = clip(a.notes, 2000);
      if ((before.kpi ?? null) !== (a.kpi ?? null))
        patch.kpi_id = a.kpi ?? null;
      if (Object.keys(patch).length) {
        await this.req("PATCH", `/actions/${serverId}`, patch);
        cache.set(serverId, a);
      }
    }
    // Delete only actions this client had loaded (known ids) and then dropped.
    const known = new Set(Object.values(ids.actions));
    for (const serverId of [...cache.keys()]) {
      if (seen.has(serverId) || !known.has(serverId)) continue;
      await this.req("DELETE", `/actions/${serverId}`);
      cache.delete(serverId);
      for (const [k, v] of Object.entries(ids.actions))
        if (v === serverId) delete ids.actions[k];
    }
    this.saveIds(ids);
  }

  /* ---------- decisions, log, interventions, verifications, learning ---------- */
  private async loadLoop(markKnown: boolean): Promise<LoopStore> {
    const [decisions, interventions, verifications, learning, log] =
      await Promise.all([
        this.req<DecisionOut[]>("GET", "/decisions"),
        this.req<InterventionOut[]>("GET", "/interventions?limit=500"),
        this.req<VerificationOut[]>("GET", "/verifications?limit=500"),
        this.req<LearningOut[]>("GET", "/learning"),
        this.req<LogEntryOut[]>("GET", "/decision-log?limit=500"),
      ]);
    const cache: LoopCache = {
      decisions: {},
      interventions: {},
      verifications: {},
      learning: {},
    };
    const loops: LoopStore["loops"] = {};
    const ids = this.ids();
    const at = (id: CaseId, kind: string) => {
      if (markKnown) ids.known[`${kind}:${id}`] = true;
      return (loops[id] ??= {});
    };

    for (const d of decisions) {
      const verdict = decisionFromApi(d.status);
      if (!verdict) continue;
      const v = {
        verdict,
        justification: d.justification,
        role: d.author_role ?? "gerente",
        date: day(d.updated_at),
      };
      at(d.case_id, "decision").decision = v;
      cache.decisions[d.case_id] = v;
    }
    // Latest intervention / verification per case wins.
    for (const i of [...interventions].sort((a, b) =>
      a.updated_at.localeCompare(b.updated_at),
    )) {
      const v = {
        procedure: i.free_text,
        owner: i.owner_role,
        from: i.window_start ?? "",
        to: i.window_end ?? "",
      };
      at(i.case_id, "intervention").intervention = v;
      cache.interventions[i.case_id] = { id: i.id, value: v };
    }
    for (const r of [...verifications].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    )) {
      const v = fromVerification(r);
      at(r.case_id, "verification").measurement = v;
      cache.verifications[r.case_id] = { id: r.id, value: v };
    }
    for (const l of learning) {
      const v = {
        verdict: l.outcome,
        rationale: l.rationale,
        role: l.author_role,
        date: day(l.updated_at),
      };
      at(l.case_id, "learning").learning = v;
      cache.learning[l.case_id] = v;
    }
    const entries: LogEntry[] = [...log]
      .sort((a, b) => a.id - b.id)
      .map((e) => ({
        id: `srv-${e.id}`,
        caseId: e.case_id,
        stage: e.stage,
        role: e.actor_role ?? "gerente",
        what: e.what,
        why: e.why,
        when: e.created_at,
      }));
    this.loopCache = cache;
    this.saveIds(ids);
    return { loops, log: entries };
  }

  private async saveLoop(next: LoopStore): Promise<void> {
    if (!this.loopCache) await this.loadLoop(false);
    const cache = this.loopCache!;
    const ids = this.ids();

    // Append-only log first, so a decision never lands without its "why".
    for (const e of next.log) {
      if (e.id.startsWith("srv-") || ids.log[e.id] !== undefined) continue;
      const created = await this.req<LogEntryOut>("POST", "/decision-log", {
        case_id: e.caseId,
        stage: e.stage,
        actor_role: e.role,
        what: clip(e.what || "—", 300),
        why: clip(e.why, 2000),
      });
      ids.log[e.id] = created.id;
      this.saveIds(ids);
    }

    const cases = new Set<CaseId>([
      ...(Object.keys(next.loops) as CaseId[]),
      ...(Object.keys(cache.decisions) as CaseId[]),
      ...(Object.keys(cache.interventions) as CaseId[]),
      ...(Object.keys(cache.verifications) as CaseId[]),
      ...(Object.keys(cache.learning) as CaseId[]),
    ]);
    for (const id of cases) {
      const s = next.loops[id] ?? {};

      const d = s.decision;
      const dPrev = cache.decisions[id];
      const known = (k: string) => ids.known[`${k}:${id}`] === true;
      const remember = (k: string, on: boolean) => {
        if (on) ids.known[`${k}:${id}`] = true;
        else delete ids.known[`${k}:${id}`];
      };
      if (json(d) !== json(dPrev) && (d || known("decision"))) {
        await this.req("PUT", `/decisions/${id}`, {
          status: d ? decisionToApi(d.verdict) : "pendiente",
          justification: d ? clip(d.justification, 2000) : "",
          author_role: d?.role ?? dPrev?.role ?? "gerente",
        });
        cache.decisions[id] = d;
        remember("decision", !!d);
      }

      const i = s.intervention;
      const iPrev = cache.interventions[id];
      if (json(i) !== json(iPrev?.value)) {
        if (!i && iPrev) {
          if (known("intervention")) {
            await this.req("DELETE", `/interventions/${iPrev.id}`);
            delete cache.interventions[id];
            remember("intervention", false);
          }
        } else if (i) {
          const body = {
            case_id: id,
            owner_role: i.owner,
            free_text: clip(i.procedure, 2000),
            window_start: i.from || null,
            window_end: i.to || null,
          };
          const out = iPrev
            ? await this.req<InterventionOut>(
                "PUT",
                `/interventions/${iPrev.id}`,
                body,
              )
            : await this.req<InterventionOut>("POST", "/interventions", body);
          cache.interventions[id] = { id: out.id, value: i };
          remember("intervention", true);
        }
      }

      const m = s.measurement;
      const mPrev = cache.verifications[id];
      if (json(m) !== json(mPrev?.value)) {
        if (!m && mPrev) {
          if (known("verification")) {
            await this.req("DELETE", `/verifications/${mPrev.id}`);
            delete cache.verifications[id];
            remember("verification", false);
          }
        } else if (m) {
          const role =
            [...next.log]
              .reverse()
              .find((e) => e.caseId === id && e.stage === "medicion")?.role ??
            "gerente";
          const out = await this.req<VerificationOut>(
            "POST",
            "/verifications",
            toVerification(id, role, m),
          );
          cache.verifications[id] = { id: out.id, value: m };
          remember("verification", true);
        }
      }

      const l = s.learning;
      const lPrev = cache.learning[id];
      if (json(l) !== json(lPrev) && (l || known("learning"))) {
        if (!l && lPrev) await this.req("DELETE", `/learning/${id}`);
        else if (l)
          await this.req("PUT", `/learning/${id}`, {
            outcome: l.verdict,
            rationale: clip(l.rationale || "—", 2000),
            author_role: l.role,
          });
        cache.learning[id] = l;
        remember("learning", !!l);
      }
    }
    this.saveIds(ids);
  }
}

function isPristineSeed(a: Action): boolean {
  const plan = PLAN.find((p) => p.id === a.id);
  return (
    a.origin === "sugerida" &&
    !!plan &&
    a.title === plan.title &&
    a.owner === plan.owner &&
    a.state === "pendiente" &&
    !a.due &&
    !a.notes
  );
}

/* ---------- verification summary <-> Comparison ---------- */
type Measurement = NonNullable<LoopState["measurement"]>;

export function toVerification(
  caseId: CaseId,
  role: RoleId,
  m: Measurement,
): VerificationIn {
  const c = m.comparison;
  const period = (p: Comparison["base"]): PeriodStats => ({
    period: {
      start: /^\d{4}-\d{2}-\d{2}$/.test(p.from) ? p.from : m.date,
      end: /^\d{4}-\d{2}-\d{2}$/.test(p.to) ? p.to : m.date,
    },
    n: p.n,
    clusters: p.clusters,
  });
  return {
    case_id: caseId,
    kpi_id: metricToKpi(c.metric),
    author_role: role,
    baseline: period(c.base),
    new: period(c.next),
    effect: c.diff,
    ci_low: c.ci95?.[0] ?? null,
    ci_high: c.ci95?.[1] ?? null,
    unit: c.unit,
    verdict: verdictToApi(c.verdict),
    checks: c.checks.slice(0, 20).map((k) => ({
      id: k.id,
      label: clip(k.label, 200),
      passed: k.ok,
      detail: `base=${k.base};next=${k.next};distance=${k.distance};tolerance=${k.tolerance}`,
    })),
    // Fields the API schema has no slot for; summary values only, never rows.
    notes: clip(
      JSON.stringify({
        m: c.metric,
        bv: c.base.value,
        nv: c.next.value,
        bd: c.base.days,
        nd: c.next.days,
        bf: c.base.from,
        bt: c.base.to,
        nf: c.next.from,
        nt: c.next.to,
        dp: c.diffPct,
        src: clip(m.source, 120),
        date: m.date,
      }),
      1000,
    ),
  };
}

export function fromVerification(
  r: VerificationIn & { created_at: string },
): Measurement {
  let n: Record<string, unknown> = {};
  try {
    n = JSON.parse(r.notes) as Record<string, unknown>;
  } catch {
    /* notes written by another client: rebuild from the structured fields */
  }
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
  const metric = metricFromKpi(r.kpi_id, str(n.m, ""));
  const spec = METRICS[metric];
  const verdict = verdictFromApi(r.verdict);
  const checks: Check[] = r.checks.map((k) => {
    const kv = Object.fromEntries(
      k.detail.split(";").map((p) => p.split("=") as [string, string]),
    );
    return {
      id: k.id as Check["id"],
      label: k.label,
      base: Number(kv.base ?? NaN),
      next: Number(kv.next ?? NaN),
      distance: Number(kv.distance ?? NaN),
      tolerance: Number(kv.tolerance ?? NaN),
      ok: k.passed,
    };
  });
  const comparison: Comparison = {
    schema: "brecha.compare.v1",
    metric,
    label: spec.label,
    unit: spec.unit,
    scope: spec.scope,
    minN: spec.minN,
    minClusters: spec.minClusters,
    minDays: MIN_DAYS,
    base: {
      from: str(n.bf, r.baseline.period.start),
      to: str(n.bt, r.baseline.period.end),
      n: r.baseline.n,
      clusters: r.baseline.clusters,
      days: num(n.bd) ?? 0,
      value: num(n.bv),
    },
    next: {
      from: str(n.nf, r.new.period.start),
      to: str(n.nt, r.new.period.end),
      n: r.new.n,
      clusters: r.new.clusters,
      days: num(n.nd) ?? 0,
      value: num(n.nv),
    },
    diff: r.effect,
    diffPct: num(n.dp),
    ci95: r.ci_low != null && r.ci_high != null ? [r.ci_low, r.ci_high] : null,
    bootstrap: { B, seed: SEED, unit: "volquete × guardia × fecha de guardia" },
    tolerances: TOL[metric],
    checks,
    verdict,
    verdictLabel: VERDICT_TEXT[verdict].label,
    meaning: VERDICT_TEXT[verdict].meaning,
  };
  return {
    comparison,
    source: str(n.src, "servidor"),
    date: str(n.date, day(r.created_at)),
  };
}
