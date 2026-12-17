/* The unit of Brecha is a pending DECISION, not a chart or a module.
   Design principle: "Brecha no debe exigir que el usuario se convierta en analista
   de datos para mejorar su operación." Statistics are backing, never the product:
   every decision answers six plain-language questions, and the evidence sits one
   click below. */
import {
  baseline,
  catalogue,
  data,
  dest,
  RELEVO,
  RELEVO_DEFAULT_PCT,
  quality,
  shift,
  total,
  unregisteredShareOfReal,
  type KpiId,
} from "../data";
import { fmt0, fmt1, fmt2, kt, pct1 } from "../lib/format";
import type { SourceKey } from "../lib/sources";
import { CASES, extraFuelPct, type CaseId } from "./cases";
import type { RoleId } from "./roles";

export interface Decision {
  caseId: CaseId;
  question: string;
  recommendation: string;
  recommendationDetail: string;
  /** The six questions every decision must answer, in plain language. */
  answers: {
    saber: string;
    importa: string;
    comoSabemos: string;
    hacer: string;
    beneficio: string;
    funciono: string;
  };
  /** Main KPI used to close the loop. */
  kpi: KpiId;
}

export const SIX_QUESTIONS: { key: keyof Decision["answers"]; q: string }[] = [
  { key: "saber", q: "¿Qué debería saber?" },
  { key: "importa", q: "¿Por qué debería importarme?" },
  { key: "comoSabemos", q: "¿Cómo sabemos que está pasando?" },
  { key: "hacer", q: "¿Qué puedo hacer?" },
  { key: "beneficio", q: "¿Qué beneficio podría obtener?" },
  { key: "funciono", q: "¿Cómo sabré si funcionó?" },
];

const oxi = dest("CHANCADORA_OXI");
const sul = dest("CHANCADORA_SUL");
const crusherGap = (oxi?.gap_t ?? 0) + (sul?.gap_t ?? 0);
const crusherReg = (oxi?.reg_t ?? 0) + (sul?.reg_t ?? 0);
const usable = ["CA01", "CA03", "CA04", "CA13", "CA23", "CA24"].reduce(
  (a, t) => a + (quality[`${t}_cycles_telemetry_usable`] ?? 0),
  0,
);
const ca03 = data.telemetry_quality.find((t) => t.camion === "CA-03");
const hygiene = baseline.overall.hygiene_issue_cycles ?? 0;
const target = (k: KpiId) =>
  `${catalogue[k].direction === "max" ? "≤" : "≥"} ${k === "relevo_return_min" ? fmt2(catalogue[k].target) : fmt1(catalogue[k].target)}`;

