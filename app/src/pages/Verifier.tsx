import { useEffect, useMemo, useRef, useState } from "react";
import { FileCheck2, Lock, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Callout,
  Disclosure,
  EmptyState,
  OptionSelect,
  PageHead,
  Panel,
  Src,
  Status,
  type Tone,
} from "../components/brecha";
import { ChartFrame, LineChart } from "../components/charts";
import { ComparisonView } from "../components/Comparison";
import { plainWords } from "../lib/plain";
import { fmtRange } from "../lib/range";
import {
  DATA_SOURCE,
  baseline,
  catalogue,
  type KpiDef,
  type KpiId,
  type KpiResult,
  type KpiValues,
} from "../data";
import { fmt0, formatKpi } from "../lib/format";
import { download } from "../lib/store";
import { API_URL } from "../data/source";
import {
  fetchVerify,
  fetchWindows,
  verifyErrorMessage,
  type Meta,
  type VerifyWindow,
} from "../data/remote";
import { runAsync } from "../verify/client";
import { METRICS, type Comparison, type MetricId } from "../verify/compare";

const KPI_IDS = Object.keys(catalogue) as KpiId[];
const WEEKLY_KPIS = KPI_IDS.filter((k) => catalogue[k].requires === "ciclos");

function judge(
  def: KpiDef,
  value: number | null | undefined,
  base?: number | null,
): { tone: Tone; label: string } | null {
  if (value == null) return null;
  const meets =
    def.direction === "max" ? value <= def.target : value >= def.target;
  if (meets) return { tone: "good", label: "Cumple la meta" };
  if (base != null && (def.direction === "max" ? value < base : value > base))
    return { tone: "warning", label: "Mejora, aún fuera de meta" };
  if (base != null && value === base)
    return { tone: "critical", label: "Sin cambio, fuera de meta" };
  return {
    tone: "critical",
    label: base != null ? "Empeora" : "Fuera de meta",
  };
}

/** Relative distance to target; positive = on the wrong side. Used to sort worst first. */
function gap(def: KpiDef, v: number | null | undefined): number {
  if (v == null) return -Infinity;
  return def.direction === "max"
    ? (v - def.target) / Math.abs(def.target || 1)
    : (def.target - v) / Math.abs(def.target || 1);
}

/** Number without its unit (the unit is shown once, next to the indicator name). */
function bare(v: number | null | undefined, unit: string): string {
  const t = formatKpi(v, unit);
  if (v == null || unit === "r") return t;
  return t.replace(
    new RegExp(`\\s*${unit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`),
    "",
  );
}

const BAR: Record<Tone, string> = {
  good: "bg-good",
  warning: "bg-warning",
  serious: "bg-serious",
  critical: "bg-critical",
  neutral: "bg-axis",
};

/** Bullet bar: the value against a target tick. */
function Bullet({
  def,
  value,
  tone,
}: {
  def: KpiDef;
  value: number;
  tone: Tone;
}) {
  const scale = Math.max(Math.abs(value), Math.abs(def.target), 1e-9) * 1.25;
  const w = Math.min(100, (Math.max(value, 0) / scale) * 100);
  const t = (Math.abs(def.target) / scale) * 100;
  return (
    <div
      aria-hidden="true"
      className="relative h-2.5 w-full min-w-24 rounded-full bg-border"
    >
      <div
        className={`h-full rounded-full ${BAR[tone]}`}
        style={{ width: `${w}%` }}
      />
      <div
        className="absolute -top-0.5 h-3.5 w-0.5 rounded bg-foreground"
        style={{ left: `${t}%` }}
      />
    </div>
  );
}

async function runInWorker(text: string, name: string): Promise<KpiResult> {
  const r = await runAsync<Omit<KpiResult, "catalogue">>({
    kind: "kpis",
    text,
    name,
  });
  return { ...r, catalogue };
}

