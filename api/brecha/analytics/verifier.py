"""KPIs and the before/after verifier.

Faithful port of analysis/verify.py (the reference implementation, which mirrors
app/src/verify/*.ts): same definitions, filters, tolerances, seeded cluster bootstrap
(B=2000, seed 20261217, mulberry32) and the same five verdicts. Floats are summed
left to right (see `fsum_seq`) so the numbers match the browser.
"""

import collections
import math
import statistics as st
from collections.abc import Callable, Iterable
from datetime import datetime, timedelta
from typing import Any

from .common import Row, fsum_seq, mean_seq, minutes

SHIFT_HOURS = (6, 18)  # cycles that start in the hour before the shift flips (07:00 / 19:00)

# KPI catalogue: the single source of targets. direction: "max" = value must be <= target,
# "min" = value must be >= target. `requires` = data the KPI needs.
# relevo_return_min target: 22.8 - 0.25 * (22.8 - 5.5) = 18.475 -> 18.48 (one target
# shared with the app).
CATALOGUE: dict[str, dict[str, Any]] = {
    "register_gap_pct": {
        "case": "registro",
        "target": 2.0,
        "direction": "max",
        "unit": "%",
        "requires": "ciclos",
        "label": "Brecha del registro (% sobre lo registrado)",
    },
    "unregistered_share_pct": {
        "case": "registro",
        "target": 2.0,
        "direction": "max",
        "unit": "%",
        "requires": "ciclos",
        "label": "Tonelaje medido que no aparece en el registro (% del medido)",
    },
    "register_tracks_scale": {
        "case": "registro",
        "target": 0.9,
        "direction": "min",
        "unit": "r",
        "requires": "ciclos",
        "label": "El registro sigue a la balanza (correlación; 1 = la sigue)",
    },
    "ore_gap_pct": {
        "case": "registro",
        "target": 2.0,
        "direction": "max",
        "unit": "%",
        "requires": "ciclos",
        "label": "Mineral a chancadoras y stocks no registrado (% sobre lo registrado)",
    },
    "relevo_return_min": {
        "case": "relevo",
        "target": 18.48,
        "direction": "max",
        "unit": "min",
        "requires": "ciclos",
        "label": "Retorno vacío en los ciclos del relevo (mediana, min)",
    },
    "relevo_lost_cycles_per_30d": {
        "case": "relevo",
        "target": 140.0,
        "direction": "max",
        "unit": "viajes",
        "requires": "ciclos",
        "label": "Viajes perdidos en el relevo (por 30 días)",
    },
    "pct_over_110": {
        "case": "carga",
        "target": 10.0,
        "direction": "max",
        "unit": "%",
        "requires": "ciclos",
        "label": "Viajes sobre 110 % de la carga de referencia",
    },
    "pct_over_120": {
        "case": "carga",
        "target": 0.0,
        "direction": "max",
        "unit": "%",
        "requires": "ciclos",
        "label": "Viajes sobre 120 % de la carga de referencia",
    },
    "telemetry_gap_hours_worst_truck": {
        "case": "telemetria",
        "target": 24.0,
        "direction": "max",
        "unit": "h",
        "requires": "telemetria",
        "label": "Horas sin señal (huecos > 5 min) del volquete más ciego",
    },
    "trucks_without_elevation": {
        "case": "telemetria",
        "target": 0.0,
        "direction": "max",
        "unit": "volquetes",
        "requires": "telemetria",
        "label": "Volquetes que no reportan cota",
    },
    "hygiene_issue_cycles": {
        "case": "higiene",
        "target": 0.0,
        "direction": "max",
        "unit": "ciclos",
        "requires": "ciclos",
        "label": "Ciclos con datos faltantes o imposibles",
    },
}


def is_ore(dest: str) -> bool:
    return dest.startswith("CHANCADORA") or dest.startswith("STK")


