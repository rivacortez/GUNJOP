import { useMemo, useState } from "react";
import { ChartFrame, LineChart } from "../components/charts";
import { Badge, PageHead, Src, type Tone } from "../components/ui";
import {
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
    label: base != null ? "Empeora o sigue fuera de meta" : "Fuera de meta",
  };
}

async function runInWorker(text: string, name: string): Promise<KpiResult> {
  const r = await runAsync<Omit<KpiResult, "catalogue">>({ kind: "kpis", text, name });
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

  const def = catalogue[kpi];
  const chart = useMemo(() => buildSeries(kpi, result), [kpi, result]);

  return (
    <>
      <PageHead
        eyebrow="Verificador de impacto"
        title="¿Funcionó lo que hicimos?"
        lede="Compara cada indicador del periodo base con un periodo nuevo, contra su meta. El «después» solo aparece cuando cargas ciclos nuevos: aquí no se inventa ningún resultado."
      />

      <section className="card stack" aria-labelledby="v-load">
        <h2 id="v-load">Cargar nuevo periodo</h2>
        <label
          className={`drop no-print${over ? " over" : ""}`}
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
          <strong>Arrastra aquí un CSV de ciclos o el JSON de verify.py</strong>
          <span className="small muted">
            o haz clic para elegir el archivo. Se procesa en este navegador; no
            se envía a ningún servidor.
          </span>
          <input
            type="file"
            accept=".csv,text/csv,.json,application/json"
            className="sr-only"
            onChange={(e) => void load(e.target.files?.[0])}
          />
        </label>
        {busy && (
          <p role="status" className="small">
            Calculando indicadores…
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
          <div className="row small" role="status">
            <Badge tone="good">Periodo cargado</Badge>
            <span>
              {result.label || "sin etiqueta"} · {result.period.from} a{" "}
              {result.period.to} · {fmt0(result.overall.n_cycles)} ciclos ·
              calculado en{" "}
              {result.source === "browser" ? "el navegador" : "verify.py"}
            </span>
            {match && match.same === match.keys && (
              <Badge tone="neutral">
                Reproduce la línea base en {match.keys} de {match.keys} valores
              </Badge>
            )}
            <button
              type="button"
              className="btn small"
              onClick={() =>
                download(
                  "brecha-kpis.json",
                  JSON.stringify({ ...result, catalogue: undefined }, null, 2),
                )
              }
            >
              Descargar resultado
            </button>
            <button
              type="button"
              className="btn small"
              onClick={() => setResult(null)}
            >
              Quitar
            </button>
          </div>
        )}
        <details>
          <summary className="small">Cómo obtener el archivo</summary>
          <ul className="plain small" style={{ marginTop: 8 }}>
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
        </details>
      </section>

      <section className="card stack" aria-labelledby="v-table">
        <h2 id="v-table">Indicadores contra meta</h2>
        <p className="sub">
          Línea base: {baseline.label}. Para comparar un antes y un después con veredicto (mejora, deterioro, sin diferencia, datos insuficientes o condiciones no comparables), usa la etapa
          «Medición» de cada decisión.
        </p>
        <Src k={["baseline", "catalogue"]} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Indicador</th>
                <th scope="col" className="n">
                  Meta
                </th>
                <th scope="col" className="n">
                  Línea base
                </th>
                <th scope="col">Estado base</th>
                <th scope="col" className="n">
                  Periodo nuevo
                </th>
                <th scope="col">Estado nuevo</th>
              </tr>
            </thead>
            <tbody>
              {KPI_IDS.map((k) => {
                const d = catalogue[k];
                const b = baseline.overall[k];
                const n = result?.overall[k];
                const jb = judge(d, b);
                const jn = judge(d, n, b);
                return (
                  <tr key={k}>
                    <td>
                      <a
                        href="#/verificador"
                        onClick={(e) => {
                          e.preventDefault();
                          if (d.requires === "ciclos") setKpi(k);
                        }}
                      >
                        {d.label}
                      </a>
                    </td>
                    <td className="n">
                      {d.direction === "max" ? "≤ " : "≥ "}
                      {formatKpi(d.target, d.unit)}
                    </td>
                    <td className="n">{formatKpi(b, d.unit)}</td>
                    <td>{jb && <Badge tone={jb.tone}>{jb.label}</Badge>}</td>
                    <td className="n">
                      {n != null ? (
                        formatKpi(n, d.unit)
                      ) : (
                        <span className="muted small">
                          {d.requires === "telemetria"
                            ? "requiere telemetría: verify.py --db"
                            : "esperando datos"}
                        </span>
                      )}
                    </td>
                    <td>
                      {jn ? (
                        <Badge tone={jn.tone}>{jn.label}</Badge>
                      ) : (
                        <span className="muted small">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <ChartFrame
        src={["baseline"]}
        as="h2"
        title={`Serie semanal · ${def.label}`}
        sub={
          <>
            <label className="no-print">
              Indicador:{" "}
              <select
                value={kpi}
                onChange={(e) => setKpi(e.target.value as KpiId)}
              >
                {WEEKLY_KPIS.map((k) => (
                  <option key={k} value={k}>
                    {catalogue[k].label}
                  </option>
                ))}
              </select>
            </label>{" "}
            Puntos huecos: semanas parciales (pocos ciclos); léelas con cuidado.
          </>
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
        note={
          result
            ? undefined
            : "Periodo nuevo: esperando datos. Carga un CSV o JSON arriba para ver el «después»."
        }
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
          ariaLabel={`Serie semanal de ${def.label} con su meta`}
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
