"""Closed vocabularies used by the read-only case metadata.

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
