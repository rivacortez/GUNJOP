/* "Propuesta de intervención · borrador": a protocol the user can copy and take to
   the people who must approve it. Parameters appear only where real numbers exist. */
import { RELEVO, baseline, data, dest, quality, shift, total } from "../data";
import { fmt0, fmt1, fmt2, kt, pct1 } from "../lib/format";
import type { CaseId } from "./cases";
import type { RoleId } from "./roles";

export interface Protocol {
  title: string;
  owner: RoleId;
  ownerLabel: string;
  objective: string;
  steps: string[];
  conditions: string[];
  /** Only the shift-change protocol has a numeric target slider. */
  slider?: boolean;
}

// Same KPI as every other screen: 06 h and 18 h cycles together (see data/index.ts).
export const RELEVO_REF_MIN = RELEVO.returnMin;
export const RELEVO_NORMAL_MIN = RELEVO.normalMin;
export const RELEVO_CEIL_TRIPS = shift.lost_cycles_month ?? 290;
export const RELEVO_CEIL_T = shift.lost_real_t_month ?? 68025;


/** Target minutes, computed in integer thousandths of a minute so the half-way
    case rounds up (25 % → 22.8 − 0.25 × 17.3 = 18.475 → 18.48), with no float tail. */
function targetMin(pct: number): number {
  const ref = Math.round(RELEVO_REF_MIN * 1000);
  const normal = Math.round(RELEVO_NORMAL_MIN * 1000);
  const k = Math.round(pct * 100); // whole percent from the slider
  const thousandths = ref - (k * (ref - normal)) / 100;
  return Math.round(thousandths / 10) / 100;
}

/** Target for a reduction of the excess time, 0–1. */
export function relevoTarget(pct: number) {
  return {
    targetMin: targetMin(pct),
    trips: RELEVO_CEIL_TRIPS * pct,
    tonnes: RELEVO_CEIL_T * pct,
  };
}

const oxi = dest("CHANCADORA_OXI");
const sul = dest("CHANCADORA_SUL");
const ca03 = data.telemetry_quality.find((t) => t.camion === "CA-03");
const ca13 = data.telemetry_quality.find((t) => t.camion === "CA-13");

