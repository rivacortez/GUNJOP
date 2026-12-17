"""Shared row types and small numeric helpers."""

from collections.abc import Iterable
from datetime import datetime, timedelta
from typing import Any

Row = dict[str, Any]

# Cycle rows (one per haul cycle). Operator names are never part of a cycle row:
# the source query only exposes the boolean `has_operador`.
CYCLE_COLUMNS = (
    "ciclo_id",
    "camion",
    "turno",
    "pala",
    "carguio",
    "frente",
    "descarga",
    "toneladas",
    "toneladas_reales",
    "llega_carguio",
    "sale_cargado",
    "llega_descarga",
    "sale_vacio",
    "fin",
    "has_operador",
)

# Per-cycle telemetry features (server-side aggregates, never raw samples).
FEATURE_COLUMNS = (
    "ciclo_id",
    "n_lleno",
    "fuel_lleno",
    "dz_lleno",
    "dist_lleno",
    "vmax_lleno",
    "n_vacio",
    "fuel_vacio",
    "dz_vacio",
    "dist_vacio",
    "vmax_vacio",
)


def num(v: Any) -> float | None:
    """float(v) or None (None, '', NaN-like text and non numbers give None)."""
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def fsum_seq(xs: Iterable[float]) -> float:
    """Left-to-right float sum, like JavaScript's reduce. Python 3.12's sum() compensates
    rounding, which would make the browser and the reference script differ in the last digit."""
    s = 0.0
    for x in xs:
        s += x
    return s


def mean_seq(xs: Iterable[float]) -> float:
    ys = list(xs)
    return fsum_seq(ys) / len(ys)


def minutes(a: datetime, b: datetime) -> float:
    """b - a in minutes, computed like the browser: integer microseconds / 60e6."""
    return ((b - a) // timedelta(microseconds=1)) / 60e6
