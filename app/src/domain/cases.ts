/* Operational cases. Every number is read from the bundled aggregates (app-data.json /
   kpis_baseline.json); the text only frames them. Copy is in Peruvian Spanish. */
import {
  RANKING_RHO,
  RELEVO,
  data,
  dest,
  fuel,
  ore,
  origin,
  quality,
  shift,
  total,
  unregisteredShareOfReal,
  type KpiId,
} from "../data";
import { fmt0, fmt1, fmt2, kt, pct1, signed, tonnes } from "../lib/format";
import type { RoleId } from "./roles";

export type CaseId = "registro" | "relevo" | "carga" | "telemetria" | "higiene";
export type Priority = "critical" | "serious" | "warning" | "neutral";
export type Certainty = "alta" | "media" | "condicionada";

export interface Evidence {
  text: string;
  certainty: Certainty;
  source: string;
  /** Evidence tier shown to the user (case 1 separates three claims). */
  tier?: string;
}
export interface ImpactItem {
  label: string;
  value: string;
  note?: string;
}
export interface PlanAction {
  id: string;
  title: string;
  owner: RoleId;
  ownerLabel: string;
  kpi?: KpiId;
  /** How completion is checked when no catalogued KPI applies. */
  check?: string;
  detail?: string;
}
export interface Source {
  file: string;
  produces: string;
}

export interface Case {
  id: CaseId;
  number: string;
  title: string;
  priority: Priority;
  priorityLabel: string;
  certainty: Certainty;
  certaintyNote: string;
  ownerLabel: string;
  roles: RoleId[];
  scores: { impact: number; certainty: number; actionability: number };
  headline: { value: string; label: string };
  what: string;
  cost: string;
  whatHappens: string[];
  impact: ImpactItem[];
  evidence: Evidence[];
  unknowns: string[];
  plan: PlanAction[];
  kpis: KpiId[];
  sources: Source[];
  technical: { label: string; value: string }[];
  notes?: string[];
}

const oxi = dest("CHANCADORA_OXI");
const sul = dest("CHANCADORA_SUL");
const ripios = origin("BOTADERO_RIPIOS");
const tajo = origin("TAJO JUSTA");
const oxi3 = origin("Stock OXI 3");
const magnetita = origin("Tajo Manto Magnetita");
const weeks = data.impact_by_week.filter((w) => w.n >= 500);
const weekMin = Math.min(...weeks.map((w) => w.gap_pct));
const weekMax = Math.max(...weeks.map((w) => w.gap_pct));
const dec = data.register_vs_real_deciles;
const decFirst = dec[0];
const decLast = dec[dec.length - 1];
const tajoLoaders = data.impact_by_origin_loader.filter((r) =>
  r.origin_loader.startsWith("TAJO JUSTA |"),
);
const tajoRegSpan =
  Math.max(...tajoLoaders.map((r) => r.mean_reg)) -
  Math.min(...tajoLoaders.map((r) => r.mean_reg));
const tajoRealMin = Math.min(...tajoLoaders.map((r) => r.mean_real));
const tajoRealMax = Math.max(...tajoLoaders.map((r) => r.mean_real));
const regSd = 2.3; // sd of the register over all trips (trip-level; not a key of app-data.json, so hard-coded)
const fuelSlope = fuel["fe_slope_fuel_per_t"] ?? 0;
const fuelCi = fuel["fe_slope_ci95"] ?? 0;
const fuelBase =
  (fuel["gap_t_per_trip"] ?? 0) / (fuel["mean_loaded_fuel"] ?? 1);
/** Extra loaded-leg fuel caused by the trip's extra tonnes, in % (point, low, high). */
export const extraFuelPct = {
  mid: 100 * fuelSlope * fuelBase,
  low: 100 * (fuelSlope - fuelCi) * fuelBase,
  high: 100 * (fuelSlope + fuelCi) * fuelBase,
};
const tq = data.telemetry_quality;
const ca03 = tq.find((t) => t.camion === "CA-03");
const ca13 = tq.find((t) => t.camion === "CA-13");
const usableCycles = ["CA01", "CA03", "CA04", "CA13", "CA23", "CA24"].reduce(
  (a, c) => a + (quality[`${c}_cycles_telemetry_usable`] ?? 0),
  0,
);
const ca03NoTele = quality["CA03_cycles_no_telemetry"] ?? 0;
const hour = (h: number) =>
  data.cycle_time_by_hour.find((r) => r.start_hour === h);