export const DECISIONS: Decision[] = [
  {
    caseId: "registro",
    question: "¿Podemos confiar en el reporte de producción?",
    recommendation: "Autorizar una auditoría de ambas mediciones antes de elegir la referencia oficial",
    recommendationDetail:
      "Primero verificar las dos mediciones: pesaje de control de 2 o 3 volquetes en balanza de plataforma y auditoría de la regla con la que despacho calcula el tonelaje. Después, decidir qué fuente es la referencia del reporte de producción.",
    answers: {
      saber: `El registro de despacho no coincide con lo que pesan las balanzas de los volquetes: ${kt(total.gap_t)} medidas en el periodo no aparecen en el registro (${pct1(unregisteredShareOfReal)} del tonelaje medido).`,
      importa: `Producción, metas y conciliación de planta se calculan con ese registro. Las balanzas midieron ${kt(crusherGap)} más del tonelaje que despacho registró con destino a chancadora (${pct1((100 * crusherGap) / crusherReg)} sobre lo registrado).`,
      comoSabemos:
        "La discrepancia se ve directamente: los dos valores están en la misma fila de cada viaje y se repite todas las semanas. Que la balanza represente mejor las variaciones es evidencia indirecta (combustible y densidad del material). Que mida bien el peso absoluto aún no está comprobado.",
      hacer:
        "Aprobar la auditoría de ambas mediciones; mientras dura, reportar los dos valores lado a lado. La referencia oficial se elige con la auditoría cerrada.",
      beneficio:
        "Un reporte de producción respaldado por una medición verificada, y metas y rankings que no se muevan al revés de la carga.",
      funciono: `La brecha entre registro y balanza baja a ${target("register_gap_pct")} % sobre lo registrado, comparando las mismas rutas antes y después.`,
    },
    kpi: "register_gap_pct",
  },
  {
    caseId: "relevo",
    question: "¿Debemos modificar el proceso de relevo?",
    recommendation:
      "Autorizar un piloto controlado, sujeto a validación de seguridad",
    recommendationDetail:
      "Probar en una guardia un relevo que no consuma el regreso sin carga (por ejemplo, relevo en punto fijo cercano a la pala), con revisión previa de seguridad.",
    answers: {
      saber: `Los datos muestran una demora asociada al horario de relevo; desconocemos si la operación ya la conoce. Los ciclos que empiezan a las 06 h y 18 h tienen un regreso sin carga de ${fmt1(baseline.overall.relevo_return_min)} min, frente a ${fmt1(baseline.overall.normal_return_min)} min el resto del día.`,
      importa: `Ese tiempo no aparece como demora: queda dentro del ciclo. Oportunidad teórica estimada de hasta ${kt(shift.lost_real_t_month)} mensuales.`,
      comoSabemos:
        "Todos los días, a las mismas dos horas, solo se alarga el regreso sin carga; carguío, acarreo y descarga no cambian.",
      hacer:
        "Aprobar un piloto acotado, con validación de seguridad, y medirlo contra el mismo horario y las mismas rutas.",
      beneficio: `Recuperar parte de ${fmt0(shift.lost_cycles_month)} viajes y ${fmt0(shift.extra_truck_hours_month)} horas-volquete por mes. Es un techo, no una promesa.`,
      funciono: `El regreso sin carga en el relevo baja a ${target("relevo_return_min")} min, el objetivo de la propuesta con una reducción de ${RELEVO_DEFAULT_PCT} % de la demora (misma franja horaria y mismas rutas).`,
    },
    kpi: "relevo_return_min",
  },
  {
    caseId: "carga",
    question: "¿Estamos respetando los límites de carga?",
    recommendation: "Solicitar validación técnica a mantenimiento",
    recommendationDetail:
      "Confirmar el modelo de volquete y su carga objetivo, y contrastar la calibración de la balanza antes de cambiar la práctica de carguío.",
    answers: {
      saber: `Si la carga objetivo fuese ≈${fmt0(total.mean_reg)} t, ${pct1(total.pct_over_110)} de los viajes la superaría en más de 10 %. Posible exceso de carga, pendiente de validación técnica.`,
      importa: `Cargar de más desgasta llantas y bastidor, y cuesta combustible: +${pct1(extraFuelPct.mid)} sobre el consumo medio del tramo cargado.`,
      comoSabemos:
        "El peso medido por viaje es alto en toda la flota, no en una pala ni en una guardia. Lo que falta saber es la carga objetivo real del volquete.",
      hacer:
        "Pedir a mantenimiento la ficha técnica y un pesaje de control; recién después ajustar la carga por material.",
      beneficio:
        "Proteger equipos y combustible si el exceso se confirma, o descartar el riesgo con evidencia.",
      funciono: `Viajes sobre 120 % de la carga objetivo: ${target("pct_over_120")} % de los viajes, en las mismas rutas.`,
    },
    kpi: "pct_over_120",
  },
  {
    caseId: "telemetria",
    question: "¿Estamos viendo a toda la flota?",
    recommendation:
      "Encargar la reparación de la telemetría de CA-03, CA-13 y CA-23",
    recommendationDetail:
      "Transmisión de CA-03, sensor de caudal y contador de CA-13, cota de CA-13 y CA-23, y un mismo código de volquete en todos los sistemas.",
    answers: {
      saber: `CA-03 estuvo ${fmt0(ca03?.hours_in_gaps_over_5min)} horas sin transmitir y dos volquetes no reportan altitud.`,
      importa: `Solo ${fmt0(usable)} de ${fmt0(quality.cycles_total)} ciclos (${pct1((100 * usable) / (quality.cycles_total ?? 1))} de los ciclos) tienen telemetría utilizable; el modelo de combustible aplica criterios más estrictos y aprovecha menos. Lo que no se ve no se puede gestionar.`,
      comoSabemos:
        "Contamos los huecos de señal y las lecturas imposibles directamente en la telemetría de cada volquete.",
      hacer:
        "Encargar a TI y mantenimiento la reparación, con fecha y responsable.",
      beneficio:
        "Ver a los seis volquetes y poder medir combustible por ruta en todos los ciclos.",
      funciono: `Ningún volquete pasa de ${target("telemetry_gap_hours_worst_truck")} h sin señal en el periodo y todos reportan cota (requiere telemetría: verify.py --db).`,
    },
    kpi: "telemetry_gap_hours_worst_truck",
  },
  {
    caseId: "higiene",
    question: "¿Los datos de despacho están completos para planificar?",
    recommendation:
      "Aprobar validaciones obligatorias en el ingreso de despacho",
    recommendationDetail:
      "No permitir cerrar un viaje sin tonelaje registrado, sin peso medido válido o sin frente, y unificar los nombres de frente.",
    answers: {
      saber: `${fmt0(hygiene)} ciclos tienen datos faltantes o imposibles (sin tonelaje, peso cero o sin frente).`,
      importa:
        "Cada dato faltante es producción que no existe para despacho o un indicador que no cuadra.",
      comoSabemos:
        "Conteo directo sobre los ciclos del periodo, con las mismas reglas que usa el verificador.",
      hacer:
        "Aprobar las validaciones de ingreso y una revisión semanal de los ciclos rechazados.",
      beneficio: "Indicadores que cuadran desde el origen, sin depurar a mano.",
      funciono: `Ciclos con datos incompletos: ${target("hygiene_issue_cycles")} en el periodo.`,
    },
    kpi: "hygiene_issue_cycles",
  },
];

