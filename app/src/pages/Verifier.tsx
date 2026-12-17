import { useMemo, useRef, useState } from "react";
import { FileCheck2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { LiveVerify } from "../components/LiveVerify";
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
import { runAsync } from "../verify/client";
import { METRICS, type MetricId } from "../verify/compare";
import { splitHalves } from "../verify/periods";

/** Indicators the base can verify (the four with a before/after method). */
const SERVER_METRICS = Object.keys(METRICS) as MetricId[];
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
  const [csvOpen, setCsvOpen] = useState(false);
  const live = DATA_SOURCE.mode === "live";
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
        lede="Compara cada indicador con su meta y con un periodo nuevo, leído directamente de la base."
      />

      {live && (
        <Panel variant="plain" aria-labelledby="v-server">
          <h2 id="v-server">Verificar con los datos de la base</h2>
          <p className="sub">
            Elige el indicador: la base compara el primer y el segundo tramo de
            sus datos con el mismo método de siempre.
          </p>
          <LiveVerify metrics={SERVER_METRICS} suggest={splitHalves} />
        </Panel>
      )}

      <Panel variant="plain" aria-labelledby="v-load">
        <h2 id="v-load">
          {live ? "¿No tienes conexión a la base?" : "Verificar con un CSV"}
        </h2>
        {!live && (
          <p className="small muted">
            Para verificar directo con la base se necesita la conexión en vivo;
            mientras tanto, carga un CSV de ciclos.
          </p>
        )}
        <Disclosure
          title="Carga un CSV de ciclos"
          open={csvOpen || !live || !!result}
          onOpenChange={setCsvOpen}
        >
          <div className="grid gap-4">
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
              <Upload
                aria-hidden="true"
                className="size-6 shrink-0 text-primary"
              />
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
                variant={live ? "outline" : result ? "outline" : "default"}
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
            <p className="small muted">
              El archivo se calcula en este navegador; no se envía a ningún
              servidor.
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
                  <FileCheck2
                    aria-hidden="true"
                    className="size-4 text-primary"
                  />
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
                      {result.source === "browser"
                        ? "este navegador"
                        : "verify.py"}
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
                  CSV: exporta la tabla de ciclos del periodo nuevo con las
                  mismas columnas (<code>toneladas</code>,{" "}
                  <code>toneladas_reales</code>, <code>descarga</code>,{" "}
                  <code>frente</code>, <code>llega_carguio</code>,{" "}
                  <code>sale_vacio</code>, <code>fin</code>).
                </li>
                <li>
                  JSON con telemetría:{" "}
                  <code>
                    python analysis/verify.py --db --from AAAA-MM-DD --to
                    AAAA-MM-DD --out kpis.json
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
          </div>
        </Disclosure>
      </Panel>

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
          <EmptyState
            title={
              live
                ? "Verifica un indicador arriba para ver su «después»."
                : "Aún no hay periodo nuevo: carga un CSV de ciclos para ver el «después»."
            }
          />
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