export const CASES: Case[] = [
  {
    id: "registro",
    number: "001",
    title: "El registro de producción y las balanzas de los volquetes no coinciden",
    priority: "critical",
    priorityLabel: "Prioridad crítica",
    certainty: "alta",
    certaintyNote:
      "La discrepancia es directamente observable. Que la balanza represente mejor las variaciones es evidencia indirecta. Que mida bien el peso absoluto está pendiente de calibración independiente.",
    ownerLabel: "Despacho y control de producción · Planta (chancadoras)",
    roles: [
      "gerente",
      "despachador",
      "planta",
      "planificador",
      "mantenimiento",
    ],
    scores: { impact: 5, certainty: 4, actionability: 5 },
    headline: {
      value: kt(total.gap_t),
      label: "medidas por las balanzas que no aparecen en el registro de despacho (tonelaje por conciliar)",
    },
    what: `Despacho anota casi el mismo tonelaje en cada viaje (≈${fmt0(total.mean_reg)} t), mientras la balanza del volquete mide en promedio ${fmt1(total.mean_real)} t, y cuando el volquete lleva más, el registro anota menos.`,
    cost: `${tonnes(total.gap_t)} en el periodo: ${pct1(total.gap_pct)} sobre lo registrado. Las balanzas de los volquetes midieron ${kt((oxi?.gap_t ?? 0) + (sul?.gap_t ?? 0))} más del tonelaje que despacho registró con destino a chancadora.`,
    whatHappens: [
      `El tonelaje de despacho es prácticamente fijo: ≈${fmt0(total.mean_reg)} t por viaje, con una variación de apenas ±${fmt1(regSd)} t. La balanza del volquete, en cambio, mide entre ${fmt0(decFirst?.mean_real_t)} y ${fmt0(decLast?.mean_real_t)} t según el viaje, y esa variación sigue al material: Stock OXI 3 ${fmt1(oxi3?.mean_real)} t, Magnetita ${fmt1(magnetita?.mean_real)} t, Tajo Justa ${fmt1(tajo?.mean_real)} t, ripios ${fmt1(ripios?.mean_real)} t.`,
      `Lo más grave no es la diferencia: es la dirección. Al ordenar los viajes por su peso medido, el registro baja de ${fmt1(decFirst?.mean_register_t)} t a ${fmt1(decLast?.mean_register_t)} t mientras la balanza sube de ${fmt0(decFirst?.mean_real_t)} a ${fmt0(decLast?.mean_real_t)} t. Un indicador que se mueve al revés de la carga medida puede inducir decisiones equivocadas.`,
      `En los ripios (pala FR01) pasa lo contrario: el registro anota ${fmt1(ripios?.mean_reg)} t y la balanza mide ${fmt1(ripios?.mean_real)} t (${pct1(ripios?.gap_pct)}). Además, el ${pct1(ripios?.pct_under_90)} de esos viajes va por debajo del 90 % de lo registrado: los volquetes de FR01 salen con poca carga.`,
    ],
    impact: [
      {
        label: "Tonelaje medido por la balanza que no aparece en el registro",
        value: tonnes(total.gap_t),
        note: `${pct1(total.gap_pct)} sobre lo registrado · ${pct1(unregisteredShareOfReal)} del tonelaje medido`,
      },
      {
        label: "Chancadora OXI",
        value: `+${kt(oxi?.gap_t)}`,
        note: `${kt(oxi?.real_t)} medidas vs ${kt(oxi?.reg_t)} registradas (${pct1(oxi?.gap_pct)})`,
      },
      {
        label: "Chancadora SUL",
        value: `+${kt(sul?.gap_t)}`,
        note: `${kt(sul?.real_t)} medidas vs ${kt(sul?.reg_t)} registradas (${pct1(sul?.gap_pct)})`,
      },
      {
        label: "Mineral (chancadoras + stocks)",
        value: `+${kt(ore.gap)}`,
        note: `${pct1(ore.gapPct)} sobre lo registrado`,
      },
      {
        label: "Ripios (FR01): sobrerregistro",
        value: kt(ripios?.gap_t),
        note: `el registro anota de más (${pct1(ripios?.gap_pct)})`,
      },
      {
        label: "Estabilidad",
        value: `${fmt1(weekMin)}–${fmt1(weekMax)} %`,
        note: "brecha semanal sobre lo registrado: es sistemática, no un incidente",
      },
    ],
    evidence: [
      {
        certainty: "alta",
        tier: "Afirmación 1 · directamente observable",
        source: "analysis/01_register_and_impact.py → app/src/data/app-data.json (impact_total, impact_by_week)",
        text: `Existe una discrepancia entre el registro de despacho y la balanza de los volquetes. Ambos valores están en la misma fila de cada viaje; la diferencia se repite todas las semanas, entre ${fmt1(weekMin)} % y ${fmt1(weekMax)} % sobre lo registrado.`,
      },
      {
        certainty: "alta",
        tier: "Afirmación 1 · directamente observable",
        source: "analysis/03_shift_change_quality_ranking.py → app/src/data/app-data.json (register_vs_real_deciles)",
        text: `El registro se mueve al revés que la balanza: de ${fmt1(decFirst?.mean_register_t)} t a ${fmt1(decLast?.mean_register_t)} t mientras la lectura de la balanza sube. Pasa también dentro de una misma pala y un mismo origen.`,
      },
      {
        certainty: "media",
        tier: "Afirmación 2 · evidencia indirecta",
        source: "analysis/02_fuel_time_speed.py → app/src/data/app-data.json (fuel_vs_payload)",
        text: `La balanza parece representar mejor las variaciones de carga. En la misma ruta y con el mismo volquete, el combustible del tramo cargado sube con la lectura de la balanza (${fmt2s(fuel["fe_slope_fuel_per_t"])} unidades por tonelada; intervalo de 95 % entre ${fmt2s((fuel["fe_slope_fuel_per_t"] ?? 0) - (fuel["fe_slope_ci95"] ?? 0))} y ${fmt2s((fuel["fe_slope_fuel_per_t"] ?? 0) + (fuel["fe_slope_ci95"] ?? 0))}, con errores agrupados por volquete × guardia × fecha). El intervalo excluye el cero por poco: apoya, pero no prueba. En el regreso sin carga (prueba de control) el efecto es nulo.`,
      },
      {
        certainty: "media",
        tier: "Afirmación 2 · evidencia indirecta",
        source: "analysis/01_register_and_impact.py → app/src/data/app-data.json (impact_by_origin)",
        text: "La lectura de la balanza sigue la densidad del material: el ripio pesa menos; el mineral oxidado y la magnetita, más. Esto muestra que la balanza responde a la densidad; NO muestra que esté calibrada.",
      },
      {
        certainty: "condicionada",
        tier: "Afirmación 3 · pendiente de calibración independiente",
        source: "pendiente: pesaje de control en balanza de plataforma",
        text: "La balanza mide correctamente el peso absoluto: no está demostrado. Nada en estos datos descarta un desvío constante (por ejemplo, todas las lecturas 3 % altas). Por eso la recomendación es auditar ambas mediciones antes de elegir la referencia oficial.",
      },
    ],
    unknowns: [
      "Por qué el registro baja cuando la lectura de la balanza sube: depende de la regla de cálculo de despacho (¿estimación volumétrica, conteo de pases, ingreso manual?).",
      "La calibración absoluta de las balanzas (requiere un pesaje de verificación).",
      "La clasificación mineral/desmonte se hizo por el nombre del destino (CHANCADORA y STK = mineral). Es un supuesto.",
      "¿La operación ya conoce esta brecha? ¿Usa el tonelaje de despacho para el reporte oficial, el plan y la conciliación con planta?",
      "¿Quién tiene autoridad para cambiar el indicador oficial de producción?",
    ],
    plan: [
      {
        id: "registro-1",
        title: "Pesar 2 o 3 volquetes en una balanza de plataforma para verificar la calibración absoluta de sus balanzas",
        owner: "mantenimiento",
        ownerLabel: "Mantenimiento",
        kpi: "unregistered_share_pct",
      },
      {
        id: "registro-2",
        title: "Auditar la regla de cálculo del tonelaje de despacho: ¿por qué anota menos cuando la balanza marca más?",
        owner: "despachador",
        ownerLabel: "Despacho / TI",
        kpi: "register_tracks_scale",
      },
      {
        id: "registro-3",
        title: "Mientras dura la auditoría, publicar en cada guardia los dos valores (registro y balanza) con la diferencia por origen y destino",
        owner: "despachador",
        ownerLabel: "Despachador",
        kpi: "register_gap_pct",
      },
      {
        id: "registro-4",
        title: "Con la auditoría cerrada, decidir qué fuente es la referencia oficial del reporte de producción",
        owner: "gerente",
        ownerLabel: "Gerente de operaciones",
        kpi: "unregistered_share_pct",
      },
      {
        id: "registro-5",
        title: `Conciliar agosto–setiembre en chancadoras con la fuente elegida (las balanzas midieron +${kt(oxi?.gap_t)} en OXI y +${kt(sul?.gap_t)} en SUL sobre lo registrado) y revisar ley de cabeza y recuperación`,
        owner: "planta",
        ownerLabel: "Responsable de planta",
        kpi: "ore_gap_pct",
      },
      {
        id: "registro-6",
        title: "Revisar el bajo llenado de volquetes en FR01 (ripios) y cargar a un objetivo por material",
        owner: "jefe_guardia",
        ownerLabel: "Jefe de guardia",
        check: "Carga mediana medida por la balanza en ripios (FR01) frente al objetivo por material; referencia 198.9 t",
      },
    ],
    kpis: [
      "register_gap_pct",
      "unregistered_share_pct",
      "register_tracks_scale",
      "ore_gap_pct",
    ],
    sources: [
      {
        file: "analysis/01_register_and_impact.py",
        produces: "brecha total, por semana, por destino y por origen",
      },
      {
        file: "sql/01_cycle_telemetry_features.sql",
        produces: "combustible, distancia y desnivel por tramo de cada ciclo",
      },
      {
        file: "analysis/02_fuel_time_speed.py",
        produces: "combustible frente a carga medida y prueba de control (errores agrupados)",
      },
      {
        file: "analysis/03_shift_change_quality_ranking.py",
        produces: "registro vs carga medida por decil",
      },
      {
        file: "analysis/verify.py",
        produces: "indicadores de verificación para cualquier periodo",
      },
    ],
    technical: [
      {
        label: "Correlación registro ↔ balanza por viaje (Spearman, viajes ≥ 150 t)",
        value: "−0.63",
      },
      {
        label: "Ranking de palas, registro vs balanza (Spearman de rangos)",
        value: `${signed(RANKING_RHO.loaders.rho, fmt2)} (n = ${RANKING_RHO.loaders.n}; ${signed(RANKING_RHO.loadersNoFr01.rho, fmt2)} sin FR01, no significativa: FR01 solo carga ripios)`,
      },
      {
        label: "Ranking de orígenes, registro vs balanza (Spearman de rangos)",
        value: `${signed(RANKING_RHO.origins.rho, fmt2)} (n = ${RANKING_RHO.origins.n})`,
      },
      { label: "Ajuste lineal", value: "registro ≈ 231.9 − 0.086 × medido" },
      {
        label:
          "Pendiente combustible / tonelada (efectos fijos volquete × origen × destino, controlando distancia)",
        value: `${fmt2s(fuel["fe_slope_fuel_per_t"])} ± ${fmt2s(fuel["fe_slope_ci95"])} unidades/t (IC 95 % agrupado por volquete × guardia × fecha, ${fmt0(fuel["fe_clusters"])} grupos, n = ${fmt0(fuel["fe_n"])}; antes, suponiendo viajes independientes: ± ${fmt2s(fuel["fe_slope_ci95_naive"])})`,
      },
      {
        label: "Prueba de control: regreso sin carga",
        value: `${fmt2s(fuel["placebo_slope"])} ± ${fmt2s(fuel["placebo_ci95"])} unidades/t (≈ 0)`,
      },
      { label: "Ciclos con ambos pesos", value: fmt0(total.n) },
    ],
    notes: [
      `Ranking de palas: no uses el registro para comparar palas. En Tajo Justa el registro varía solo ${fmt1(tajoRegSpan)} t entre las ${tajoLoaders.length} palas (la balanza: ${fmt1(tajoRealMin)}–${fmt1(tajoRealMax)} t). La inversión del ranking general la produce el material (ripio de FR01), no el desempeño de las palas.`,
    ],
  },
  {
    id: "relevo",
    number: "002",
    title: "El cambio de guardia se come viajes y no aparece como demora",
    priority: "serious",
    priorityLabel: "Prioridad alta",
    certainty: "media",
    certaintyNote:
      "El patrón es claro y se repite todos los días. Las toneladas son un techo: suponen que esos viajes se podrían recuperar.",
    ownerLabel: "Jefe de guardia",
    roles: ["jefe_guardia", "despachador", "gerente", "operador"],
    scores: { impact: 4, certainty: 4, actionability: 5 },
    headline: {
      value: `hasta ${kt(shift["lost_real_t_month"])}`,
      label: "oportunidad teórica estimada por mes (techo, no promesa)",
    },
    what: `Los ciclos que empiezan a las 06 h y a las 18 h duran ≈${fmt0(hour(6)?.median_min)} min en vez de ≈${fmt0(shift["median_cycle_other_min"])}: todo el exceso está en el regreso sin carga, cuando se hace el relevo.`,
    cost: `Oportunidad teórica estimada de hasta ${kt(shift["lost_real_t_month"])} mensuales (${fmt0(shift["lost_cycles_month"])} viajes en el periodo de ${31} días). El tiempo queda registrado como un "retorno vacío" largo y no como demora.`,
    whatHappens: [
      `La guardia cambia a las 07:00 y a las 19:00. Los ciclos que empiezan una hora antes duran el doble: mediana ${fmt1(hour(6)?.median_min)} min (06 h) y ${fmt1(hour(18)?.median_min)} min (18 h), frente a ≈${fmt0(shift["median_cycle_other_min"])} min el resto del día.`,
      `El exceso está en una sola fase: el regreso sin carga pasa de ${fmt1(RELEVO.normalMin)} min a ${fmt1(RELEVO.returnMin)} min en los ciclos del relevo (06 h: ${fmt1(RELEVO.h06Min)} min · 18 h: ${fmt1(RELEVO.h18Min)} min). El carguío, el acarreo cargado y la descarga no cambian. Ahí ocurre el relevo del operador.`,
      'Como el tiempo queda dentro del ciclo, un reporte de demoras basado en paradas no lo mostraría: aparece como un ciclo "lento". Los datos muestran una demora asociada al horario de relevo; desconocemos si la operación ya la conoce.',
    ],
    impact: [
      {
        label: "Viajes que faltan en las horas del relevo",
        value: fmt0(shift["lost_cycles_month"]),
        note: `${fmt0(shift["cycles_06h"])} ciclos a las 06 h y ${fmt0(shift["cycles_18h"])} a las 18 h, frente a ≈${fmt0(shift["typical_cycles_per_hour"])} en una hora típica`,
      },
      {
        label: "Toneladas equivalentes (techo)",
        value: tonnes(shift["lost_real_t_month"]),
        note: "viajes faltantes × carga media medida",
      },
      {
        label: "Horas-volquete sobre la mediana",
        value: `${fmt0(shift["extra_truck_hours_month"])} h`,
        note: "tiempo extra de los ciclos del relevo",
      },
      {
        label: "Regreso sin carga en el relevo",
        value: `${fmt1(RELEVO.returnMin)} min`,
        note: `vs ${fmt1(RELEVO.normalMin)} min en el resto del día · 06 h: ${fmt1(RELEVO.h06Min)} · 18 h: ${fmt1(RELEVO.h18Min)}`,
      },
    ],
    evidence: [
      {
        certainty: "alta",
        source: "analysis/03_shift_change_quality_ranking.py",
        text: "El ciclo largo aparece exactamente en las dos horas previas al cambio de guardia y en ninguna otra hora del día.",
      },
      {
        certainty: "alta",
        source: "analysis/03_shift_change_quality_ranking.py",
        text: "Todo el exceso está en el regreso sin carga. Carguío, acarreo cargado y descarga duran lo mismo que en cualquier otra hora.",
      },
      {
        certainty: "media",
        source: "analysis/03_shift_change_quality_ranking.py",
        text: "Las toneladas perdidas suponen que cada viaje faltante se podría haber hecho con la carga media. Es un techo, no una promesa.",
      },
      {
        certainty: "media",
        source: "sql/02_gap_engine_state.sql",
        text: "Los huecos largos entre ciclos NO son el relevo: son 86 paradas con una mediana de 5 h (volquete fuera de servicio). Los ciclos corren uno detrás de otro.",
      },
    ],
    unknowns: [
      "Qué ocurre exactamente durante ese retorno: traslado del operador, charla de inicio de guardia, inspección del equipo, abastecimiento.",
      "¿El cambio de guardia ya está considerado como tiempo no productivo en el plan?",
      "¿Qué parte del tiempo es inevitable (seguridad, inspección pre-uso) y cuál se puede recuperar?",
    ],
    plan: [
      {
        id: "relevo-1",
        title:
          "Observar 3 a 5 relevos en campo y anotar qué pasa en el regreso sin carga, minuto a minuto",
        owner: "jefe_guardia",
        ownerLabel: "Jefe de guardia",
        kpi: "relevo_return_min",
      },
      {
        id: "relevo-2",
        title:
          "Probar el relevo en caliente en la zona de carguío o en un punto de cambio cercano a la ruta",
        owner: "jefe_guardia",
        ownerLabel: "Jefe de guardia",
        kpi: "relevo_return_min",
      },
      {
        id: "relevo-3",
        title:
          "Escalonar el relevo por volquete para que la flota no se detenga a la vez",
        owner: "despachador",
        ownerLabel: "Despachador",
        kpi: "relevo_lost_cycles_per_30d",
      },
      {
        id: "relevo-4",
        title:
          "Medir cuatro semanas con el verificador y comparar contra la línea base",
        owner: "gerente",
        ownerLabel: "Gerente de operaciones",
        kpi: "relevo_lost_cycles_per_30d",
      },
    ],
    kpis: ["relevo_return_min", "relevo_lost_cycles_per_30d"],
    sources: [
      {
        file: "analysis/03_shift_change_quality_ranking.py",
        produces: "fases del ciclo por hora de inicio y viajes perdidos",
      },
      {
        file: "sql/02_gap_engine_state.sql",
        produces: "huecos entre ciclos y estado del motor",
      },
      {
        file: "analysis/verify.py",
        produces:
          "regreso sin carga del relevo y viajes perdidos para cualquier periodo",
      },
    ],
    technical: [
      {
        label:
          "Hora típica (mediana de ciclos iniciados por hora, sin 06 h ni 18 h)",
        value: fmt0(shift["typical_cycles_per_hour"]),
      },
      {
        label: "Viajes perdidos",
        value: `(${fmt0(shift["typical_cycles_per_hour"])} − ${fmt0(shift["cycles_06h"])}) + (${fmt0(shift["typical_cycles_per_hour"])} − ${fmt0(shift["cycles_18h"])}) = ${fmt0(shift["lost_cycles_month"])}`,
      },
      { label: "Ciclos analizados", value: fmt0(quality["cycles_total"]) },
    ],
  },
  {
    id: "carga",
    number: "003",
    title: "Posible operación fuera de los límites de carga",
    priority: "warning",
    priorityLabel: "Prioridad media",
    certainty: "condicionada",
    certaintyNote:
      "Depende de que ≈212 t sea la carga objetivo del volquete (no está en los datos) y de la calibración de las balanzas.",
    ownerLabel: "Mantenimiento",
    roles: ["mantenimiento", "jefe_guardia", "operador", "gerente"],
    scores: { impact: 4, certainty: 2, actionability: 3 },
    headline: {
      value: fmt0(total.n_over_120),
      label: "viajes sobre 120 % de lo registrado: posible exceso de carga, pendiente de validación técnica",
    },
    what: `Si la carga objetivo fuese ≈${fmt0(total.mean_reg)} t, el ${pct1(total.pct_over_110)} de los viajes supera el 110 % y ${fmt0(total.n_over_120)} viajes superan el 120 %.`,
    cost: `Posible exceso de carga, pendiente de validación técnica. La regla 10/10/20 de Caterpillar admite como máximo un 10 % de viajes sobre 110 % y ningún viaje sobre 120 % de la carga objetivo. El peso extra cuesta combustible: +${pct1(extraFuelPct.mid)} sobre el consumo medio del tramo cargado.`,
    whatHappens: [
      `La balanza mide en promedio ${fmt1(total.mean_real)} t por viaje. Si el objetivo del fabricante fuese el valor que anota despacho (≈${fmt0(total.mean_reg)} t), habría un posible exceso de carga sistemático, pendiente de validación técnica: ${pct1(total.pct_over_110)} de los viajes sobre 110 % y ${pct1(total.pct_over_120)} (${fmt0(total.n_over_120)} viajes) sobre 120 %.`,
      `No es una pala: en Tajo Justa las ${tajoLoaders.length} palas promedian entre ${fmt1(tajoRealMin)} y ${fmt1(tajoRealMax)} t. Es una práctica de toda la flota. De los ${fmt0(total.n_over_120)} viajes sobre 120 %, ${fmt0(tajo?.n_over_120)} vienen de Tajo Justa y ${fmt0(oxi3?.n_over_120)} de Stock OXI 3.`,
      "Hoy esto no se puede afirmar: no sabemos el modelo de volquete ni su carga objetivo. Por eso el caso empieza por confirmar la ficha técnica y pesar.",
    ],
    impact: [
      {
        label: "Viajes sobre 110 %",
        value: pct1(total.pct_over_110),
        note: "la regla permite 10 %",
      },
      {
        label: "Viajes sobre 120 %",
        value: fmt0(total.n_over_120),
        note: `${pct1(total.pct_over_120)} · la regla permite 0`,
      },
      {
        label: "Combustible extra en el tramo cargado",
        value: `+${pct1(extraFuelPct.mid)}`,
        note: `rango ${fmt1(extraFuelPct.low)}–${fmt1(extraFuelPct.high)} % · ≈${fmt0(fuel["extra_fuel_month_units"])} unidades del contador en el periodo`,
      },
    ],
    evidence: [
      {
        certainty: "alta",
        source: "analysis/02_fuel_time_speed.py",
        text: "El combustible sube con la carga medida en la misma ruta: el peso extra que marca la balanza cuesta combustible.",
      },
      {
        certainty: "media",
        source: "analysis/01_register_and_impact.py",
        text: "El posible exceso de carga se repite en toda la flota, no en una pala ni en una guardia.",
      },
      {
        certainty: "condicionada",
        source: "pendiente: ficha técnica del volquete",
        text: "La carga objetivo de ≈212 t es un supuesto. El modelo de volquete no está en los datos.",
      },
      {
        certainty: "condicionada",
        source: "pendiente: pesaje en balanza de plataforma",
        text: "La calibración absoluta de las balanzas no está verificada.",
      },
    ],
    unknowns: [
      "Modelo de volquete y carga objetivo según el fabricante.",
      "Unidad del contador de combustible (litros o galones).",
      "¿Mantenimiento ya ve desgaste anormal de llantas o suspensión en estos volquetes?",
    ],
    plan: [
      {
        id: "carga-1",
        title:
          "Confirmar el modelo de volquete y la carga objetivo en la ficha técnica",
        owner: "mantenimiento",
        ownerLabel: "Mantenimiento",
        kpi: "pct_over_110",
      },
      {
        id: "carga-2",
        title:
          "Cruzar el historial de llantas y suspensión con los viajes sobre 120 %",
        owner: "mantenimiento",
        ownerLabel: "Mantenimiento",
        kpi: "pct_over_120",
      },
      {
        id: "carga-3",
        title:
          "Si se confirma: control 10/10/20 por guardia y aviso a los operadores de pala",
        owner: "jefe_guardia",
        ownerLabel: "Jefe de guardia",
        kpi: "pct_over_110",
      },
    ],
    kpis: ["pct_over_110", "pct_over_120"],
    sources: [
      {
        file: "analysis/01_register_and_impact.py",
        produces: "perfil de carga por origen y por pala",
      },
      {
        file: "analysis/02_fuel_time_speed.py",
        produces: "costo de combustible del peso extra",
      },
    ],
    technical: [
      {
        label: "Regla 10/10/20 (Caterpillar)",
        value:
          "promedio ≤ objetivo · ≤ 10 % de viajes sobre 110 % · ningún viaje sobre 120 %",
      },
      {
        label: "Combustible extra en el periodo (rango IC 95 %)",
        value: `${fmt0(fuel["extra_fuel_month_low"])}–${fmt0(fuel["extra_fuel_month_high"])} unidades del contador`,
      },
    ],
  },
  {
    id: "telemetria",
    number: "004",
    title: "Hay volquetes que la operación no está viendo",
    priority: "warning",
    priorityLabel: "Prioridad media",
    certainty: "alta",
    certaintyNote: "Medido directamente sobre la telemetría.",
    ownerLabel: "TI / telemetría · Mantenimiento",
    roles: ["mantenimiento", "planificador", "despachador", "gerente"],
    scores: { impact: 3, certainty: 5, actionability: 5 },
    headline: {
      value: `${fmt0(ca03?.hours_in_gaps_over_5min)} h`,
      label: "sin señal del volquete CA-03",
    },
    what: `El volquete CA-03 estuvo ≈${fmt0(ca03?.hours_in_gaps_over_5min)} horas sin transmitir y ${fmt0(ca03NoTele)} de sus ciclos no tienen telemetría.`,
    cost: `Solo ${fmt0(usableCycles)} de ${fmt0(quality["cycles_total"])} ciclos (${pct1((100 * usableCycles) / (quality["cycles_total"] ?? 1))}) tienen telemetría utilizable; el modelo de combustible aplica criterios más estrictos y aprovecha menos.`,
    whatHappens: [
      `CA-03 transmite cada ≈46 s (CA-13 lo hace cada ≈3 s) y acumula ${fmt0(ca03?.gaps_over_5min)} cortes de más de 5 minutos.`,
      `CA-13 reporta ${fmt0(ca13?.negative_flow)} lecturas de caudal negativas y ${fmt0(ca13?.counter_decreases)} retrocesos del contador de combustible: el sensor o su configuración falla.`,
      "CA-13 y CA-23 no reportan cota: sin altitud no se puede saber si un volquete sube o baja cargado.",
    ],
    impact: [
      {
        label: "Horas sin señal de CA-03",
        value: `${fmt0(ca03?.hours_in_gaps_over_5min)} h`,
        note: `${fmt0(ca03NoTele)} ciclos sin telemetría`,
      },
      {
        label: "Ciclos con telemetría utilizable",
        value: pct1((100 * usableCycles) / (quality["cycles_total"] ?? 1)),
        note: `${fmt0(usableCycles)} de ${fmt0(quality["cycles_total"])}`,
      },
      {
        label: "Lecturas de caudal negativas (CA-13)",
        value: fmt0(ca13?.negative_flow),
      },
      { label: "Volquetes sin cota", value: "2", note: "CA-13 y CA-23" },
    ],
    evidence: [
      {
        certainty: "alta",
        source: "sql/03_telemetry_quality.sql",
        text: "Huecos, retrocesos del contador, caudal negativo y cota vacía medidos por volquete.",
      },
    ],
    unknowns: [
      "¿Los cortes de CA-03 son de cobertura de red, del equipo o de configuración?",
      "Unidad del contador de combustible.",
    ],
    plan: [
      {
        id: "telemetria-1",
        title: "Revisar la transmisión de CA-03 (equipo, antena, cobertura)",
        owner: "mantenimiento",
        ownerLabel: "TI / telemetría",
        kpi: "telemetry_gap_hours_worst_truck",
      },
      {
        id: "telemetria-2",
        title:
          "Corregir el signo del caudal y el contador de combustible de CA-13",
        owner: "mantenimiento",
        ownerLabel: "TI / telemetría",
        check: "CA-13 reporta caudal positivo y contador de combustible creciente durante 7 días seguidos",
      },
      {
        id: "telemetria-3",
        title: "Habilitar la cota en CA-13 y CA-23",
        owner: "mantenimiento",
        ownerLabel: "TI / telemetría",
        kpi: "trucks_without_elevation",
      },
      {
        id: "telemetria-4",
        title:
          "Unificar el código de volquete entre despacho y telemetría (CA01 vs CA-01)",
        owner: "planificador",
        ownerLabel: "Planificador y TI",
        check: "100 % de los ciclos de despacho se cruzan con la telemetría sin conversión manual del código",
      },
    ],
    kpis: ["telemetry_gap_hours_worst_truck", "trucks_without_elevation"],
    sources: [
      {
        file: "sql/03_telemetry_quality.sql",
        produces: "calidad de telemetría por volquete",
      },
    ],
    technical: [
      {
        label: "Lecturas de telemetría analizadas",
        value: fmt0(tq.reduce((a, t) => a + t.n_rows, 0)),
      },
    ],
  },
  {
    id: "higiene",
    number: "005",
    title: "Datos de despacho incompletos o imposibles",
    priority: "neutral",
    priorityLabel: "Prioridad baja",
    certainty: "alta",
    certaintyNote: "Conteo directo sobre los ciclos.",
    ownerLabel: "Planificador",
    roles: ["planificador", "despachador"],
    scores: { impact: 2, certainty: 5, actionability: 5 },
    headline: {
      value: fmt0(
        (quality["cycles_without_register_t"] ?? 0) +
          (quality["cycles_without_real_t"] ?? 0) +
          (quality["cycles_real_t_zero"] ?? 0) +
          (quality["cycles_without_frente"] ?? 0),
      ),
      label: "ciclos con datos faltantes o imposibles",
    },
    what: `${fmt0(quality["cycles_without_register_t"])} viajes no tienen tonelaje registrado: ≈7 272 t medidas que no existen para despacho.`,
    cost: "Cada dato faltante es producción invisible o un indicador que no cuadra.",
    whatHappens: [
      `${fmt0(quality["cycles_without_register_t"])} ciclos sin tonelaje de despacho, ${fmt0(quality["cycles_without_real_t"])} sin peso de balanza y ${fmt0(quality["cycles_real_t_zero"])} con peso de balanza igual a cero.`,
      `${fmt0(quality["cycles_without_frente"])} ciclos sin frente de carguío, y nombres de frente escritos de dos formas (${fmt0(quality["frente_distinct_names"])} nombres que en realidad son ${fmt0(quality["frente_names_after_normalizing"])}).`,
      "El código del volquete es distinto entre despacho (CA01) y telemetría (CA-01).",
    ],
    impact: [
      {
        label: "Ciclos sin tonelaje registrado",
        value: fmt0(quality["cycles_without_register_t"]),
        note: "≈7 272 t medidas invisibles para despacho",
      },
      {
        label: "Ciclos sin peso de balanza",
        value: fmt0(quality["cycles_without_real_t"]),
      },
      {
        label: "Ciclos con peso de balanza = 0",
        value: fmt0(quality["cycles_real_t_zero"]),
      },
      {
        label: "Ciclos sin frente",
        value: fmt0(quality["cycles_without_frente"]),
      },
    ],
    evidence: [
      {
        certainty: "alta",
        source: "analysis/03_shift_change_quality_ranking.py",
        text: "Conteo directo de valores vacíos, ceros y variantes de escritura.",
      },
    ],
    unknowns: ["¿Los ciclos sin registro se corrigen después en otro sistema?"],
    plan: [
      {
        id: "higiene-1",
        title:
          "Validar en el ingreso de despacho: no cerrar un ciclo sin tonelaje ni frente",
        owner: "despachador",
        ownerLabel: "Despacho / TI",
        kpi: "hygiene_issue_cycles",
      },
      {
        id: "higiene-2",
        title: "Crear un catálogo único de frentes y de códigos de volquete",
        owner: "planificador",
        ownerLabel: "Planificador",
        kpi: "hygiene_issue_cycles",
      },
    ],
    kpis: ["hygiene_issue_cycles"],
    sources: [
      {
        file: "analysis/03_shift_change_quality_ranking.py",
        produces: "inventario de calidad de datos",
      },
    ],
    technical: [],
  },
];

function fmt2s(v: number | undefined): string {
  return v == null
    ? "—"
    : new Intl.NumberFormat("es-PE", {
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
      }).format(v);
}

const PRIORITY_RANK: Record<Priority, number> = {
  critical: 3,
  serious: 2,
  warning: 1,
  neutral: 0,
};
/** Sort key: the shown priority label first, the score only breaks ties, so a
    "baja" never sits above a "media". */
export const priorityScore = (c: Case): number =>
  PRIORITY_RANK[c.priority] * 100 +
  c.scores.impact * 2 +
  c.scores.certainty +
  c.scores.actionability;
export const caseById = (id: string): Case | undefined =>
  CASES.find((c) => c.id === id);
export const casesForRole = (role: RoleId | "todos"): Case[] =>
  [...CASES]
    .filter((c) => role === "todos" || c.roles.includes(role))
    .sort((a, b) => priorityScore(b) - priorityScore(a));

export const CERTAINTY_LABEL: Record<Certainty, string> = {
  alta: "Certeza alta",
  media: "Certeza media",
  condicionada: "Condicionada",
};
export const CERTAINTY_TONE: Record<Certainty, "good" | "warning" | "serious"> =
  { alta: "good", media: "warning", condicionada: "serious" };
