/* Counterfactual for the shift change: with vs without intervention, linear only.
   No prediction model: monthly ceiling × recovered share × months. */
import { useState } from "react";
import { ChartFrame, LineChart } from "../components/charts";
import { PageHead, Tile } from "../components/ui";
import { PERIOD_DAYS, shift } from "../data";
import { fmt0, kt } from "../lib/format";

const CEIL_TRIPS = shift.lost_cycles_month ?? 290;
const CEIL_T = shift.lost_real_t_month ?? 68025;
const HORIZONS = [1, 3, 6, 12] as const;

export default function Simulator() {
  const [share, setShare] = useState(50);
  const [months, setMonths] = useState<(typeof HORIZONS)[number]>(3);
  const s = share / 100;
  const withT = CEIL_T * s * months;
  const withTrips = CEIL_TRIPS * s * months;
  const lostWith = CEIL_T * (1 - s) * months;
  const lostWithout = CEIL_T * months;
  const cats = Array.from({ length: months }, (_, i) => `Mes ${i + 1}`);

  return (
    <>
      <PageHead
        eyebrow="Simulador del relevo"
        title="¿Qué cambia si recuperamos parte del tiempo del relevo?"
        lede={`Escenario «con intervención» frente a «sin intervención». El techo mensual sale del periodo observado (${PERIOD_DAYS} días): ${fmt0(CEIL_TRIPS)} viajes y ${kt(CEIL_T)}.`}
      />
      <section className="callout warn" role="note">
        Extrapolación lineal bajo condiciones constantes. No es una predicción.
        La recuperación efectiva depende de la seguridad, la disponibilidad de
        equipos, la capacidad de planta y otras restricciones.
      </section>

      <section className="card stack" aria-labelledby="sim-in">
        <h2 id="sim-in">Supuestos</h2>
        <label className="field">
          Porcentaje de la oportunidad que se recupera
          <div className="slider-row">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={share}
              onChange={(e) => setShare(Number(e.target.value))}
              aria-valuetext={`${share} %`}
            />
            <output className="big-out">{share} %</output>
          </div>
        </label>
        <div className="field">
          <span id="hz">Horizonte</span>
          <div className="seg" role="group" aria-labelledby="hz">
            {HORIZONS.map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={months === h}
                onClick={() => setMonths(h)}
              >
                {h} {h === 1 ? "mes" : "meses"}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="grid-2" aria-live="polite" aria-label="Resultado">
        <div className="card stack">
          <h2>Con intervención</h2>
          <div className="tiles">
            <Tile
              k={`Tonelaje adicional en ${months} ${months === 1 ? "mes" : "meses"}`}
              v={kt(withT)}
              d={`${fmt0(withT)} t`}
              src={["simulator"]}
            />
            <Tile
              k="Viajes adicionales"
              v={fmt0(withTrips)}
              src={["simulator"]}
            />
          </div>
          <p className="small muted">
            La oportunidad que sigue sin recuperarse: {kt(lostWith)}.
          </p>
        </div>
        <div className="card stack">
          <h2>Sin intervención</h2>
          <div className="tiles">
            <Tile
              k="Tonelaje adicional"
              v="0 kt"
              d="la oportunidad sigue sin recuperarse"
              src={["simulator"]}
            />
            <Tile k="Viajes adicionales" v="0" src={["simulator"]} />
          </div>
          <p className="small muted">
            Oportunidad no recuperada en el horizonte: {kt(lostWithout)}.
          </p>
        </div>
      </section>

      <ChartFrame
        as="h2"
        title="Tonelaje adicional acumulado"
        sub="Escenario lineal: el mismo porcentaje de recuperación cada mes."
        legend={[
          { label: "Con intervención", color: "var(--series-1)", kind: "line" },
          { label: "Sin intervención", color: "var(--series-2)", kind: "line" },
        ]}
        table={{
          columns: [
            { label: "Mes" },
            { label: "Con intervención (t)", numeric: true },
            { label: "Sin intervención (t)", numeric: true },
          ],
          rows: cats.map((c, i) => [c, fmt0(CEIL_T * s * (i + 1)), "0"]),
        }}
        src={["simulator"]}
      >
        <LineChart
          categories={cats}
          series={[
            {
              name: "Con intervención",
              color: "var(--series-1)",
              values: cats.map((_, i) => CEIL_T * s * (i + 1)),
            },
            {
              name: "Sin intervención",
              color: "var(--series-2)",
              values: cats.map(() => 0),
            },
          ]}
          yMin={0}
          yMax={Math.max(CEIL_T * months, 1)}
          format={(v) => kt(v)}
          ariaLabel="Tonelaje adicional acumulado con y sin intervención"
        />
      </ChartFrame>
    </>
  );
}
