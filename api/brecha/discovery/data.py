"""Analysis input: prepared cycle rows plus telemetry aggregates. Aggregates only downstream."""

import hashlib
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any

from ..analytics import verifier
from ..analytics.common import Row, minutes
from .stats import ClusterBootstrap

DAYS = ("lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo")
MAX_CYCLE_MIN = 360.0  # a cycle longer than 6 h is not a haul cycle
MAX_PAYLOAD_T = 400.0  # well above any haul-truck payload: a scale reading above is impossible
ISSUES = (
    "sin_registro",
    "sin_medido",
    "medido_cero",
    "sin_frente",
    "frente_variante",
    "tiempos_imposibles",
    "valor_imposible",
)


def _norm_frente(f: str) -> str:
    return f.strip().upper().replace("_", "-").replace(" ", "-")


def _bad_time(r: Row) -> bool:
    seq: list[datetime] = [
        r[k]
        for k in ("llega_carguio", "sale_cargado", "llega_descarga", "sale_vacio", "fin")
        if r.get(k) is not None
    ]
    if any(b < a for a, b in zip(seq, seq[1:], strict=False)):
        return True
    return bool(seq) and minutes(seq[0], seq[-1]) > MAX_CYCLE_MIN


def _issues(r: Row, variants: set[str]) -> set[str]:
    out: set[str] = set()
    if r["reg"] is None:
        out.add("sin_registro")
    if r["real"] is None:
        out.add("sin_medido")
    if r["real"] == 0:
        out.add("medido_cero")
    if not r["frente"].strip():
        out.add("sin_frente")
    elif r["frente"] in variants:
        out.add("frente_variante")
    if r["bad_time"]:
        out.add("tiempos_imposibles")
    if (r["real"] is not None and (r["real"] < 0 or r["real"] > MAX_PAYLOAD_T)) or (
        r["reg"] is not None and r["reg"] <= 0
    ):
        out.add("valor_imposible")
    return out


def dim_label(dim: str, r: Row) -> str | None:
    """Segment of row `r` along `dim` (None = the row does not take part)."""
    if dim == "flota":
        return "flota"
    if dim == "origen":
        return r["origin"] or None
    if dim == "cargador":
        return r["loader"] or None
    if dim == "chancadora":
        return r["descarga"] if r["descarga"].startswith("CHANCADORA") else None
    if dim == "volquete":
        return r["truck"] or None
    if dim == "hora":
        return f"{r['start'].hour:02d}:00"
    if dim == "dia_semana":
        return str(DAYS[r["start"].weekday()])
    if dim == "clase_destino":
        return "mineral" if verifier.is_ore(r["descarga"]) else "desmonte"
    if dim == "ruta":
        return f"{r['origin']} > {verifier._dest_class(r['descarga'])}"
    return None


SEGMENT_DIMS = ("origen", "cargador", "chancadora", "volquete", "hora", "dia_semana")


@dataclass
class AnalysisData:
    rows: list[Row]
    quality: list[Row]
    raw_cycles: list[Row]
    features: dict[Any, Row]
    period_from: str
    period_to: str
    days: float
    boot: ClusterBootstrap
    midpoint: date
    version: str
    cache: dict[Any, Any] = field(default_factory=dict)

    @property
    def month_factor(self) -> float:
        return 30.0 / self.days

    def half(self, rows: list[Row], which: int) -> list[Row]:
        return [r for r in rows if (r["start"].date() >= self.midpoint) == bool(which)]

    def segments(self, dim: str) -> dict[str, list[Row]]:
        key = ("seg", dim)
        if key not in self.cache:
            out: dict[str, list[Row]] = {}
            for r in self.rows:
                lab = dim_label(dim, r)
                if lab is not None:
                    out.setdefault(lab, []).append(r)
            self.cache[key] = dict(sorted(out.items()))
        return self.cache[key]  # type: ignore[no-any-return]


def build_data(
    cycles: list[Row],
    quality: list[Row],
    features: dict[Any, Row] | None = None,
    period: tuple[str, str] | None = None,
) -> AnalysisData | None:
    kept: list[Row] = []
    rows: list[Row] = []
    for r in cycles:
        p = verifier.prepare([r])
        if not p:
            continue
        day = p[0]["start"].date().isoformat()
        if period and not (period[0] <= day <= period[1]):
            continue
        row = p[0]
        row["loader"] = r.get("pala") or ""
        row["bad_time"] = _bad_time(r)
        rows.append(row)
        kept.append(r)
    if not rows:
        return None
    norm: dict[str, set[str]] = {}
    for r in rows:
        if r["frente"].strip():
            norm.setdefault(_norm_frente(r["frente"]), set()).add(r["frente"])
    variants = {f for v in norm.values() if len(v) > 1 for f in v}
    for r in rows:
        r["issues"] = _issues(r, variants)
    first = min(r["start"] for r in rows)
    last = max(r["start"] for r in rows)
    days = max(1.0, (last - first).total_seconds() / 86400)
    mid = (first + (last - first) / 2).date()
    boot = ClusterBootstrap(rows)
    for r in rows:
        r["k"] = boot.index(r)
    version = hashlib.sha256(
        f"{first.date()}|{last.date()}|{len(rows)}|{len(quality)}|{len(features or {})}".encode()
    ).hexdigest()[:16]
    return AnalysisData(
        rows=rows,
        quality=quality,
        raw_cycles=kept,
        features=features or {},
        period_from=first.date().isoformat(),
        period_to=last.date().isoformat(),
        days=days,
        boot=boot,
        midpoint=mid,
        version=version,
    )


def cycle_min(r: Row) -> float | None:
    if r["fin"] is None or r["fin"] <= r["start"]:
        return None
    m = float(minutes(r["start"], r["fin"]))
    return m if m <= MAX_CYCLE_MIN else None


def return_min(r: Row) -> float | None:
    m = float(minutes(r["sale_vacio"], r["fin"]))
    return m if 0 < m <= MAX_CYCLE_MIN else None


def both(r: Row) -> bool:
    return bool(r["reg"] is not None and r["real"] is not None and r["reg"] > 0)


def parse_day(s: str) -> datetime:
    return datetime.fromisoformat(s)