def corr(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 3:
        return None
    mx, my = mean_seq(xs), mean_seq(ys)
    sxy = fsum_seq((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True))
    sxx = fsum_seq((x - mx) * (x - mx) for x in xs)
    syy = fsum_seq((y - my) * (y - my) for y in ys)
    return float(sxy / (sxx * syy) ** 0.5) if sxx and syy else None


def r1(v: float | None, nd: int = 2) -> float | None:
    return None if v is None else round(v, nd)


def prepare(cycles: Iterable[Row]) -> list[Row]:
    """Cycle rows (see common.CYCLE_COLUMNS) -> rows used by the KPIs and the verifier."""
    rows: list[Row] = []
    for r in cycles:
        start = r.get("llega_carguio")
        if start is None:
            continue
        rows.append(
            {
                "reg": r.get("toneladas"),
                "real": r.get("toneladas_reales"),
                "descarga": r.get("descarga") or "",
                "origin": r.get("carguio") or "",
                "crew": r.get("turno") or "",
                "truck": r.get("camion") or "",
                "frente": r.get("frente") or "",
                "start": start,
                "sale_vacio": r.get("sale_vacio") or start,
                "fin": r.get("fin") or start,
            }
        )
    return rows


def kpis(rows: list[Row]) -> Row:
    """KPIs for one set of prepared cycles. Mirrors app/src/verify/kpis.ts exactly."""
    n = len(rows)
    out: Row = {"n_cycles": n}
    if not n:
        return out
    both = [r for r in rows if r["reg"] is not None and r["real"] is not None]
    reg = fsum_seq(r["reg"] for r in both)
    real = fsum_seq(r["real"] for r in both)
    out["n_with_both"] = len(both)
    out["reg_t"] = r1(reg, 1)
    out["real_t"] = r1(real, 1)
    out["gap_t"] = r1(real - reg, 1)
    out["register_gap_pct"] = r1(100 * (real - reg) / reg) if reg else None
    out["unregistered_share_pct"] = r1(100 * (real - reg) / real) if real else None
    clean = [r for r in both if r["real"] >= 150]
    out["register_tracks_scale"] = r1(
        corr([r["reg"] for r in clean], [r["real"] for r in clean]), 3
    )
    ore = [r for r in both if is_ore(r["descarga"])]
    ore_reg = fsum_seq(r["reg"] for r in ore)
    ore_real = fsum_seq(r["real"] for r in ore)
    out["ore_gap_t"] = r1(ore_real - ore_reg, 1)
    out["ore_gap_pct"] = r1(100 * (ore_real - ore_reg) / ore_reg) if ore_reg else None
    for crusher, key in (("CHANCADORA_OXI", "oxi"), ("CHANCADORA_SUL", "sul")):
        c = [r for r in both if r["descarga"] == crusher]
        out[f"crusher_{key}_reg_t"] = r1(fsum_seq(r["reg"] for r in c), 1)
        out[f"crusher_{key}_real_t"] = r1(fsum_seq(r["real"] for r in c), 1)
    ratio = [r["real"] / r["reg"] for r in both if r["reg"]]
    out["pct_over_110"] = r1(100 * sum(x > 1.1 for x in ratio) / len(ratio)) if ratio else None
    out["pct_over_120"] = r1(100 * sum(x > 1.2 for x in ratio) / len(ratio)) if ratio else None
    out["n_over_120"] = sum(x > 1.2 for x in ratio)
    # Shift change: empty-return phase of cycles starting at 06h/18h vs the rest
    shift = [r for r in rows if r["start"].hour in SHIFT_HOURS]
    other = [r for r in rows if r["start"].hour not in SHIFT_HOURS]

    def ret(r: Row) -> float:
        return minutes(r["sale_vacio"], r["fin"])

    out["relevo_return_min"] = r1(st.median(ret(r) for r in shift), 1) if shift else None
    out["normal_return_min"] = r1(st.median(ret(r) for r in other), 1) if other else None
    per_hour = collections.Counter(r["start"].hour for r in rows)
    typical = st.median(per_hour[h] for h in range(24) if h not in SHIFT_HOURS)
    lost = sum(max(0, typical - per_hour[h]) for h in SHIFT_HOURS)
    days = max(
        1.0,
        (max(r["start"] for r in rows) - min(r["start"] for r in rows)).total_seconds() / 86400,
    )
    reals = [r["real"] for r in rows if r["real"]]
    mean_real = mean_seq(reals) if reals else 0
    out["relevo_lost_cycles"] = round(lost)
    out["relevo_lost_t"] = round(lost * mean_real)
    out["relevo_lost_cycles_per_30d"] = r1(lost * 30 / days, 1)
    out["period_days"] = r1(days, 1)
    # Data hygiene
    no_reg = sum(r["reg"] is None for r in rows)
    no_real = sum(r["real"] is None for r in rows)
    zero_real = sum(r["real"] == 0 for r in rows)
    no_frente = sum(not (r["frente"] or "").strip() for r in rows)
    out.update(
        cycles_without_register=no_reg,
        cycles_without_real=no_real,
        cycles_real_zero=zero_real,
        cycles_without_frente=no_frente,
        hygiene_issue_cycles=no_reg + no_real + zero_real + no_frente,
    )
    return out


def iso_week(d: datetime) -> str:
    y, w, _ = d.isocalendar()
    return f"{y}-W{w:02d}"


def telemetry_kpis(quality: list[Row]) -> Row:
    """Telemetry KPIs from the per-truck quality aggregates (same rule as build_app_data)."""
    return {
        "telemetry_gap_hours_worst_truck": max(
            (r["hours_in_gaps_over_5min"] for r in quality), default=None
        ),
        "trucks_without_elevation": sum(1 for r in quality if r["null_elevation"] == r["n_rows"]),
        "telemetry_per_truck": [
            {
                "camion": r["camion"],
                "gap_hours": r["hours_in_gaps_over_5min"],
                "no_elevation": r["null_elevation"] == r["n_rows"],
            }
            for r in quality
        ],
    }


def build_kpis_payload(rows: list[Row], telemetry: Row | None, label: str, source: str) -> Row:
    """Same shape as app/src/data/kpis_baseline.json (schema brecha.kpis.v1)."""
    overall = kpis(rows)
    weeks: dict[str, list[Row]] = collections.defaultdict(list)
    for r in rows:
        weeks[iso_week(r["start"])].append(r)
    weekly = [{"week": w, **kpis(v)} for w, v in sorted(weeks.items())]
    if telemetry:
        overall.update(
            {
                k: telemetry[k]
                for k in ("telemetry_gap_hours_worst_truck", "trucks_without_elevation")
            }
        )
    return {
        "schema": "brecha.kpis.v1",
        "label": label,
        "source": source,
        "period": {
            "from": min(r["start"] for r in rows).date().isoformat(),
            "to": max(r["start"] for r in rows).date().isoformat(),
        },
        "overall": overall,
        "weekly": weekly,
        "telemetry_per_truck": (telemetry or {}).get("telemetry_per_truck"),
        "catalogue": CATALOGUE,
    }


# ---------------------------------------------------------------------------
# Before/after comparison with five verdicts. Mirrors app/src/verify/compare.ts.
# ---------------------------------------------------------------------------
VERDICT_TEXT = {
    "mejora": ("Mejora significativa", "Existe una mejora observada; causa no atribuida."),
    "empeora": ("Empeoramiento significativo", "Existe un deterioro que requiere investigación."),
    "sin_diferencia": (
        "Sin diferencia estadísticamente significativa",
        "No hay evidencia suficiente de un cambio.",
    ),
    "insuficiente": ("Datos insuficientes", "No es posible evaluar el cambio."),
    "no_comparable": ("Condiciones no comparables", "La comparación no es concluyente."),
}
B = 2000
SEED = 20261217
MIN_DAYS = 5
# Comparability tolerances, per metric (see analysis/verify.py for how they were chosen).
TOL: dict[str, dict[str, float]] = {
    "register_gap_pct": {"hourTvd": 0.09, "routeTvd": 0.26, "trucksRel": 0.15, "orePts": 0.16},
    "pct_over_120": {"hourTvd": 0.09, "routeTvd": 0.26, "trucksRel": 0.15, "orePts": 0.16},
    "hygiene_share_pct": {"hourTvd": 0.09, "routeTvd": 0.27, "trucksRel": 0.15, "orePts": 0.17},
    "relevo_return_min": {"hourTvd": 0.13, "routeTvd": 0.4, "trucksRel": 0.15, "orePts": 0.26},
}


def _median(xs: list[float]) -> float | None:
    xs = sorted(xs)
    if not xs:
        return None
    m = len(xs) // 2
    return xs[m] if len(xs) % 2 else (xs[m - 1] + xs[m]) / 2


def _has_both(r: Row) -> bool:
    return bool(r["reg"] is not None and r["real"] is not None and r["reg"] > 0)


def _stat_gap(rows: list[Row]) -> float | None:
    reg = real = 0.0
    for r in rows:
        reg += r["reg"]
        real += r["real"]
    return 100 * (real - reg) / reg if reg else None


def _stat_over_120(rows: list[Row]) -> float | None:
    if not rows:
        return None
    return 100 * sum(1 for r in rows if r["real"] / r["reg"] > 1.2) / len(rows)


def _stat_hygiene(rows: list[Row]) -> float | None:
    if not rows:
        return None
    bad = sum(
        1
        for r in rows
        if r["reg"] is None or r["real"] is None or r["real"] == 0 or not r["frente"].strip()
    )
    return 100 * bad / len(rows)


def _stat_relevo(rows: list[Row]) -> float | None:
    return _median([minutes(r["sale_vacio"], r["fin"]) for r in rows])


StatFn = Callable[[list[Row]], float | None]

METRICS: dict[str, dict[str, Any]] = {
    "register_gap_pct": dict(
        label="Brecha registro–balanza (% sobre lo registrado)",
        unit="%",
        better="lower",
        minN=100,
        minClusters=30,
        keep=_has_both,
        stat=_stat_gap,
        scope="viajes con peso registrado y medido",
    ),
    "relevo_return_min": dict(
        label="Retorno vacío en el relevo (mediana, min)",
        unit="min",
        better="lower",
        minN=30,
        minClusters=20,
        keep=lambda r: r["start"].hour in SHIFT_HOURS,
        stat=_stat_relevo,
        scope="ciclos que empiezan a las 06 h y 18 h",
    ),
    "pct_over_120": dict(
        label="Viajes sobre 120 % de lo registrado (% de viajes)",
        unit="%",
        better="lower",
        minN=100,
        minClusters=30,
        keep=_has_both,
        stat=_stat_over_120,
        scope="viajes con peso registrado y medido",
    ),
    "hygiene_share_pct": dict(
        label="Ciclos con datos incompletos (% de ciclos)",
        unit="%",
        better="lower",
        minN=100,
        minClusters=30,
        keep=lambda r: True,
        stat=_stat_hygiene,
        scope="todos los ciclos",
    ),
}

# Case id -> comparable metric (same mapping as app/src/verify/compare.ts CASE_METRIC).
CASE_METRIC = {
    "registro": "register_gap_pct",
    "relevo": "relevo_return_min",
    "carga": "pct_over_120",
    "higiene": "hygiene_share_pct",
}


def mulberry32(seed: int) -> Callable[[], float]:
    """Same 32-bit sequence as the JavaScript version in compare.ts."""
    state = [seed & 0xFFFFFFFF]
    m = 0xFFFFFFFF

    def imul(a: int, b: int) -> int:
        return (a * b) & m

    def rnd() -> float:
        state[0] = (state[0] + 0x6D2B79F5) & m
        t = state[0]
        t = imul(t ^ (t >> 15), t | 1)
        t = (t ^ ((t + imul(t ^ (t >> 7), t | 61)) & m)) & m
        return ((t ^ (t >> 14)) & m) / 4294967296

    return rnd


def _share(rows: list[Row], key: Callable[[Row], str]) -> dict[str, float]:
    m: dict[str, int] = {}
    for r in rows:
        k = key(r)
        m[k] = m.get(k, 0) + 1
    n = len(rows) or 1
    return {k: v / n for k, v in m.items()}


def _tvd(a: dict[str, float], b: dict[str, float]) -> float:
    s = 0.0
    for k in sorted(set(a) | set(b)):
        s += abs(a.get(k, 0) - b.get(k, 0))
    return s / 2


def _day(r: Row) -> str:
    return str(r["start"].date().isoformat())


def _trucks_per_day(rows: list[Row]) -> float:
    m: dict[str, set[str]] = {}
    for r in rows:
        m.setdefault(_day(r), set()).add(r["truck"])
    tot = 0
    for d in sorted(m):
        tot += len(m[d])
    return tot / len(m) if m else 0


def cluster_of(r: Row) -> str:
    """truck x crew x shift-date (date of start - 7 h)."""
    shift_date = (r["start"] - timedelta(hours=7)).date().isoformat()
    return f"{r['truck']}|{r['crew']}|{shift_date}"


def _clusters(rows: list[Row]) -> list[list[Row]]:
    m: dict[str, list[Row]] = {}
    for r in rows:
        m.setdefault(cluster_of(r), []).append(r)
    return [m[k] for k in sorted(m)]


def _summary(rows: list[Row], value: float | None) -> Row:
    days = sorted({_day(r) for r in rows})
    return {
        "from": days[0] if days else "—",
        "to": days[-1] if days else "—",
        "n": len(rows),
        "clusters": len(_clusters(rows)),
        "days": len(days),
        "value": value,
    }


def _dest_class(d: str) -> str:
    return d if d.startswith("CHANCADORA") else d.split("-")[0]


def _route(r: Row) -> str:
    return f"{r['origin']} -> {_dest_class(r['descarga'])}"


def compare(base_all: list[Row], next_all: list[Row], metric: str) -> Row:
    spec = METRICS[metric]
    tol = TOL[metric]
    stat: StatFn = spec["stat"]
    base = [r for r in base_all if spec["keep"](r)]
    nxt = [r for r in next_all if spec["keep"](r)]
    vb, vn = stat(base), stat(nxt)
    dh = _tvd(
        _share(base, lambda r: str(r["start"].hour)),
        _share(nxt, lambda r: str(r["start"].hour)),
    )
    dr = _tvd(_share(base, _route), _share(nxt, _route))
    tb, tn = _trucks_per_day(base_all), _trucks_per_day(next_all)
    ob = sum(1 for r in base if is_ore(r["descarga"])) / len(base) if base else 0
    on = sum(1 for r in nxt if is_ore(r["descarga"])) / len(nxt) if nxt else 0
    dt = abs(tn / tb - 1) if tb else 1
    dm = abs(on - ob)
    checks: list[Row] = [
        dict(
            id="hour",
            label="Franja horaria",
            base=0,
            next=0,
            distance=dh,
            tolerance=tol["hourTvd"],
            ok=dh <= tol["hourTvd"],
        ),
        dict(
            id="route",
            label="Rutas (origen → destino)",
            base=0,
            next=0,
            distance=dr,
            tolerance=tol["routeTvd"],
            ok=dr <= tol["routeTvd"],
        ),
        dict(
            id="trucks",
            label="Volquetes activos por día",
            base=tb,
            next=tn,
            distance=dt,
            tolerance=tol["trucksRel"],
            ok=dt <= tol["trucksRel"],
        ),
        dict(
            id="material",
            label="Mezcla de material",
            base=ob,
            next=on,
            distance=dm,
            tolerance=tol["orePts"],
            ok=dm <= tol["orePts"],
        ),
    ]
    sb, sn = _summary(base, vb), _summary(nxt, vn)
    diff = vn - vb if vb is not None and vn is not None else None
    out: Row = {
        "schema": "brecha.compare.v1",
        "metric": metric,
        "label": spec["label"],
        "unit": spec["unit"],
        "scope": spec["scope"],
        "minN": spec["minN"],
        "minClusters": spec["minClusters"],
        "minDays": MIN_DAYS,
        "base": sb,
        "next": sn,
        "diff": diff,
        "diffPct": 100 * (vn - vb) / vb if diff is not None and vb and vn is not None else None,
        "ci95": None,
        "bootstrap": {"B": B, "seed": SEED, "unit": "volquete × guardia × fecha de guardia"},
        "tolerances": tol,
        "checks": checks,
    }
    enough = diff is not None and all(
        p["n"] >= spec["minN"] and p["clusters"] >= spec["minClusters"] and p["days"] >= MIN_DAYS
        for p in (sb, sn)
    )
    ci95: list[float] | None = None
    if enough:
        cb, cn = _clusters(base), _clusters(nxt)
        rnd = mulberry32(SEED)

        def draw(cs: list[list[Row]]) -> list[Row]:
            o: list[Row] = []
            for _ in range(len(cs)):
                o.extend(cs[int(rnd() * len(cs))])
            return o

        diffs: list[float] = []
        for _ in range(B):
            s0 = stat(draw(cb))
            s1 = stat(draw(cn))
            if s0 is None or s1 is None:
                continue
            diffs.append(s1 - s0)
        diffs.sort()
        ci95 = [diffs[math.floor(0.025 * B)], diffs[math.ceil(0.975 * B) - 1]]
        out["ci95"] = ci95
    if not enough:
        v = "insuficiente"
    elif not all(c["ok"] for c in checks):
        v = "no_comparable"
    elif ci95 is not None and (ci95[0] > 0 or ci95[1] < 0):
        assert diff is not None  # noqa: S101 - `enough` implies a diff
        improved = diff < 0 if spec["better"] == "lower" else diff > 0
        v = "mejora" if improved else "empeora"
    else:
        v = "sin_diferencia"
    out["verdict"] = v
    out["verdictLabel"], out["meaning"] = VERDICT_TEXT[v]
    return out


def split_at(rows: list[Row], cutoff_iso: str) -> tuple[list[Row], list[Row]]:
    cut = datetime.fromisoformat(cutoff_iso)
    return [r for r in rows if r["start"] < cut], [r for r in rows if r["start"] >= cut]


def in_period(rows: Iterable[Row], start: str, end: str) -> list[Row]:
    """Rows whose start day lies in [start, end] (ISO dates, inclusive)."""
    return [r for r in rows if start <= _day(r) <= end]
