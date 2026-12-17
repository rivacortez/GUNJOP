"""Closed vocabularies shared by schemas, models and the OpenAPI contract.

Enum VALUES are the Spanish strings the UI shows. Role and case ids reuse the
slugs the frontend already uses (`RoleId`, `CaseId`).
"""

from enum import StrEnum


class Role(StrEnum):
    GERENTE = "gerente"  # gerente de operaciones
    JEFE_GUARDIA = "jefe_guardia"  # jefe de guardia
    DESPACHADOR = "despachador"  # despachador
    PLANTA = "planta"  # responsable de planta
    MANTENIMIENTO = "mantenimiento"  # mantenimiento
    PLANIFICADOR = "planificador"  # planificador minero
    OPERADOR = "operador"  # operador de volquete


class CaseId(StrEnum):
    REGISTRO = "registro"  # (1) inconsistencia en el registro de produccion
    RELEVO = "relevo"  # (2) capacidad perdida en el cambio de guardia
    CARGA = "carga"  # (3) posible exceso de carga
    TELEMETRIA = "telemetria"  # (4) puntos ciegos de telemetria
    HIGIENE = "higiene"  # (5) higiene de datos


class Certainty(StrEnum):
    ALTA = "alta"
    MEDIA = "media"
    CONDICIONADA = "condicionada"


class DecisionStatus(StrEnum):
    PENDIENTE = "pendiente"
    APROBADA = "aprobada"
    DIFERIDA = "diferida"
    RECHAZADA = "rechazada"


class ActionState(StrEnum):
    PENDIENTE = "pendiente"
    EN_CURSO = "en curso"
    HECHO = "hecho"
    VERIFICADO = "verificado"


class ActionOrigin(StrEnum):
    SUGERIDA = "sugerida"
    MANUAL = "manual"


class Verdict(StrEnum):
    MEJORA = "mejora significativa"
    EMPEORAMIENTO = "empeoramiento significativo"
    SIN_DIFERENCIA = "sin diferencia significativa"
    DATOS_INSUFICIENTES = "datos insuficientes"
    NO_COMPARABLE = "condiciones no comparables"


class LearningOutcome(StrEnum):
    MANTENER = "mantener"
    MODIFICAR = "modificar"
    DESCARTAR = "descartar"


class Stage(StrEnum):
    """Stages of the closed loop (Descubrir ... Aprender)."""

    DESCUBRIMIENTO = "descubrimiento"
    DEMOSTRACION = "demostracion"
    DECISION = "decision"
    INTERVENCION = "intervencion"
    MEDICION = "medicion"
    APRENDIZAJE = "aprendizaje"


class KpiId(StrEnum):
    REGISTER_GAP_PCT = "register_gap_pct"
    UNREGISTERED_SHARE_PCT = "unregistered_share_pct"
    REGISTER_TRACKS_SCALE = "register_tracks_scale"
    ORE_GAP_PCT = "ore_gap_pct"
    RELEVO_RETURN_MIN = "relevo_return_min"
    RELEVO_LOST_CYCLES_PER_30D = "relevo_lost_cycles_per_30d"
    PCT_OVER_110 = "pct_over_110"
    PCT_OVER_120 = "pct_over_120"
    TELEMETRY_GAP_HOURS_WORST_TRUCK = "telemetry_gap_hours_worst_truck"
    TRUCKS_WITHOUT_ELEVATION = "trucks_without_elevation"
    HYGIENE_ISSUE_CYCLES = "hygiene_issue_cycles"
