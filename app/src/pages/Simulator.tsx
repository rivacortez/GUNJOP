/* Counterfactual for the shift change: with vs without intervention, linear only.
   No prediction model: monthly ceiling × recovered share × months. */
import {
  Panel,
  Callout,
  Disclosure,
  PageHead,
  Segmented,
  Tile,
} from "../components/brecha";
import { useEffect, useState } from "react";
import { Slider } from "@/components/ui/slider";
import { ChartFrame, LineChart } from "../components/charts";
import { PERIOD_DAYS, shift } from "../data";
import { fmt0, kt } from "../lib/format";

const CEIL_TRIPS = shift.lost_cycles_month ?? 290;
const CEIL_T = shift.lost_real_t_month ?? 68025;
const HORIZONS = [1, 3, 6, 12] as const;

export default function Simulator() {
  const [share, setShare] = useState(50);
  const [months, setMonths] = useState<(typeof HORIZONS)[number]>(3);
  const [announce, setAnnounce] = useState("");
  const s = share / 100;
  const withT = CEIL_T * s * months;
  const withTrips = CEIL_TRIPS * s * months;
  const lostWith = CEIL_T * (1 - s) * months;
  const lostWithout = CEIL_T * months;
  const cats = Array.from({ length: months }, (_, i) => `Mes ${i + 1}`);
  const horizonLabel = `${months} ${months === 1 ? "mes" : "meses"}`;

  // One short summary for screen readers, announced after the slider settles.
  useEffect(() => {
    const t = setTimeout(
      () => setAnnounce(`Con ${share} %: ${kt(CEIL_T * s * months)} en ${horizonLabel}`),
      600,
    );
    return () => clearTimeout(t);
  }, [share, s, months, horizonLabel]);

  return (
    <div className="stack gap-6">
      <PageHead
        eyebrow="Simulador del relevo"
        title="¿Qué cambia si recuperamos parte del tiempo del relevo?"
        lede={`Mueve el control para ver cuánto tonelaje se ganaría si se recupera una parte del tiempo que hoy se pierde en el relevo. El techo mensual sale del periodo observado (${PERIOD_DAYS} días): ${fmt0(CEIL_TRIPS)} viajes y ${kt(CEIL_T)}.`}
      />

      <Panel aria-labelledby="sim-in" className="gap-4">
        <h2 id="sim-in">Tu escenario</h2>
        <div className="field">
          <label htmlFor="sim-share">
            Porcentaje del exceso del relevo que se recupera
          </label>
          <div className="flex items-center gap-4">
            <Slider
              id="sim-share"
              min={0}
              max={100}
              step={5}
              value={[share]}
              onValueChange={([v]) => setShare(v ?? 0)}
              aria-label="Porcentaje del exceso del relevo que se recupera"
              aria-valuetext={`${share} %`}
            />
            <output
              htmlFor="sim-share"
              className="big-out tabular-nums text-foreground"
            >
              {share} %
            </output>
          </div>
          <p className="max-w-[68ch] text-sm font-normal">
            0 % es no cambiar nada; 100 % es eliminar por completo el exceso
            de tiempo en el relevo. El resultado es un techo, no una promesa:
            es lo máximo que se ganaría si todo lo demás se mantiene igual.
          </p>
        </div>
        <div className="field">
          <span id="hz">Horizonte</span>
          <Segmented
            ariaLabelledby="hz"
            value={String(months)}
            onChange={(v) => setMonths(Number(v) as (typeof HORIZONS)[number])}
            options={HORIZONS.map((h) => ({
              value: String(h),
              label: `${h} ${h === 1 ? "mes" : "meses"}`,
            }))}
          />
        </div>
      </Panel>

      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>

      <section aria-labelledby="sim-out" className="grid gap-3">
        <h2 id="sim-out">Resultado: techo en {horizonLabel}</h2>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="hero-number tabular-nums">
            {kt(withT).replace(/\s?kt$/, "")}
            <span className="ml-1.5 text-[0.55em] font-medium text-muted-foreground">
              kt
            </span>
          </span>
          <span className="text-sm text-muted-foreground tabular-nums">
            tonelaje adicional ({fmt0(withT)} t)
          </span>
        </div>
        <div className="tiles">
          <Tile
            k="Viajes adicionales"
            v={fmt0(withTrips)}
            src={["simulator"]}
          />
          <Tile
            k="Oportunidad que sigue sin recuperarse"
            v={kt(lostWith)}
            d={`Sin intervención serían ${kt(lostWithout)} en el horizonte.`}
            src={["simulator"]}
          />
        </div>
      </section>

      <ChartFrame
        as="h2"
        title="Tonelaje adicional acumulado"
        sub="Escenario lineal: el mismo porcentaje de recuperación cada mes. La línea de referencia es «sin intervención»: cero tonelaje adicional."
        legend={[
          { label: "Con intervención", color: "var(--series-1)", kind: "line" },
          { label: "Sin intervención (0 kt)", kind: "ref" },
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
          ]}
          reference={{ value: 0, label: "Sin intervención" }}
          yMin={0}
          yMax={Math.max(CEIL_T * months, 1)}
          format={(v) => kt(v)}
          ariaLabel="Tonelaje adicional acumulado con intervención, frente a la referencia sin intervención en cero"
        />
      </ChartFrame>

      <Disclosure title="Supuestos y límites">
        <div className="grid gap-3">
          <Callout tone="warn">
            Extrapolación lineal bajo condiciones constantes. No es una
            predicción. La recuperación efectiva depende de la seguridad, la
            disponibilidad de equipos, la capacidad de planta y otras
            restricciones.
          </Callout>
          <p className="max-w-[68ch] text-sm text-muted-foreground">
            Cuenta: techo mensual × porcentaje recuperado × meses. Sin
            intervención, la oportunidad no se recupera y el tonelaje adicional
            es cero.
          </p>
        </div>
      </Disclosure>
    </div>
  );
}
