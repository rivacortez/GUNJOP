/* Counterfactual for the shift change: with vs without intervention, linear only.
   No prediction model: monthly ceiling × recovered share × months. */
import {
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
        lede="Mueve el control y mira cuánto tonelaje se ganaría como máximo."
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start lg:gap-12">
        <section aria-labelledby="sim-in" className="grid content-start gap-6">
          <h2 id="sim-in" className="sr-only">
            Tu escenario
          </h2>
          <div className="field">
            <label htmlFor="sim-share">Exceso del relevo que se recupera</label>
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
            <p className="text-sm font-normal">
              0 % no cambia nada; 100 % elimina el exceso del relevo.
            </p>
          </div>
          <div className="field">
            <span id="hz">Horizonte</span>
            <Segmented
              ariaLabelledby="hz"
              value={String(months)}
              onChange={(v) =>
                setMonths(Number(v) as (typeof HORIZONS)[number])
              }
              options={HORIZONS.map((h) => ({
                value: String(h),
                label: `${h} ${h === 1 ? "mes" : "meses"}`,
              }))}
            />
          </div>
        </section>

        <p className="sr-only" role="status" aria-live="polite">
          {announce}
        </p>

        <section aria-labelledby="sim-out" className="grid gap-4">
          <h2 id="sim-out" className="sr-only">
            Resultado en {horizonLabel}
          </h2>
          <p className="text-sm text-muted-foreground">
            Recuperando {share} % del exceso, se ganarían como máximo en{" "}
            {horizonLabel}:
          </p>
          <div className="hero-number tabular-nums">
            {kt(withT).replace(/\s?kt$/, "")}
            <span className="ml-1.5 text-[0.55em] font-medium text-muted-foreground">
              kt
            </span>
          </div>
          <div className="tiles">
            <Tile k="Viajes adicionales" v={fmt0(withTrips)} />
            <Tile
              k="Sigue sin recuperarse"
              v={kt(lostWith)}
              d={`Sin intervención: ${kt(lostWithout)}.`}
            />
          </div>
        </section>
      </div>

      <ChartFrame
        as="h2"
        title="Tonelaje adicional acumulado"
        sub="Mismo porcentaje de recuperación cada mes; la referencia es «sin intervención» (cero)."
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
        <div className="grid max-w-[68ch] gap-2 text-sm text-muted-foreground">
          <p className="m-0">
            Es una extrapolación lineal bajo condiciones constantes, no una
            predicción: es lo máximo que se ganaría si todo lo demás se
            mantiene igual. La recuperación real depende de la seguridad, la
            disponibilidad de equipos y la capacidad de planta.
          </p>
          <p className="m-0">
            Cuenta: techo mensual ({fmt0(CEIL_TRIPS)} viajes y {kt(CEIL_T)},
            del periodo observado de {PERIOD_DAYS} días) × porcentaje
            recuperado × meses.
          </p>
        </div>
      </Disclosure>
    </div>
  );
}