export const PROTOCOLS: Record<CaseId, Protocol> = {
  relevo: {
    title: "Piloto de relevo sin consumir el retorno vacío",
    owner: "jefe_guardia",
    ownerLabel: "Jefe de guardia, con visto bueno de Seguridad",
    objective:
      "Reducir el exceso de tiempo del retorno vacío en los ciclos que empiezan a las 06 h y 18 h.",
    steps: [
      "Revisar con Seguridad el procedimiento actual de relevo y sus pasos obligatorios.",
      "Definir un punto y una secuencia de relevo que no alarguen el retorno vacío.",
      "Aplicarlo en una sola guardia durante el periodo de evaluación; la otra guardia sigue igual.",
      "Cargar los ciclos del periodo en Brecha y comparar con la línea base en las mismas condiciones.",
    ],
    conditions: [
      "Rutas y franjas horarias comparables con la línea base.",
      "Disponibilidad de equipos comparable.",
      "Procedimiento aprobado por Seguridad antes de empezar.",
      "Indicadores definidos antes de intervenir.",
    ],
    slider: true,
  },
  registro: {
    title:
      "Auditoría de ambas mediciones antes de elegir la referencia oficial",
    owner: "mantenimiento",
    ownerLabel: "Mantenimiento (pesaje) y Despacho / TI (regla de registro)",
    objective:
      "Saber cuánto se equivoca cada medición antes de decidir con cuál se reporta la producción.",
    steps: [
      "Pesar 2 o 3 volquetes en una balanza de plataforma y comparar con su balanza a bordo y con el registro de despacho.",
      "Auditar la regla con la que despacho calcula el tonelaje de cada viaje (¿estimación volumétrica, conteo de pases, ingreso manual?).",
      `Conciliar por origen y destino: las balanzas midieron ${kt(oxi?.gap_t)} más que el registro en Chancadora OXI y ${kt(sul?.gap_t)} en Chancadora SUL en el periodo.`,
      "Con los resultados, decidir qué fuente es la referencia oficial del reporte de producción.",
    ],
    conditions: [
      "Pesaje de control hecho con volquetes en operación normal (mismo material y ruta).",
      "Regla de despacho documentada por escrito antes de cambiarla.",
      "Los dos valores se reportan lado a lado mientras dura la auditoría.",
      "Indicadores definidos antes de intervenir: brecha registro–balanza sobre lo registrado.",
    ],
  },
  carga: {
    title: "Solicitud de validación técnica de los límites de carga",
    owner: "mantenimiento",
    ownerLabel: "Mantenimiento",
    objective:
      "Confirmar o descartar el posible exceso de carga antes de cambiar la práctica de carguío.",
    steps: [
      "Confirmar el modelo de volquete y su carga objetivo según la ficha técnica del fabricante.",
      "Verificar la calibración de la balanza a bordo (puede compartirse con el pesaje de la auditoría del caso 001).",
      `Revisar los ${fmt0(total.n_over_120)} viajes que superan en más de 20 % lo registrado y el ${pct1(total.pct_over_110)} de viajes sobre 110 %, recalculados con la carga objetivo confirmada.`,
      "Si el exceso se confirma, proponer un control de carga por material y por guardia.",
    ],
    conditions: [
      "Carga objetivo confirmada por escrito antes de evaluar.",
      "Rutas y mezcla de material comparables con la línea base.",
      "Indicadores definidos antes de intervenir: viajes sobre 120 % de la carga objetivo.",
    ],
  },
  telemetria: {
    title: "Orden de reparación de telemetría",
    owner: "mantenimiento",
    ownerLabel: "TI / telemetría y Mantenimiento",
    objective:
      "Que los seis volquetes transmitan completo y sin lecturas imposibles.",
    steps: [
      `Revisar la transmisión de CA-03 (${fmt1(ca03?.hours_in_gaps_over_5min)} h sin señal en el periodo).`,
      `Revisar el sensor de caudal y el contador de CA-13 (${fmt0(ca13?.negative_flow)} lecturas de caudal negativas y ${fmt0(ca13?.counter_decreases)} retrocesos del contador).`,
      "Activar la cota (altitud) en CA-13 y CA-23.",
      "Unificar el código de volquete entre despacho y telemetría (CA01 frente a CA-01).",
    ],
    conditions: [
      "Medir con verify.py --db sobre un periodo completo después de la reparación.",
      `Indicador definido antes: horas sin señal del volquete más ciego (hoy ${fmt1(baseline.overall.telemetry_gap_hours_worst_truck)} h).`,
    ],
  },
  higiene: {
    title: "Reglas de validación en el ingreso de despacho",
    owner: "planificador",
    ownerLabel: "Planeamiento, con Despacho / TI",
    objective: "Que ningún viaje se cierre con datos faltantes o imposibles.",
    steps: [
      `No permitir cerrar un viaje sin tonelaje registrado (${fmt0(quality.cycles_without_register_t)} casos en el periodo).`,
      `Marcar los viajes sin peso medido (${fmt0(quality.cycles_without_real_t)}) o con peso cero (${fmt0(quality.cycles_real_t_zero)}) para revisión.`,
      `Exigir el frente de carguío (${fmt0(quality.cycles_without_frente)} viajes sin frente) y unificar los nombres de frente escritos de dos formas.`,
      "Revisar cada semana los viajes rechazados por las reglas.",
    ],
    conditions: [
      "Reglas documentadas antes de activarlas.",
      "Indicador definido antes: ciclos con datos incompletos por periodo.",
    ],
  },
};

export function protocolText(caseId: CaseId, pct?: number): string {
  const p = PROTOCOLS[caseId];
  const lines = [
    `PROPUESTA DE INTERVENCIÓN · BORRADOR`,
    p.title,
    "",
    `Responsable sugerido: ${p.ownerLabel}`,
    `Objetivo: ${p.objective}`,
  ];
  if (p.slider && pct != null) {
    const t = relevoTarget(pct);
    lines.push(
      "",
      `Objetivo de reducción del exceso de tiempo: ${fmt0(pct * 100)} %`,
      `Retorno durante el relevo (06 h y 18 h): ${fmt1(RELEVO_REF_MIN)} min (06 h: ${fmt1(RELEVO.h06Min)} · 18 h: ${fmt1(RELEVO.h18Min)}) · retorno habitual: ${fmt1(RELEVO_NORMAL_MIN)} min`,
      `Retorno objetivo: ${fmt2(t.targetMin)} min`,
      `Oportunidad teórica: ${fmt0(t.trips)} viajes y ${kt(t.tonnes)} por mes`,
    );
  }
  lines.push(
    "",
    "Pasos:",
    ...p.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    "Condiciones para evaluar:",
    ...p.conditions.map((c) => `- ${c}`),
  );
  lines.push(
    "",
    "Escenario teórico, sujeto a validación operacional.",
    "Preparado con Brecha · datos históricos agregados.",
  );
  return lines.join("\n");
}
