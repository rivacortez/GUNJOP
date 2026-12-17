import { ChartFrame, HBars, LineChart } from "../components/charts";
import { Badge, PageHead } from "../components/ui";
import {
  RELEVO,
  RANKING_RHO,
  baseline,
  data,
  dest,
  fuel,
  origin,
  quality,
  total,
  unregisteredShareOfReal,
} from "../data";
import { extraFuelPct } from "../domain/cases";
import type { SourceKey } from "../lib/sources";
import { Src } from "../components/ui";
import { fmt0, fmt1, fmt2, kt, pct1, signed } from "../lib/format";

const DEST_LABEL: Record<string, string> = {
  CHANCADORA_OXI: "Chancadora OXI",
  CHANCADORA_SUL: "Chancadora SUL",
  STK: "Stocks de mineral",
  BOT: "Botaderos (desmonte)",
  DIQ: "Diques",
  IPT: "IPT",
};
const DEST_ORDER = [
  "CHANCADORA_OXI",
  "CHANCADORA_SUL",
  "STK",
  "BOT",
  "DIQ",
  "IPT",
];

export default function Comparator() {
  const oxi = dest("CHANCADORA_OXI");
  const sul = dest("CHANCADORA_SUL");
  const ripios = origin("BOTADERO_RIPIOS");
  const usable = ["CA01", "CA03", "CA04", "CA13", "CA23", "CA24"].reduce(
    (a, t) => a + (quality[`${t}_cycles_telemetry_usable`] ?? 0),
    0,
  );
  const ca03 = data.telemetry_quality.find((t) => t.camion === "CA-03");
  const reals = data.register_vs_real_deciles.map((d) => d.mean_real_t);

  // "Supuesto habitual" = what a report built on the register would imply. We do not
  // know what the operation already knows; each row is a question to confirm.
  const beliefs: { cree: string; muestra: string; tone: "critical" | "serious" | "warning" | "good"; src: SourceKey[] }[] = [
    {
      cree: `Cada volquete lleva lo que dice el registro (≈${fmt0(total.mean_reg)} t por viaje).`,
      muestra: `La balanza del volquete marca ${fmt1(total.mean_real)} t en promedio y varía con el material: de ${fmt0(Math.min(...reals))} a ${fmt0(Math.max(...reals))} t según el grupo de viajes.`,
      tone: "critical",
      src: ["impact", "deciles"],
    },
    {
      cree: "El tonelaje registrado coincide con el que miden las balanzas.",
      muestra: `${kt(total.gap_t)} medidas por las balanzas no aparecen en el registro: ${pct1(unregisteredShareOfReal)} del tonelaje medido, o ${pct1(total.gap_pct)} sobre lo registrado. Cuál de las dos mediciones es la correcta está pendiente de auditoría.`,
      tone: "critical",
      src: ["impact"],
    },
    {
      cree: "El tonelaje enviado a chancadora coincide con lo reportado.",
      muestra: `Las balanzas de los volquetes midieron más tonelaje del que despacho registró con destino a chancadora: OXI ${signed(oxi?.gap_t ?? 0, (v) => kt(v))} (${pct1(oxi?.gap_pct)} sobre lo registrado); SUL ${signed(sul?.gap_t ?? 0, (v) => kt(v))} (${pct1(sul?.gap_pct)} sobre lo registrado).`,
      tone: "critical",
      src: ["dest"],
    },
    {
      cree: "Un ranking de palas u orígenes hecho con el registro dice quién rinde más.",
      muestra: `Ese ranking sale invertido: la correlación de rangos registro vs balanza es ${signed(RANKING_RHO.origins.rho, fmt2)} entre orígenes (n = ${RANKING_RHO.origins.n}) y ${signed(RANKING_RHO.loaders.rho, fmt2)} entre palas (n = ${RANKING_RHO.loaders.n}). En palas pesa mucho FR01, que solo carga ripios: sin FR01 baja a ${signed(RANKING_RHO.loadersNoFr01.rho, fmt2)} y deja de ser significativa.`,
      tone: "serious",
      src: ["deciles"],
    },
    {
      cree: `Los ripios (FR01) salen bien cargados: ${fmt1(ripios?.mean_reg)} t por viaje según el registro.`,
      muestra: `La balanza marca ${fmt1(ripios?.mean_real)} t (${pct1(ripios?.gap_pct)} sobre lo registrado): el registro anota de más y el ${pct1(ripios?.pct_under_90)} de esos viajes va bajo el 90 % de lo registrado.`,
      tone: "warning",
      src: ["origin"],
    },
    {
      cree: "El cambio de guardia no afecta el tiempo de ciclo.",
      muestra: `Los datos muestran una demora asociada al horario de relevo; desconocemos si la operación ya la conoce. El retorno vacío de los ciclos del relevo (06 h y 18 h) dura ${fmt1(RELEVO.returnMin)} min, contra ${fmt1(RELEVO.normalMin)} min el resto del día (06 h: ${fmt1(RELEVO.h06Min)} · 18 h: ${fmt1(RELEVO.h18Min)}).`,
      tone: "serious",
      src: ["shift"],
    },
    {
      cree: "La balanza del volquete no responde a la carga.",
      muestra: `El combustible del tramo cargado sube con la lectura de la balanza y no en el retorno vacío: la balanza responde a la carga (evidencia indirecta; su calibración absoluta sigue pendiente). La diferencia equivale a ≈${pct1(extraFuelPct.mid)} sobre el consumo medio del tramo cargado (rango ${fmt1(extraFuelPct.low)}–${fmt1(extraFuelPct.high)} %).`,
      tone: "warning",
      src: ["fuel"],
    },
    {
      cree: "La telemetría cubre a toda la flota.",
      muestra: `CA-03 estuvo ${fmt1(ca03?.hours_in_gaps_over_5min)} h sin señal; solo ${fmt0(usable)} de ${fmt0(quality.cycles_total)} ciclos tienen telemetría utilizable.`,
      tone: "warning",
      src: ["telemetry", "quality"],
    },
  ];

  const dests = DEST_ORDER.map((d) => dest(d)).filter(
    (d): d is NonNullable<typeof d> => !!d,
  );
  const origins = [...data.impact_by_origin].sort(
    (a, b) => b.gap_pct - a.gap_pct,
  );
  const weeks = data.impact_by_week;
  const partial = weeks.map((w) => w.n < 1000);
  const deciles = data.register_vs_real_deciles;

  return (
    <>
      <PageHead
        eyebrow="Comparador"
        title="Supuestos habituales frente a lo que muestran los datos"
        lede="Cada porcentaje dice sobre qué base se calcula: «sobre lo registrado» compara contra el registro de despacho; «del tonelaje medido» compara contra lo que pesó la balanza del volquete."
      />

      <section className="card stack" aria-labelledby="cree">
        <h2 id="cree">Supuestos por confirmar con la operación</h2>
        <p className="sub">La columna izquierda es lo que se deduciría de un reporte basado en el registro de despacho. No sabemos qué conoce ya la operación: cada fila es una novedad pendiente de confirmar.</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Supuesto habitual (por confirmar)</th>
                <th scope="col">Lo que muestran los datos</th>
                <th scope="col">Gravedad</th>
              </tr>
            </thead>
            <tbody>
              {beliefs.map((b) => (
                <tr key={b.cree}>
                  <td>{b.cree}</td>
                  <td>
                    {b.muestra}
                    <Src k={b.src} />
                  </td>
                  <td>
                    <Badge tone={b.tone}>
                      {b.tone === "critical"
                        ? "Crítico"
                        : b.tone === "serious"
                          ? "Serio"
                          : b.tone === "warning"
                            ? "Atención"
                            : "Confirma"}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="sub">
          Combustible: pendiente de efectos fijos{" "}
          {fmt2s(fuel.fe_slope_fuel_per_t)} ± {fmt2s(fuel.fe_slope_ci95)}{" "}
          unidades por tonelada (n = {fmt0(fuel.fe_n)}); placebo en retorno
          vacío {fmt2s(fuel.placebo_slope)} ± {fmt2s(fuel.placebo_ci95)}. Intervalos de 95 % con errores agrupados por volquete × guardia × fecha ({fmt0(fuel.fe_clusters)} grupos).
        </p>
        <Src k={["fuel"]} />
      </section>

      <ChartFrame
        as="h2"
        title="Por destino: registrado frente a medido"
          src={["dest"]}
        sub="Miles de toneladas en el periodo. Chancadoras primero."
        legend={[
          { label: "Registrado por despacho", color: "var(--series-2)" },
          { label: "Medido por la balanza", color: "var(--series-1)" },
        ]}
        table={{
          columns: [
            { label: "Destino" },
            { label: "Viajes", numeric: true },
            { label: "Registrado (t)", numeric: true },
            { label: "Medido (t)", numeric: true },
            { label: "Diferencia (t)", numeric: true },
            { label: "Sobre lo registrado", numeric: true },
          ],
          rows: dests.map((d) => [
            DEST_LABEL[d.destination_type] ?? d.destination_type,
            fmt0(d.n),
            fmt0(d.reg_t),
            fmt0(d.real_t),
            signed(d.gap_t),
            `${signed(d.gap_pct, fmt1)} %`,
          ]),
        }}
      >
        <HBars
          rows={dests.map((d) => ({
            label: DEST_LABEL[d.destination_type] ?? d.destination_type,
            values: [d.reg_t, d.real_t],
            note: `Diferencia ${signed(d.gap_t / 1000, fmt1)} kt (${signed(d.gap_pct, fmt1)} % sobre lo registrado)`,
          }))}
          series={[
            { name: "Registrado", color: "var(--series-2)" },
            { name: "Medido", color: "var(--series-1)" },
          ]}
          format={(v) => kt(v)}
          ariaLabel="Toneladas registradas y medidas por destino"
        />
      </ChartFrame>

      <div className="grid-2">
        <ChartFrame
          title="Por origen: diferencia sobre lo registrado"
          src={["origin"]}
          sub="Positivo: la balanza mide más de lo que anota despacho. Negativo: el registro anota de más."
          table={{
            columns: [
              { label: "Origen" },
              { label: "Viajes", numeric: true },
              { label: "Registrado (t/viaje)", numeric: true },
              { label: "Medido (t/viaje)", numeric: true },
              { label: "Sobre lo registrado", numeric: true },
            ],
            rows: origins.map((o) => [
              o.carguio,
              fmt0(o.n),
              fmt1(o.mean_reg),
              fmt1(o.mean_real),
              `${signed(o.gap_pct, fmt1)} %`,
            ]),
          }}
        >
          <HBars
            rows={origins.map((o) => ({
              label: o.carguio,
              values: [o.gap_pct],
              tone: o.gap_pct < 0 ? "var(--series-2)" : undefined,
              note: `${fmt0(o.n)} viajes · registro ${fmt1(o.mean_reg)} t, balanza ${fmt1(o.mean_real)} t`,
            }))}
            series={[{ name: "Diferencia", color: "var(--series-1)" }]}
            format={(v) => `${signed(v, fmt1)} %`}
            ariaLabel="Diferencia porcentual por origen"
          />
        </ChartFrame>

        <ChartFrame
          title="Por semana: la brecha no es un incidente"
          src={["week"]}
          sub="Diferencia sobre lo registrado, por semana ISO. Puntos huecos: semanas parciales."
          legend={[
            { label: "Brecha semanal", color: "var(--series-1)", kind: "line" },
            { label: "Promedio del periodo", kind: "ref" },
          ]}
          table={{
            columns: [
              { label: "Semana" },
              { label: "Viajes", numeric: true },
              { label: "Registrado (t)", numeric: true },
              { label: "Medido (t)", numeric: true },
              { label: "Sobre lo registrado", numeric: true },
            ],
            rows: weeks.map((w, i) => [
              `${w.iso_week}${partial[i] ? " (parcial)" : ""}`,
              fmt0(w.n),
              fmt0(w.reg_t),
              fmt0(w.real_t),
              `${fmt1(w.gap_pct)} %`,
            ]),
          }}
        >
          <LineChart
            categories={weeks.map((w) => w.iso_week.slice(5))}
            series={[
              {
                name: "Brecha",
                color: "var(--series-1)",
                values: weeks.map((w) => w.gap_pct),
              },
            ]}
            reference={{
              value: total.gap_pct,
              label: `promedio ${pct1(total.gap_pct)}`,
            }}
            hollow={partial}
            yMin={0}
            format={(v) => `${fmt0(v)} %`}
            ariaLabel="Brecha semanal sobre lo registrado"
          />
        </ChartFrame>
      </div>

      <div className="grid-2">
        <ChartFrame
          title="Medido por la balanza, por grupo de viajes"
          src={["deciles"]}
          sub="Viajes ordenados por su peso medido y agrupados en 10 grupos iguales (deciles). Toneladas por viaje."
          table={{
            columns: [
              { label: "Decil" },
              { label: "Viajes", numeric: true },
              { label: "Medido (t)", numeric: true },
            ],
            rows: deciles.map((d) => [
              `D${d.decile_of_real}`,
              fmt0(d.n),
              fmt1(d.mean_real_t),
            ]),
          }}
        >
          <LineChart
            categories={deciles.map((d) => `D${d.decile_of_real}`)}
            series={[
              {
                name: "Medido",
                color: "var(--series-1)",
                values: deciles.map((d) => d.mean_real_t),
              },
            ]}
            format={(v) => `${fmt0(v)} t`}
            height={200}
            ariaLabel="Peso medido por decil"
          />
        </ChartFrame>
        <ChartFrame
          title="Anotado por despacho, mismos grupos"
          src={["deciles"]}
          sub="Mismos viajes que el gráfico de la izquierda. El registro baja mientras la lectura de la balanza sube."
          table={{
            columns: [
              { label: "Decil" },
              { label: "Viajes", numeric: true },
              { label: "Registrado (t)", numeric: true },
            ],
            rows: deciles.map((d) => [
              `D${d.decile_of_real}`,
              fmt0(d.n),
              fmt1(d.mean_register_t),
            ]),
          }}
        >
          <LineChart
            categories={deciles.map((d) => `D${d.decile_of_real}`)}
            series={[
              {
                name: "Registrado",
                color: "var(--series-2)",
                values: deciles.map((d) => d.mean_register_t),
              },
            ]}
            format={(v) => `${fmt0(v)} t`}
            height={200}
            ariaLabel="Peso registrado por decil de peso medido"
          />
        </ChartFrame>
      </div>
      <p className="sub">
        Cada gráfico usa su propio eje: el registro varía unas pocas toneladas,
        la balanza decenas. Correlación entre ambos (viajes ≥ 150 t):{" "}
        {fmt2s(baseline.overall.register_tracks_scale)}.
      </p>
      <Src k={["baseline"]} />
    </>
  );
}

function fmt2s(v: number | null | undefined): string {
  return v == null
    ? "—"
    : new Intl.NumberFormat("es-PE", {
        maximumFractionDigits: 3,
        minimumFractionDigits: 3,
      })
        .format(v)
        .replace("-", "−");
}
