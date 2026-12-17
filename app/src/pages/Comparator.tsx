import { ChartFrame, HBars, LineChart } from "../components/charts";
import {
  Callout,
  PageHead,
  Panel,
  Severity,
  Sources,
  Tile,
} from "../components/brecha";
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
import {
  fmt0,
  fmt1,
  fmt2,
  fmt2Signed as fmt2s,
  kt,
  pct1,
  signed,
} from "../lib/format";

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
const ORIGIN_LABEL: Record<string, string> = {
  BOTADERO_RIPIOS: "Botadero de ripios",
};
const originName = (id: string) => ORIGIN_LABEL[id] ?? id;

type BeliefTone = "critical" | "serious" | "warning";
const SEVERITY: Record<BeliefTone, { level: 2 | 3 | 4; label: string }> = {
  critical: { level: 4, label: "Crítico" },
  serious: { level: 3, label: "Serio" },
  warning: { level: 2, label: "Atención" },
};
const TONE_ORDER: BeliefTone[] = ["critical", "serious", "warning"];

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
  const beliefs: {
    cree: string;
    cifra: string;
    muestra: string;
    tone: BeliefTone;
    src: SourceKey[];
  }[] = [
    {
      cree: `Cada volquete lleva lo que dice el registro (≈${fmt0(total.mean_reg)} t por viaje).`,
      cifra: `${fmt1(total.mean_real)} t por viaje.`,
      muestra: `La balanza del volquete marca ${fmt1(total.mean_real)} t en promedio y varía con el material: de ${fmt0(Math.min(...reals))} a ${fmt0(Math.max(...reals))} t según el grupo de viajes.`,
      tone: "critical",
      src: ["impact", "deciles"],
    },
    {
      cree: "El tonelaje registrado coincide con el que miden las balanzas.",
      cifra: `${kt(total.gap_t)} sin registrar.`,
      muestra: `${kt(total.gap_t)} medidas por las balanzas no aparecen en el registro: ${pct1(unregisteredShareOfReal)} del tonelaje medido, o ${pct1(total.gap_pct)} sobre lo registrado. Cuál de las dos mediciones es la correcta está pendiente de auditoría.`,
      tone: "critical",
      src: ["impact"],
    },
    {
      cree: "El tonelaje enviado a chancadora coincide con lo reportado.",
      cifra: `OXI ${pct1(oxi?.gap_pct)}; SUL ${pct1(sul?.gap_pct)} sobre lo registrado.`,
      muestra: `Las balanzas de los volquetes midieron más tonelaje del que despacho registró con destino a chancadora: OXI ${signed(oxi?.gap_t ?? 0, (v) => kt(v))}; SUL ${signed(sul?.gap_t ?? 0, (v) => kt(v))}.`,
      tone: "critical",
      src: ["dest"],
    },
    {
      cree: "El cambio de guardia no afecta el tiempo de ciclo.",
      cifra: `${fmt1(RELEVO.returnMin)} min de retorno vacío en el relevo, contra ${fmt1(RELEVO.normalMin)} min.`,
      muestra: `Los datos muestran una demora asociada al horario de relevo; desconocemos si la operación ya la conoce. El retorno vacío de los ciclos del relevo (06 h y 18 h) dura ${fmt1(RELEVO.returnMin)} min, contra ${fmt1(RELEVO.normalMin)} min el resto del día (06 h: ${fmt1(RELEVO.h06Min)} · 18 h: ${fmt1(RELEVO.h18Min)}).`,
      tone: "serious",
      src: ["shift"],
    },
    {
      cree: `Los ripios (FR01) salen bien cargados: ${fmt1(ripios?.mean_reg)} t por viaje según el registro.`,
      cifra: `${pct1(ripios?.gap_pct)} frente al registro.`,
      muestra: `La balanza marca ${fmt1(ripios?.mean_real)} t (${pct1(ripios?.gap_pct)} sobre lo registrado): el registro anota de más y el ${pct1(ripios?.pct_under_90)} de esos viajes va bajo el 90 % de lo registrado.`,
      tone: "warning",
      src: ["origin"],
    },
    {
      cree: "La balanza del volquete no responde a la carga.",
      cifra: `≈${pct1(extraFuelPct.mid)} más combustible cargado.`,
      muestra: `El combustible del tramo cargado sube con la lectura de la balanza y no en el retorno vacío: la balanza responde a la carga (evidencia indirecta; su calibración absoluta sigue pendiente). La diferencia equivale a ≈${pct1(extraFuelPct.mid)} sobre el consumo medio del tramo cargado (rango ${fmt1(extraFuelPct.low)}–${fmt1(extraFuelPct.high)} %).`,
      tone: "warning",
      src: ["fuel"],
    },
    {
      cree: "La telemetría cubre a toda la flota.",
      cifra: `${fmt0(usable)} de ${fmt0(quality.cycles_total)} ciclos utilizables.`,
      muestra: `CA-03 estuvo ${fmt1(ca03?.hours_in_gaps_over_5min)} h sin señal; solo ${fmt0(usable)} de ${fmt0(quality.cycles_total)} ciclos tienen telemetría utilizable.`,
      tone: "warning",
      src: ["telemetry", "quality"],
    },
  ];
  const groups = TONE_ORDER.map((tone) => ({
    tone,
    items: beliefs.filter((b) => b.tone === tone),
  })).filter((g) => g.items.length > 0);
  const allSources = [...new Set(beliefs.flatMap((b) => b.src))];

  const dests = DEST_ORDER.map((d) => dest(d)).filter(
    (d): d is NonNullable<typeof d> => !!d,
  );
  const origins = [...data.impact_by_origin].sort(
    (a, b) => b.gap_pct - a.gap_pct,
  );
  const weeks = data.impact_by_week;
  const partial = weeks.map((w) => w.n < 1000);
  const deciles = data.register_vs_real_deciles;
  const decileVals = [...reals, ...deciles.map((d) => d.mean_register_t)];

  return (
    <>
      <PageHead
        eyebrow="Comparador"
        title="Supuestos habituales frente a lo que muestran los datos"
        lede="Cada porcentaje dice sobre qué base se calcula: «sobre lo registrado» compara contra el registro de despacho; «del tonelaje medido» compara contra lo que pesó la balanza del volquete."
      />

      <Panel aria-labelledby="ranking">
        <div>
          <h2 id="ranking">
            Si premias por toneladas registradas, premias a quien en realidad
            mueve menos
          </h2>
          <p className="sub mt-1 max-w-[68ch]">
            Ordenamos orígenes y palas de dos maneras: según el registro de
            despacho y según la balanza del volquete. Cuanto más opuestos salen
            los dos órdenes, menos sirve el registro para decidir quién rinde
            más.
          </p>
        </div>
        <div className="grid-2">
          <Tile
            tone="critical"
            k={`Orígenes (n = ${RANKING_RHO.origins.n})`}
            v={`ρ = ${signed(RANKING_RHO.origins.rho, fmt2)}`}
            d="Inversión clara: los orígenes que el registro pone arriba, la balanza los pone abajo."
          />
          <Tile
            tone="warning"
            k={`Palas (n = ${RANKING_RHO.loaders.n})`}
            v={`ρ = ${signed(RANKING_RHO.loaders.rho, fmt2)}`}
            d={`Inversión débil: depende de FR01. Sin esa pala, ρ = ${signed(RANKING_RHO.loadersNoFr01.rho, fmt2)} y podría ser casualidad.`}
          />
        </div>
        <Callout tone="warn">
          En palas, FR01 solo carga ripios, donde el registro anota de más. Esa
          sola pala explica buena parte de la inversión, así que no la uses
          todavía para premiar o sancionar a operadores. El ranking de orígenes
          sí aguanta esa objeción.
        </Callout>
        <p className="sub">
          <strong className="font-semibold">ρ</strong>: relación entre ambos
          rankings; 1 = idénticos, 0 = sin relación, −1 = opuestos.{" "}
          <strong className="font-semibold">n</strong>: cantidad de orígenes o
          palas ordenados. «Podría ser casualidad»: con tan pocos elementos, un
          ρ así también saldría por azar con cierta frecuencia.
        </p>
        <Sources k={["deciles"]} />
      </Panel>

      <Panel aria-labelledby="cree">
        <div>
          <h2 id="cree">
            {beliefs.length} supuestos que conviene confirmar con la operación
          </h2>
          <p className="sub mt-1 max-w-[68ch]">
            Lo que diría un reporte hecho solo con el registro de despacho, y lo
            que muestran los datos. No sabemos qué conoce ya la operación: cada
            fila es una novedad pendiente de confirmar.
          </p>
        </div>
        <div className="grid gap-5">
          {groups.map((g) => (
            <section key={g.tone} className="grid gap-2">
              <h3 className="m-0 text-sm">
                <Severity
                  level={SEVERITY[g.tone].level}
                  label={`${SEVERITY[g.tone].label} (${g.items.length})`}
                />
              </h3>
              <ul className="m-0 grid list-none gap-2 p-0">
                {g.items.map((b) => (
                  <li
                    key={b.cree}
                    className="grid gap-x-6 gap-y-3 rounded-lg border border-l-4 bg-card p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
                    style={{ borderLeftColor: `var(--${b.tone})` }}
                  >
                    <div>
                      <div className="eyebrow mb-1">Se suele creer</div>
                      <p className="m-0 text-sm">{b.cree}</p>
                    </div>
                    <div>
                      <div className="eyebrow mb-1">Los datos muestran</div>
                      <p className="m-0 text-sm">
                        <strong className="font-semibold">{b.cifra}</strong>{" "}
                        {b.muestra}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="rounded-lg border bg-muted/40 p-3">
          <h3 className="m-0 mb-1 text-sm font-semibold">
            Combustible: la balanza responde a la carga
          </h3>
          <p className="sub m-0">
            Por cada tonelada más que marca la balanza, el volquete cargado
            gasta más combustible; en el retorno vacío no ocurre.
          </p>
          <dl className="m-0 mt-2 grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Tramo cargado</dt>
              <dd className="m-0 tabular-nums">
                {fmt2s(fuel.fe_slope_fuel_per_t)} ± {fmt2s(fuel.fe_slope_ci95)}{" "}
                unidades de combustible por t
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Retorno vacío (control)</dt>
              <dd className="m-0 tabular-nums">
                {fmt2s(fuel.placebo_slope)} ± {fmt2s(fuel.placebo_ci95)}{" "}
                unidades de combustible por t
              </dd>
            </div>
          </dl>
          <p className="sub mt-2 mb-0">
            n = {fmt0(fuel.fe_n)} ciclos. Intervalos de 95 % con errores
            agrupados por volquete × guardia × fecha ({fmt0(fuel.fe_clusters)}{" "}
            grupos).
          </p>
        </div>
        <Sources k={[...new Set<SourceKey>([...allSources, "fuel"])]} />
      </Panel>

      <ChartFrame
        as="h2"
        title="Todos los destinos muestran más tonelaje en la balanza que en el registro"
        src={["dest"]}
        sub="Diferencia entre lo que midieron las balanzas y lo que anotó despacho, en % sobre lo registrado. La tabla da las toneladas."
        table={{
          columns: [
            { label: "Destino" },
            { label: "Viajes", numeric: true },
            { label: "Registrado (t)", numeric: true },
            { label: "Medido (t)", numeric: true },
            { label: "Diferencia (t)", numeric: true },
            { label: "Sobre lo registrado (%)", numeric: true },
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
            values: [d.gap_pct],
            note: `Registrado ${kt(d.reg_t)}, medido ${kt(d.real_t)}: diferencia ${signed(d.gap_t / 1000, fmt1)} kt`,
          }))}
          series={[{ name: "Sobre lo registrado", color: "var(--series-1)" }]}
          format={(v) => `${signed(v, fmt1)} %`}
          ariaLabel="Diferencia porcentual entre toneladas medidas y registradas por destino"
        />
      </ChartFrame>

      <div className="grid-2">
        <ChartFrame
          as="h2"
          title="Los ripios son la excepción: el registro anota de más"
          src={["origin"]}
          sub="Positivo: la balanza mide más de lo que anota despacho. Negativo: el registro anota de más. % sobre lo registrado."
          table={{
            columns: [
              { label: "Origen" },
              { label: "Viajes", numeric: true },
              { label: "Registrado (t/viaje)", numeric: true },
              { label: "Medido (t/viaje)", numeric: true },
              { label: "Sobre lo registrado (%)", numeric: true },
            ],
            rows: origins.map((o) => [
              originName(o.carguio),
              fmt0(o.n),
              fmt1(o.mean_reg),
              fmt1(o.mean_real),
              `${signed(o.gap_pct, fmt1)} %`,
            ]),
          }}
        >
          <HBars
            rows={origins.map((o) => ({
              label: originName(o.carguio),
              values: [o.gap_pct],
              note: `${fmt0(o.n)} viajes · registro ${fmt1(o.mean_reg)} t, balanza ${fmt1(o.mean_real)} t`,
            }))}
            series={[{ name: "Diferencia", color: "var(--series-1)" }]}
            format={(v) => `${signed(v, fmt1)} %`}
            ariaLabel="Diferencia porcentual por origen"
          />
        </ChartFrame>

        <ChartFrame
          as="h2"
          title="La brecha se repite cada semana: no es un incidente"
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
              { label: "Sobre lo registrado (%)", numeric: true },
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

      <ChartFrame
        as="h2"
        title="El registro casi no se mueve; la balanza sí"
        src={["deciles", "baseline"]}
        sub="Viajes ordenados por peso medido y agrupados en 10 grupos iguales (deciles; D1 = los más livianos). Toneladas por viaje, mismo eje para ambas líneas."
        legend={[
          {
            label: "Medido por la balanza",
            color: "var(--series-1)",
            kind: "line",
          },
          {
            label: "Anotado por despacho",
            color: "var(--series-2)",
            kind: "line",
          },
        ]}
        table={{
          columns: [
            { label: "Decil" },
            { label: "Viajes", numeric: true },
            { label: "Medido (t/viaje)", numeric: true },
            { label: "Registrado (t/viaje)", numeric: true },
          ],
          rows: deciles.map((d) => [
            `D${d.decile_of_real}`,
            fmt0(d.n),
            fmt1(d.mean_real_t),
            fmt1(d.mean_register_t),
          ]),
        }}
        note={
          <>
            Correlación entre registro y balanza (viajes ≥ 150 t):{" "}
            {fmt2s(baseline.overall.register_tracks_scale)}; 1 = se mueven
            juntos, 0 = sin relación.
          </>
        }
      >
        <LineChart
          categories={deciles.map((d) => `D${d.decile_of_real}`)}
          series={[
            {
              name: "Medido",
              color: "var(--series-1)",
              values: deciles.map((d) => d.mean_real_t),
            },
            {
              name: "Registrado",
              color: "var(--series-2)",
              values: deciles.map((d) => d.mean_register_t),
            },
          ]}
          yMin={Math.floor(Math.min(...decileVals) / 10) * 10}
          yMax={Math.ceil(Math.max(...decileVals) / 10) * 10}
          format={(v) => `${fmt0(v)} t`}
          ariaLabel="Peso medido y peso registrado por decil de peso medido"
        />
      </ChartFrame>
    </>
  );
}