export const decisionFor = (id: CaseId): Decision =>
  DECISIONS.find((d) => d.caseId === id) ?? (DECISIONS[0] as Decision);
export const caseOrder = CASES.map((c) => c.id);

/* ---------- role homes: each role gets its own screen, understandable with no
   training: a title, the 1–2 numbers that matter, why it matters, what to do, how
   they will know it worked, and their next recommended action. ---------- */
export interface RoleNumber {
  label: string;
  value: number;
  display: string;
  src: SourceKey[];
}
export interface RoleHome {
  title: string;
  numbers: RoleNumber[];
  /** Draw the numbers as a two-bar comparison (same unit). */
  bars: boolean;
  numbersNote?: string;
  why: string;
  todo: string;
  howKnow: string;
  primary: CaseId;
  focus: CaseId[];
  src: SourceKey[];
}
const pOther = data.shift_change_phases.find((x) => x.group === "other");
const relevoNumbers: RoleNumber[] = [
  { label: "Retorno habitual", value: pOther?.median_return_empty ?? 0, display: `${fmt1(pOther?.median_return_empty)} min`, src: ["shift"] },
  { label: "Retorno durante el relevo", value: RELEVO.returnMin, display: `${fmt1(RELEVO.returnMin)} min`, src: ["baseline", "shift"] },
];
const relevoNote = `Mediana del regreso sin carga; el relevo incluye los ciclos que empiezan a las 06 h y a las 18 h. 06 h: ${fmt1(RELEVO.h06Min)} min · 18 h: ${fmt1(RELEVO.h18Min)} min.`;
const oppText = `Oportunidad teórica de recuperar hasta ${fmt0(shift.lost_cycles_month)} viajes mensuales, aproximadamente ${fmt0(Math.round((shift.lost_real_t_month ?? 0) / 1000) * 1000)} t transportadas.`;

