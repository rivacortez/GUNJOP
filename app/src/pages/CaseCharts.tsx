/* The one chart that carries each case's argument. */
import { ChartFrame, HBars, LineChart } from "../components/charts";
import { data, quality, shift } from "../data";
import type { CaseId } from "../domain/cases";
import { fmt0, fmt1 } from "../lib/format";

export function CaseChart({ id }: { id: CaseId }) {
  switch (id) {
    case "registro": {
      const d = data.register_vs_real_deciles;
      return (
        <ChartFrame
          title="Cuando la balanza marca más, el registro anota menos"
          src={["deciles"]}
          sub="Viajes agrupados en 10 grupos iguales según el peso medido por la balanza del volquete. Promedio de cada grupo, en toneladas. D1 es el grupo más liviano y D10 el más pesado."
          legend={[
            {
              label: "Medido por la balanza",
              color: "var(--series-1)",
              kind: "line",
            },
            {
              label: "Anotado por despacho (línea discontinua)",
              color: "var(--series-2)",
              kind: "line",
            },
          ]}
          table={{
            columns: [
              { label: "Grupo (decil)" },
              { label: "Viajes", numeric: true },
              { label: "Medido (t)", numeric: true },
              { label: "Registrado (t)", numeric: true },
            ],
            rows: d.map((r) => [
              `D${r.decile_of_real}`,
              fmt0(r.n),
              fmt1(r.mean_real_t),
              fmt1(r.mean_register_t),
            ]),
          }}
          note="El registro casi no se mueve (≈212 t) y, además, baja ligeramente cuando la lectura de la balanza sube."
        >
          <LineChart
            categories={d.map((r) => `D${r.decile_of_real}`)}
            series={[
              {
                name: "Medido",
                color: "var(--series-1)",
                values: d.map((r) => r.mean_real_t),
              },
              {
                name: "Registrado",
                color: "var(--series-2)",
                dashed: true,
                values: d.map((r) => r.mean_register_t),
              },
            ]}
            format={(v) => `${fmt0(v)} t`}
            ariaLabel="Peso medido y registrado por decil de peso medido"
          />
        </ChartFrame>
      );
    }
    case "relevo": {
      const d = data.cycle_time_by_hour;
      return (
        <ChartFrame
          title="Los ciclos que empiezan a las 06 h y 18 h duran el doble"
          src={["cycleHour", "shift"]}
          sub="Mediana del tiempo de ciclo según la hora en que empieza, en minutos. Eje horizontal: hora del día (0 a 23). Franjas sombreadas: cambio de guardia."
          legend={[
            {
              label: "Mediana del ciclo",
              color: "var(--series-1)",
              kind: "line",
            },
            { label: "Mediana del resto del día", kind: "ref" },
          ]}
          table={{
            columns: [
              { label: "Hora de inicio" },
              { label: "Ciclos", numeric: true },
              { label: "Mediana (min)", numeric: true },
            ],
            rows: d.map((r) => [
              `${String(r.start_hour).padStart(2, "0")} h`,
              fmt0(r.n),
              fmt1(r.median_min),
            ]),
          }}
        >
          <LineChart
            categories={d.map(
              (r) => `${String(r.start_hour).padStart(2, "0")}`,
            )}
            series={[
              {
                name: "Mediana",
                color: "var(--series-1)",
                values: d.map((r) => r.median_min),
              },
            ]}
            reference={{
              value: shift.median_cycle_other_min ?? 20,
              label: `resto del día ${fmt0(shift.median_cycle_other_min)} min`,
            }}
            highlight={[6, 18]}
            highlightLabel="cambio de guardia"
            format={(v) => `${fmt0(v)} min`}
            yMin={0}
            ariaLabel="Mediana del tiempo de ciclo por hora de inicio"
          />
        </ChartFrame>
      );
    }
    case "carga": {
      const d = [...data.impact_by_origin].sort(
        (a, b) => b.n_over_120 - a.n_over_120,
      );
      return (
        <ChartFrame
          title="¿De dónde salen los viajes sobre 120 %?"
          src={["origin"]}
          sub="Viajes cuyo peso medido supera en más de 20 % lo registrado, por origen. Condicionado a que ≈212 t sea la meta de carga."
          table={{
            columns: [
              { label: "Origen" },
              { label: "Viajes", numeric: true },
              { label: "Sobre 120 %", numeric: true },
              { label: "% del origen", numeric: true },
            ],
            rows: d.map((r) => [
              r.carguio,
              fmt0(r.n),
              fmt0(r.n_over_120),
              `${fmt1(r.pct_over_120)} %`,
            ]),
          }}
        >
          <HBars
            rows={d
              .filter((r) => r.n_over_120 > 0)
              .map((r) => ({
                label: r.carguio,
                values: [r.n_over_120],
                note: `${fmt1(r.pct_over_120)} % de sus ${fmt0(r.n)} viajes`,
              }))}
            series={[{ name: "Viajes sobre 120 %", color: "var(--series-1)" }]}
            format={fmt0}
            ariaLabel="Viajes sobre 120 por ciento por origen"
          />
        </ChartFrame>
      );
    }
    case "telemetria": {
      const d = [...data.telemetry_quality].sort(
        (a, b) => b.hours_in_gaps_over_5min - a.hours_in_gaps_over_5min,
      );
      return (
        <ChartFrame
          title="Horas sin señal por volquete"
          src={["telemetry"]}
          sub="Suma de los huecos de telemetría mayores a 5 minutos en el periodo. La línea de referencia marca la meta de 24 h; las barras que la superan están sobre la meta."
          table={{
            columns: [
              { label: "Volquete" },
              { label: "Horas sin señal", numeric: true },
              { label: "Lecturas de caudal negativas", numeric: true },
              { label: "Retrocesos del contador", numeric: true },
              { label: "Sin cota", numeric: true },
            ],
            rows: d.map((r) => [
              r.camion,
              fmt1(r.hours_in_gaps_over_5min),
              fmt0(r.negative_flow),
              fmt0(r.counter_decreases),
              r.null_elevation >= r.n_rows ? "sí" : "no",
            ]),
          }}
        >
          <HBars
            rows={d.map((r) => ({
              label: r.camion,
              values: [r.hours_in_gaps_over_5min],
            }))}
            series={[{ name: "Horas sin señal", color: "var(--series-1)" }]}
            format={(v) => `${fmt1(v)} h`}
            reference={{
              value: 24,
              label: "meta 24 h",
            }}
            ariaLabel="Horas sin señal de telemetría por volquete"
          />
        </ChartFrame>
      );
    }
    case "higiene": {
      const rows = [
        {
          label: "Sin tonelaje registrado",
          v: quality.cycles_without_register_t ?? 0,
        },
        { label: "Sin tonelaje medido", v: quality.cycles_without_real_t ?? 0 },
        { label: "Sin frente", v: quality.cycles_without_frente ?? 0 },
        { label: "Peso medido = 0", v: quality.cycles_real_t_zero ?? 0 },
      ];
      return (
        <ChartFrame
          title="Ciclos con datos incompletos"
          src={["quality"]}
          sub={`De ${fmt0(quality.cycles_total)} ciclos del periodo.`}
          table={{
            columns: [
              { label: "Problema" },
              { label: "Ciclos", numeric: true },
            ],
            rows: rows.map((r) => [r.label, fmt0(r.v)]),
          }}
        >
          <HBars
            rows={rows.map((r) => ({ label: r.label, values: [r.v] }))}
            series={[{ name: "Ciclos", color: "var(--series-1)" }]}
            format={fmt0}
            ariaLabel="Ciclos con datos incompletos por tipo de problema"
          />
        </ChartFrame>
      );
    }
  }
}