function parseResultJson(text: string): KpiResult {
  const j = JSON.parse(text) as Partial<KpiResult>;
  if (
    j.schema !== "brecha.kpis.v1" ||
    typeof j.overall !== "object" ||
    !Array.isArray(j.weekly)
  )
    throw new Error(
      "El JSON no es una salida de verify.py (schema brecha.kpis.v1).",
    );
  return { ...(j as KpiResult), catalogue };
}

export default function Verifier() {
  const [result, setResult] = useState<KpiResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);
  const [kpi, setKpi] = useState<KpiId>("register_gap_pct");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError("");
    try {
      const text = await f.text();
      const isJson =
        f.name.toLowerCase().endsWith(".json") ||
        text.trimStart().startsWith("{");
      const r = isJson
        ? parseResultJson(text)
        : await runInWorker(text, f.name);
      setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const match = useMemo(() => {
    if (!result) return null;
    const keys = Object.keys(baseline.overall).filter(
      (k) => result.overall[k] != null && baseline.overall[k] != null,
    );
    const same = keys.filter(
      (k) =>
        Math.abs((result.overall[k] ?? 0) - (baseline.overall[k] ?? 0)) < 1e-9,
    );
    return { keys: keys.length, same: same.length };
  }, [result]);

  const rows = useMemo(
    () =>
      [...KPI_IDS].sort(
        (x, y) =>
          gap(catalogue[y], baseline.overall[y]) -
          gap(catalogue[x], baseline.overall[x]),
      ),
    [],
  );
  const def = catalogue[kpi];
  const chart = useMemo(() => buildSeries(kpi, result), [kpi, result]);

  return (
    <>
      <PageHead
        eyebrow="Verificador de impacto"
        title="¿Funcionó lo que hicimos?"
        lede="Compara cada indicador con su meta y con un periodo nuevo. El «después» solo aparece cuando cargas ciclos nuevos."
      />

      <Panel variant="plain" aria-labelledby="v-load">
        <h2 id="v-load">Carga el periodo nuevo</h2>
        <div
          className={`no-print flex flex-col gap-3 rounded-xl border-[1.5px] border-dashed p-4 sm:flex-row sm:items-center ${over ? "border-primary bg-accent" : "border-input"}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void load(e.dataTransfer.files[0]);
          }}
        >
          <Upload aria-hidden="true" className="size-6 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              Arrastra aquí tu CSV de ciclos o elige el archivo
            </p>
            <p className="small muted">
              .csv o .json (el que genera verify.py)
            </p>
          </div>
          <Button
            type="button"
            variant={result ? "outline" : "default"}
            className="min-h-11 w-full sm:w-auto"
            onClick={() => fileRef.current?.click()}
          >
            Cargar ciclos
          </Button>
          <input
            ref={fileRef}
            type="file"
            aria-label="Archivo del periodo nuevo (.csv o .json)"
            accept=".csv,text/csv,.json,application/json"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              void load(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        <p className="small flex items-start gap-2 text-muted-foreground">
          <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            Tu archivo no sale de este navegador: se calcula aquí mismo y no se
            envía a ningún servidor.
          </span>
        </p>
        {busy && (
          <p role="status" className="small">
            Calculando indicadores…
          </p>
        )}
        {error && (
          <Callout tone="warn">
            <span role="alert" className="font-medium text-destructive">
              {error}
            </span>
          </Callout>
        )}
        {result && (
          <div className="grid gap-3 rounded-lg bg-muted p-4">
            <p
              role="status"
              className="flex items-center gap-2 text-sm font-semibold"
            >
              <FileCheck2 aria-hidden="true" className="size-4 text-primary" />
              Periodo cargado
            </p>
            <dl className="tnum m-0 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="small muted">Periodo</dt>
                <dd className="m-0">
                  {fmtRange(result.period.from, result.period.to)}
                </dd>
              </div>
              <div>
                <dt className="small muted">Ciclos</dt>
                <dd className="m-0">{fmt0(result.overall.n_cycles)}</dd>
              </div>
              <div>
                <dt className="small muted">Origen</dt>
                <dd className="m-0">
                  {result.label || "sin etiqueta"} ·{" "}
                  {result.source === "browser" ? "este navegador" : "verify.py"}
                </dd>
              </div>
              {match && match.same === match.keys && (
                <div>
                  <dt className="small muted">Control</dt>
                  <dd className="m-0">
                    Reproduce la línea base ({match.keys} de {match.keys})
                  </dd>
                </div>
              )}
            </dl>
            <div className="row">
              <Button
                variant="outline"
                type="button"
                className="min-h-11"
                onClick={() =>
                  download(
                    "brecha-kpis.json",
                    JSON.stringify(
                      { ...result, catalogue: undefined },
                      null,
                      2,
                    ),
                  )
                }
              >
                Descargar resultado
              </Button>
              <Button
                variant="ghost"
                type="button"
                className="min-h-11"
                onClick={() => setResult(null)}
              >
                Quitar periodo
              </Button>
            </div>
          </div>
        )}
        <Disclosure title="Cómo obtener el archivo">
          <ul className="plain small">
            <li>
              CSV: exporta la tabla de ciclos del periodo nuevo con las mismas
              columnas (<code>toneladas</code>, <code>toneladas_reales</code>,{" "}
              <code>descarga</code>, <code>frente</code>,{" "}
              <code>llega_carguio</code>, <code>sale_vacio</code>,{" "}
              <code>fin</code>).
            </li>
            <li>
              JSON con telemetría:{" "}
              <code>
                python analysis/verify.py --db --from AAAA-MM-DD --to AAAA-MM-DD
                --out kpis.json
              </code>{" "}
              (conexión de solo lectura configurada localmente).
            </li>
            <li>
              Desde un CSV:{" "}
              <code>
                python analysis/verify.py --csv ciclos.csv --out kpis.json
              </code>
              . Navegador y script usan las mismas definiciones.
            </li>
          </ul>
        </Disclosure>
      </Panel>

      {DATA_SOURCE.mode !== "bundled" && <ServerVerify />}

      <Panel variant="plain" aria-labelledby="v-table">
        <h2 id="v-table">Indicadores contra su meta</h2>
        <p className="sub">
          {baseline.label.replace(
            /(\d{4}-\d{2}-\d{2})\s*[–-]\s*(\d{4}-\d{2}-\d{2})/,
            (_m, a: string, b: string) => fmtRange(a, b),
          )}
          . Del más lejano de su meta al más cercano; la marca vertical es la
          meta. Para saber si un cambio concreto funcionó, usa la fase «Medir»
          de cada decisión.
        </p>
        <Src k={["baseline", "catalogue"]} />
        {!result && (
          <EmptyState title="Aún no hay periodo nuevo: carga ciclos arriba para ver el «después»." />
        )}
        <div className="table-wrap">
          <Table>
            <TableCaption className="sr-only">
              Indicadores con su meta, valor de la línea base
              {result ? ", valor del periodo nuevo" : ""} y estado frente a la
              meta. Elige un indicador semanal para verlo en el gráfico.
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Indicador</TableHead>
                <TableHead scope="col" className="n">
                  Meta
                </TableHead>
                <TableHead scope="col" className="n">
                  Línea base
                </TableHead>
                {result && (
                  <TableHead scope="col" className="n">
                    Periodo nuevo
                  </TableHead>
                )}
                <TableHead scope="col" className="hidden sm:table-cell">
                  {result
                    ? "Estado del periodo nuevo"
                    : "Estado de la línea base"}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((k) => {
                const d = catalogue[k];
                const b = baseline.overall[k];
                const n = result?.overall[k];
                const shown = result && n != null ? n : b;
                const j = result && n != null ? judge(d, n, b) : judge(d, b);
                const selectable = d.requires === "ciclos";
                const selected = selectable && k === kpi;
                return (
                  <TableRow
                    key={k}
                    data-state={selected ? "selected" : undefined}
                    className={selected ? "bg-accent" : undefined}
                  >
                    <TableCell className="min-w-40 whitespace-normal">
                      <Button
                        variant="link"
                        type="button"
                        disabled={!selectable}
                        aria-pressed={selectable ? selected : undefined}
                        className="h-auto min-h-11 justify-start px-0 text-left whitespace-normal disabled:opacity-100 disabled:text-foreground"
                        onClick={() => setKpi(k)}
                      >
                        {plainWords(d.label)}
                        {d.unit !== "r" && (
                          <span className="font-normal text-muted-foreground">
                            ({d.unit})
                          </span>
                        )}
                      </Button>
                      {!selectable && (
                        <span className="small muted block">
                          Requiere telemetría: verify.py --db
                        </span>
                      )}
                      <div className="mt-1 sm:hidden">
                        {j && shown != null ? (
                          <div className="grid gap-1">
                            <Bullet def={d} value={shown} tone={j.tone} />
                            {j.tone === "critical" || j.tone === "good" ? (
                              j.tone === "good" ? (
                                <Status tone="good">{j.label}</Status>
                              ) : (
                                <span className="small muted">{j.label}</span>
                              )
                            ) : (
                              <Status tone={j.tone}>{j.label}</Status>
                            )}
                          </div>
                        ) : (
                          <span className="muted small">—</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="n">
                      {d.direction === "max" ? "≤ " : "≥ "}
                      {bare(d.target, d.unit)}
                    </TableCell>
                    <TableCell className="n">{bare(b, d.unit)}</TableCell>
                    {result && (
                      <TableCell className="n">
                        {n != null ? bare(n, d.unit) : "—"}
                      </TableCell>
                    )}
                    <TableCell className="hidden min-w-44 sm:table-cell">
                      {j && shown != null ? (
                        <div className="grid gap-1">
                          <Bullet def={d} value={shown} tone={j.tone} />
                          {j.tone === "critical" || j.tone === "good" ? (
                            j.tone === "good" ? (
                              <Status tone="good">{j.label}</Status>
                            ) : (
                              <span className="small muted">{j.label}</span>
                            )
                          ) : (
                            <Status tone={j.tone}>{j.label}</Status>
                          )}
                        </div>
                      ) : (
                        <span className="muted small">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Panel>

      <ChartFrame
        src={["baseline"]}
        as="h2"
        title={`Serie semanal · ${plainWords(def.label)}`}
        sub="Puntos huecos: semanas parciales (pocos ciclos); léelas con cuidado."
        actions={
          <OptionSelect
            size="sm"
            ariaLabel="Indicador"
            className="no-print w-full sm:w-[320px]"
            value={kpi}
            onChange={(v) => setKpi(v as KpiId)}
            options={WEEKLY_KPIS.map((k) => ({
              value: k,
              label: plainWords(catalogue[k].label),
            }))}
          />
        }
        legend={[
          { label: "Línea base", color: "var(--series-1)", kind: "line" },
          ...(result
            ? [
                {
                  label: "Periodo nuevo",
                  color: "var(--series-2)",
                  kind: "line" as const,
                },
              ]
            : []),
          { label: "Meta", kind: "ref" },
        ]}
        table={{
          columns: [
            { label: "Semana" },
            { label: "Línea base", numeric: true },
            { label: "Ciclos base", numeric: true },
            { label: "Periodo nuevo", numeric: true },
            { label: "Ciclos nuevo", numeric: true },
          ],
          rows: chart.categories.map((c, i) => [
            `${c}${chart.hollow[i] ? " (parcial)" : ""}`,
            formatKpi(chart.base[i], def.unit),
            fmt0(chart.baseN[i]),
            formatKpi(chart.next[i], def.unit),
            fmt0(chart.nextN[i]),
          ]),
        }}
      >
        <LineChart
          categories={chart.categories}
          series={[
            {
              name: "Línea base",
              color: "var(--series-1)",
              values: chart.base,
            },
            ...(result
              ? [
                  {
                    name: "Periodo nuevo",
                    color: "var(--series-2)",
                    values: chart.next,
                    dashed: true,
                  },
                ]
              : []),
          ]}
          target={{
            value: def.target,
            label: `meta ${formatKpi(def.target, def.unit)}`,
          }}
          hollow={chart.hollow}
          yMin={def.unit === "r" ? undefined : 0}
          format={(v) => formatKpi(v, def.unit)}
          ariaLabel={`Serie semanal de ${plainWords(def.label)} con su meta`}
        />
      </ChartFrame>
    </>
  );
}

function buildSeries(kpi: KpiId, result: KpiResult | null) {
  const b = new Map(baseline.weekly.map((w) => [w.week, w]));
  const r = new Map((result?.weekly ?? []).map((w) => [w.week, w]));
  const weeks = [...new Set([...b.keys(), ...r.keys()])].sort();
  const val = (
    m: Map<string, KpiValues & { week: string }>,
    w: string,
    k: string,
  ) => m.get(w)?.[k] ?? null;
  const maxN = Math.max(
    1,
    ...weeks.map((w) =>
      Math.max(val(b, w, "n_cycles") ?? 0, val(r, w, "n_cycles") ?? 0),
    ),
  );
  return {
    categories: weeks.map((w) => w.replace(/^\d{4}-/, "")),
    base: weeks.map((w) => val(b, w, kpi)),
    next: weeks.map((w) => val(r, w, kpi)),
    baseN: weeks.map((w) => val(b, w, "n_cycles")),
    nextN: weeks.map((w) => val(r, w, "n_cycles")),
    hollow: weeks.map(
      (w) =>
        Math.max(val(b, w, "n_cycles") ?? 0, val(r, w, "n_cycles") ?? 0) <
        maxN * 0.6,
    ),
  };
}

/* ---------- live verification against the read-only API ---------- */
const SERVER_METRICS = Object.keys(METRICS) as MetricId[];
const MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "set",
  "oct",
  "nov",
  "dic",
];
const day = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1] ?? ""}`;
};
const range = (a: string, b: string) => `${day(a)} – ${day(b)}`;

const DEFAULT_RANGES = {
  base_start: "2026-08-15",
  base_end: "2026-08-30",
  new_start: "2026-08-31",
  new_end: "2026-09-14",
};
type Ranges = typeof DEFAULT_RANGES;

function ServerVerify() {
  const snapshot = DATA_SOURCE.mode === "snapshot";
  const [windows, setWindows] = useState<VerifyWindow[] | null>(
    snapshot ? null : [],
  );
  const [metric, setMetric] = useState<MetricId>("relevo_return_min");
  const [winIdx, setWinIdx] = useState(0);
  const [ranges, setRanges] = useState<Ranges>(DEFAULT_RANGES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [out, setOut] = useState<{ c: Comparison; meta: Meta | null } | null>(
    null,
  );

  useEffect(() => {
    if (!snapshot) return;
    let live = true;
    fetchWindows(API_URL)
      .then((w) => live && setWindows(w))
      .catch((e: unknown) => {
        if (!live) return;
        setWindows([]);
        setError(verifyErrorMessage(e));
      });
    return () => {
      live = false;
    };
  }, [snapshot]);

  const metricOptions = useMemo(
    () =>
      SERVER_METRICS.filter(
        (m) => !snapshot || windows?.some((w) => w.kpi === m),
      ).map((m) => ({ value: m, label: plainWords(METRICS[m].label) })),
    [snapshot, windows],
  );
  const metricValue = metricOptions.some((o) => o.value === metric)
    ? metric
    : (metricOptions[0]?.value ?? metric);
  const kpiWindows = useMemo(
    () => (windows ?? []).filter((w) => w.kpi === metricValue),
    [windows, metricValue],
  );
  const chosen = snapshot ? kpiWindows[winIdx] : undefined;
  const q = snapshot
    ? chosen && { ...chosen, kpi: metricValue }
    : { ...ranges, kpi: metricValue };
  const valid =
    !!q &&
    q.base_start <= q.base_end &&
    q.new_start <= q.new_end &&
    [q.base_start, q.base_end, q.new_start, q.new_end].every(Boolean);

  const run = async () => {
    if (!q) return;
    setBusy(true);
    setError("");
    try {
      const { comparison, meta } = await fetchVerify(API_URL, {
        kpi: metricValue,
        base_start: q.base_start,
        base_end: q.base_end,
        new_start: q.new_start,
        new_end: q.new_end,
      });
      const c = comparison as Comparison;
      if (c?.schema !== "brecha.compare.v1") throw new Error("schema");
      setOut({ c, meta });
    } catch (e) {
      setOut(null);
      setError(verifyErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const date = (k: keyof Ranges, label: string) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`sv-${k}`}>{label}</Label>
      <Input
        id={`sv-${k}`}
        type="date"
        value={ranges[k]}
        onChange={(e) => setRanges({ ...ranges, [k]: e.target.value })}
      />
    </div>
  );

  return (
    <Panel variant="plain" aria-labelledby="v-server">
      <h2 id="v-server">Verificar contra la base</h2>
      <p className="sub">
        {snapshot
          ? "El servidor solo puede calcular los periodos guardados en su foto fija. Elige el indicador y uno de ellos."
          : "Elige el indicador y dos periodos: el servidor los calcula con la misma metodología del verificador."}{" "}
        Solo se envían el indicador y las fechas; el servidor no guarda nada.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5 sm:col-span-2">
          <Label>Indicador</Label>
          <OptionSelect
            ariaLabel="Indicador a verificar"
            value={metricValue}
            onChange={(v) => {
              setMetric(v as MetricId);
              setWinIdx(0);
            }}
            options={metricOptions}
          />
        </div>
        {snapshot ? (
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Periodos guardados</Label>
            <OptionSelect
              ariaLabel="Periodos guardados en el servidor"
              value={String(winIdx)}
              onChange={(v) => setWinIdx(Number(v))}
              options={
                kpiWindows.length
                  ? kpiWindows.map((w, i) => ({
                      value: String(i),
                      label: `Base ${range(w.base_start, w.base_end)} · nuevo ${range(w.new_start, w.new_end)}`,
                    }))
                  : [
                      {
                        value: "0",
                        label: windows ? "Sin periodos guardados" : "Cargando…",
                      },
                    ]
              }
            />
          </div>
        ) : (
          <>
            {date("base_start", "Base: desde")}
            {date("base_end", "Base: hasta")}
            {date("new_start", "Nuevo: desde")}
            {date("new_end", "Nuevo: hasta")}
          </>
        )}
      </div>
      <div className="row">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy || !valid}
          onClick={() => void run()}
        >
          {busy ? "Calculando…" : "Verificar"}
        </Button>
        {!snapshot && !valid && (
          <span className="small muted">
            Revisa que cada periodo tenga fechas y que «desde» no sea posterior
            a «hasta».
          </span>
        )}
      </div>
      {error && (
        <Callout tone="warn">
          <span role="alert" className="font-medium text-destructive">
            {error}
          </span>
        </Callout>
      )}
      {out && (
        <div className="grid gap-3" aria-live="polite">
          <p className="small flex items-center gap-2 text-muted-foreground">
            <Lock aria-hidden="true" className="size-4 shrink-0" />
            <span>
              <strong className="text-foreground">
                Calculado en el servidor (solo lectura)
              </strong>
              {out.meta
                ? ` · ${out.meta.source === "live" ? "base en vivo" : "foto fija"}`
                : ""}
            </span>
          </p>
          <ComparisonView c={out.c} />
        </div>
      )}
    </Panel>
  );
}