export const ROLE_HOME: Record<RoleId, RoleHome> = {
  jefe_guardia: {
    title: "Existe una oportunidad de mejorar tu proceso de relevo.",
    numbers: relevoNumbers,
    bars: true,
    numbersNote: relevoNote,
    why: oppText,
    todo: "Revisar el procedimiento de relevo y evaluar un piloto autorizado que reduzca las demoras sin comprometer la seguridad.",
    howKnow: "Brecha comparará los nuevos ciclos con las condiciones operativas de referencia.",
    primary: "relevo",
    focus: ["relevo", "carga"],
    src: ["shift"],
  },
  gerente: {
    title: "Tu reporte de producción y las balanzas de los volquetes no coinciden.",
    numbers: [
      { label: "Registrado por despacho", value: total.reg_t, display: kt(total.reg_t), src: ["impact"] },
      { label: "Medido por las balanzas", value: total.real_t, display: kt(total.real_t), src: ["impact"] },
    ],
    bars: true,
    numbersNote: "Tonelaje del periodo de 31 días, viajes con ambos valores.",
    why: `${kt(total.gap_t)} por conciliar (${pct1(unregisteredShareOfReal)} del tonelaje medido). Producción, metas y conciliación de planta dependen de ese reporte. Además: ${oppText.charAt(0).toLowerCase()}${oppText.slice(1)}`,
    todo: "Autorizar una auditoría de ambas mediciones antes de elegir la referencia oficial, y decidir sobre el piloto de relevo.",
    howKnow: "Brecha comparará la diferencia registro–balanza de los nuevos ciclos con la línea base, en las mismas rutas y condiciones.",
    primary: "registro",
    focus: ["registro", "relevo", "carga"],
    src: ["impact", "shift"],
  },
  despachador: {
    title: "El tonelaje que se registra no sigue a la balanza del volquete.",
    numbers: [
      { label: "Registro por viaje (promedio)", value: total.mean_reg, display: `${fmt1(total.mean_reg)} t`, src: ["impact"] },
      { label: "Balanza por viaje (promedio)", value: total.mean_real, display: `${fmt1(total.mean_real)} t`, src: ["impact"] },
    ],
    bars: true,
    why: `${pct1(unregisteredShareOfReal)} del tonelaje medido no aparece en el registro, y el registro baja cuando la balanza sube: un ranking de palas hecho con el registro sale invertido.`,
    todo: "Reportar los dos valores lado a lado en cada guardia y documentar la regla de cálculo del tonelaje para la auditoría.",
    howKnow: "Brecha comparará la diferencia registro–balanza de los nuevos ciclos con la línea base, en las mismas rutas.",
    primary: "registro",
    focus: ["registro", "higiene", "relevo"],
    src: ["impact"],
  },
  planta: {
    title: "Las balanzas de los volquetes midieron más tonelaje del que despacho registró con destino a chancadora.",
    numbers: [
      { label: "Registrado a chancadoras", value: crusherReg, display: kt(crusherReg), src: ["dest"] },
      { label: "Medido por las balanzas", value: crusherReg + crusherGap, display: kt(crusherReg + crusherGap), src: ["dest"] },
    ],
    bars: true,
    numbersNote: `Chancadora OXI y SUL juntas. Diferencia: ${kt(crusherGap)} (${pct1((100 * crusherGap) / crusherReg)} sobre lo registrado).`,
    why: "La conciliación de ley de cabeza y recuperación usa el tonelaje registrado. Si la referencia cambia, el balance metalúrgico cambia.",
    todo: "Preparar la conciliación por origen y destino con ambas fuentes, lista para cuando la auditoría elija la referencia oficial.",
    howKnow: "Brecha comparará la diferencia en chancadoras de los nuevos ciclos con la línea base.",
    primary: "registro",
    focus: ["registro"],
    src: ["dest"],
  },
  mantenimiento: {
    title: "Existe un posible exceso de carga, pendiente de validación técnica.",
    numbers: [
      { label: "Carga registrada por viaje", value: total.mean_reg, display: `${fmt1(total.mean_reg)} t`, src: ["impact"] },
      { label: "Carga medida por la balanza", value: total.mean_real, display: `${fmt1(total.mean_real)} t`, src: ["impact"] },
    ],
    bars: true,
    numbersNote: `${fmt0(total.n_over_120)} viajes superan en más de 20 % lo registrado.`,
    why: `Si la carga objetivo fuese ≈${fmt0(total.mean_reg)} t, ${pct1(total.pct_over_110)} de los viajes la superaría en más de 10 %: más desgaste de llantas y bastidor, y +${pct1(extraFuelPct.mid)} sobre el consumo medio del tramo cargado.`,
    todo: "Confirmar el modelo de volquete y su carga objetivo, y hacer el pesaje de control de 2 o 3 volquetes.",
    howKnow: "Brecha medirá los viajes sobre 120 % de la carga objetivo en los nuevos ciclos, en las mismas rutas.",
    primary: "carga",
    focus: ["carga", "telemetria", "registro"],
    src: ["impact", "fuel"],
  },
  planificador: {
    title: "Parte de los datos con los que planificas está incompleta.",
    numbers: [
      { label: "Ciclos con datos incompletos", value: hygiene, display: fmt0(hygiene), src: ["quality", "baseline"] },
      { label: "Ciclos con telemetría utilizable", value: usable, display: `${fmt0(usable)} de ${fmt0(quality.cycles_total)}`, src: ["quality"] },
    ],
    bars: false,
    why: "Cada dato faltante es producción que no existe para despacho, y sin telemetría completa no se puede medir combustible por ruta.",
    todo: "Aprobar validaciones obligatorias en el ingreso de despacho y la reparación de la telemetría.",
    howKnow: "Brecha contará los ciclos incompletos de cada periodo nuevo con las mismas reglas.",
    primary: "higiene",
    focus: ["higiene", "registro", "telemetria"],
    src: ["quality"],
  },
  operador: {
    title: "Tu regreso sin carga se alarga cuando coincide con el relevo.",
    numbers: relevoNumbers,
    bars: true,
    numbersNote: relevoNote,
    why: "No depende de cómo manejas: depende de cómo está organizado el relevo. Mejorarlo reduce tiempo muerto en cada cambio de guardia.",
    todo: "Contarle a tu jefe de guardia qué pasos del relevo te demoran; el piloto necesita tu experiencia.",
    howKnow: "Brecha comparará los nuevos ciclos con las condiciones operativas de referencia.",
    primary: "relevo",
    focus: ["relevo", "carga"],
    src: ["shift"],
  },
};
