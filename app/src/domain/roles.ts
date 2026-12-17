export type RoleId =
  | "gerente"
  | "jefe_guardia"
  | "despachador"
  | "planta"
  | "mantenimiento"
  | "planificador"
  | "operador";

export interface Role {
  id: RoleId;
  name: string;
  short: string;
  /** What this person needs to know, in their own words. */
  question: string;
}

export const ROLES: Role[] = [
  {
    id: "gerente",
    name: "Gerente de operaciones",
    short: "Gerencia",
    question:
      "¿Dónde debo intervenir?",
  },
  {
    id: "jefe_guardia",
    name: "Jefe de guardia",
    short: "Jefe de guardia",
    question: "¿Qué corrijo en mi guardia?",
  },
  {
    id: "despachador",
    name: "Despachador",
    short: "Despacho",
    question: "¿Qué registro debo corregir y qué debo vigilar?",
  },
  {
    id: "planta",
    name: "Responsable de planta",
    short: "Planta",
    question: "¿Cuánto mineral llega a chancadora según cada medición?",
  },
  {
    id: "mantenimiento",
    name: "Mantenimiento",
    short: "Mantenimiento",
    question:
      "¿Estamos cargando por encima de lo permitido?",
  },
  {
    id: "planificador",
    name: "Planificador minero",
    short: "Planeamiento",
    question: "¿Puedo planificar con estos datos?",
  },
  {
    id: "operador",
    name: "Operador de volquete",
    short: "Operador",
    question: "¿Qué depende de mí en cada viaje?",
  },
];

export const roleById = (id: RoleId): Role =>
  ROLES.find((r) => r.id === id) ?? (ROLES[0] as Role);
