"""The app's aggregate bundle (same shape as app/src/data/app-data.json).

Port of analysis/01_register_and_impact.py, 02_fuel_time_speed.py and
03_shift_change_quality_ranking.py plus the assembly step of analysis/build_app_data.py,
as pure functions over rows. Only aggregates leave this module: no operator, no
coordinates, no cycle ids.

Inputs
  cycles    rows with common.CYCLE_COLUMNS
  features  per-cycle telemetry features keyed by ciclo_id (common.FEATURE_COLUMNS)
  gaps      long gaps between cycles: gap_start (datetime), gap_min, sec_idle_on, fuel
  quality   per-truck telemetry quality aggregates (sql/03)
"""

import collections
import re
import statistics as st
from collections.abc import Callable, Hashable, Iterable
from datetime import datetime, timedelta
from typing import Any

from .common import Row, num

FORBIDDEN_KEYS = frozenset({"operador", "operator", "ciclo_id", "fecha_hora", "x", "y"})

IMPACT_COLS = (
    "n",
    "reg_t",
    "real_t",
    "gap_t",
    "gap_pct",
    "mean_reg",
    "mean_real",
    "pct_over_110",
    "pct_over_120",
    "pct_under_90",
    "n_over_120",
)


def dest_type(d: str) -> str:
    if d.startswith("CHANCADORA"):
        return d  # keep each crusher separate
    for p in ("STK", "BOT", "DIQ", "IPT", "IP_", "DES_"):
        if d.startswith(p):
            return {"IP_": "IPT", "DES_": "BOT"}.get(p, p)
    return "OTHER"


def _corr(xs: list[float], ys: list[float]) -> float:
    mx, my = st.mean(xs), st.mean(ys)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True))
    sxx = sum((x - mx) ** 2 for x in xs)
    syy = sum((y - my) ** 2 for y in ys)
    return float(sxy / (sxx * syy) ** 0.5) if sxx and syy else float("nan")


def _rank(xs: list[float]) -> list[int]:
    order = sorted(range(len(xs)), key=lambda i: xs[i])
    r = [0] * len(xs)
    for pos, i in enumerate(order):
        r[i] = pos + 1
    return r


def _q(vals: Iterable[float], p: float) -> float:
    v = sorted(vals)
    return v[min(len(v) - 1, int(p * (len(v) - 1)))]


def _minutes(a: datetime, b: datetime) -> float:
    return (b - a).total_seconds() / 60


def _rounded(v: Any) -> Any:
    return round(v, 2) if isinstance(v, float) else v


# ---- 1. Register vs real: impact ----------------------------------------------------
def _agg(rows: list[Row]) -> Row:
    reg = sum(r["reg"] for r in rows)
    real = sum(r["real"] for r in rows)
    n = len(rows)
    ratio = [r["real"] / r["reg"] for r in rows if r["reg"]]
    return {
        "n": n,
        "reg_t": reg,
        "real_t": real,
        "gap_t": real - reg,
        "gap_pct": 100 * (real - reg) / reg if reg else None,
        "mean_reg": reg / n,
        "mean_real": real / n,
        "pct_over_110": 100 * sum(x > 1.1 for x in ratio) / n,
        "pct_over_120": 100 * sum(x > 1.2 for x in ratio) / n,
        "pct_under_90": 100 * sum(x < 0.9 for x in ratio) / n,
        "n_over_120": sum(x > 1.2 for x in ratio),
    }


def _table(key_fn: Callable[[Row], Hashable], rows: list[Row], label: str) -> list[Row]:
    g: dict[Hashable, list[Row]] = collections.defaultdict(list)
    for r in rows:
        g[key_fn(r)].append(r)
    out: list[Row] = []
    for k, v in sorted(g.items(), key=lambda kv: -len(kv[1])):
        a = _agg(v)
        out.append({label: k, **{c: _rounded(a[c]) for c in IMPACT_COLS}})
    return out


def _impact(cyc: list[Row]) -> dict[str, Any]:
    both = [
        {
            **r,
            "reg": r["toneladas"],
            "real": r["toneladas_reales"],
            "dtype": dest_type(r["descarga"]),
        }
        for r in cyc
        if r["toneladas"] is not None
        and r["toneladas_reales"] is not None
        and r["llega_carguio"] is not None
    ]
    out: dict[str, Any] = {}
    total = _agg(both)
    out["impact_total"] = [{c: _rounded(total[c]) for c in IMPACT_COLS}]
    out["impact_by_week"] = sorted(
        _table(lambda r: r["llega_carguio"].strftime("%G-W%V"), both, "iso_week"),
        key=lambda r: r["iso_week"],
    )
    out["impact_by_day"] = sorted(
        _table(lambda r: r["llega_carguio"].date().isoformat(), both, "day"),
        key=lambda r: r["day"],
    )
    out["impact_by_destination_type"] = _table(lambda r: r["dtype"], both, "destination_type")
    out["impact_by_origin"] = _table(lambda r: r["carguio"], both, "carguio")
    out["impact_by_loader"] = _table(lambda r: r["pala"], both, "pala")
    out["impact_by_origin_loader"] = _table(
        lambda r: f"{r['carguio']} | {r['pala']}", both, "origin_loader"
    )
    crush = _table(
        lambda r: (r["dtype"], r["llega_carguio"].date().isoformat()),
        [r for r in both if r["dtype"].startswith("CHANCADORA")],
        "crusher_day",
    )
    flat = []
    for r in crush:
        crusher, day = r.pop("crusher_day")
        flat.append({"crusher": crusher, "day": day, **r})
    out["impact_crusher_by_day"] = sorted(flat, key=lambda r: (r["crusher"], r["day"]))

    drivers: list[Row] = []
    for key in ("carguio", "pala", "camion", "turno", "dtype"):
        g: dict[Any, list[Row]] = collections.defaultdict(list)
        for r in both:
            g[r[key]].append(r)
        for k, v in g.items():
            if len(v) < 30:
                continue
            drivers.append(
                {
                    "dimension": key,
                    "value": k,
                    "n": len(v),
                    "mean_register": round(st.mean(x["reg"] for x in v), 2),
                    "sd_register": round(st.stdev(x["reg"] for x in v), 2),
                    "corr_register_real": round(
                        _corr([x["reg"] for x in v], [x["real"] for x in v]), 3
                    ),
                }
            )
    out["register_drivers"] = drivers
    return out


# ---- 3. Shift change, register vs real ranking, data quality ----------------------
PHASES = (
    ("loading", "llega_carguio", "sale_cargado"),
    ("haul_loaded", "sale_cargado", "llega_descarga"),
    ("dump", "llega_descarga", "sale_vacio"),
    ("return_empty", "sale_vacio", "fin"),
)
TIME_COLUMNS = ("llega_carguio", "sale_cargado", "llega_descarga", "sale_vacio", "fin")


def _timed(cyc: list[Row]) -> list[Row]:
    """Cycles with every phase timestamp (the reference scripts assume they all exist)."""
    return [r for r in cyc if all(r[c] is not None for c in TIME_COLUMNS)]


def _shift_change(cyc: list[Row]) -> dict[str, Any]:
    timed = _timed(cyc)
    groups: dict[str, list[Row]] = {"06h": [], "18h": [], "other": []}
    for r in timed:
        h = r["llega_carguio"].hour
        groups["06h" if h == 6 else "18h" if h == 18 else "other"].append(r)
    phases: list[Row] = []
    for g, v in groups.items():
        if not v:
            continue
        durs = [[_minutes(r[a], r[b]) for r in v] for _, a, b in PHASES]
        row: Row = {"group": g, "n": len(v)}
        for (p, _, _), d in zip(PHASES, durs, strict=True):
            row[f"median_{p}"] = round(st.median(d), 1)
        for (p, _, _), d in zip(PHASES, durs, strict=True):
            row[f"mean_{p}"] = round(st.mean(d), 1)
        phases.append(row)

    loss: Row = {}
    if groups["other"]:
        per_hour = collections.Counter(r["llega_carguio"].hour for r in timed)
        typical = st.median(per_hour[h] for h in range(24) if h not in (6, 18))
        lost_cycles = sum(max(0, typical - per_hour[h]) for h in (6, 18))
        real = [v for v in (num(r["toneladas_reales"]) for r in cyc) if v]
        mean_real = st.mean(real) if real else 0.0
        med_all = st.median(_minutes(r["llega_carguio"], r["fin"]) for r in groups["other"])
        extra_min = 0.0
        for g in ("06h", "18h"):
            extra_min += sum(
                max(0.0, _minutes(r["llega_carguio"], r["fin"]) - med_all) for r in groups[g]
            )
        loss = {
            "typical_cycles_per_hour": typical,
            "cycles_06h": per_hour[6],
            "cycles_18h": per_hour[18],
            "lost_cycles_month": round(lost_cycles),
            "lost_real_t_month": round(lost_cycles * mean_real),
            "extra_truck_hours_month": round(extra_min / 60),
            "median_cycle_other_min": round(med_all, 1),
        }
    return {"shift_change_phases": phases, "shift_change_loss": loss}


def _ranking(cyc: list[Row]) -> dict[str, Any]:
    both = [r for r in cyc if r["toneladas"] is not None and r["toneladas_reales"] is not None]
    x = [r["toneladas_reales"] for r in both]
    y = [r["toneladas"] for r in both]
    out: dict[str, Any] = {}
    z = sorted(zip(x, y, strict=True))
    dec: list[Row] = []
    if z:
        for i in range(10):
            s = z[i * len(z) // 10 : (i + 1) * len(z) // 10]
            if not s:
                continue
            dec.append(
                {
                    "decile_of_real": i + 1,
                    "n": len(s),
                    "mean_real_t": round(st.mean(a for a, _ in s), 1),
                    "mean_register_t": round(st.mean(b for _, b in s), 2),
                }
            )
    out["register_vs_real_deciles"] = dec
    for key in ("pala", "carguio"):
        g: dict[Any, list[Row]] = collections.defaultdict(list)
        for r in both:
            g[r[key]].append(r)
        g = {k: v for k, v in g.items() if len(v) >= 50}
        ks = sorted(g, key=str)
        mr = [st.mean(r["toneladas_reales"] for r in g[k]) for k in ks]
        mg = [st.mean(r["toneladas"] for r in g[k]) for k in ks]
        order = sorted(zip(ks, mr, mg, strict=True), key=lambda t: -t[1])
        out[f"ranking_{key}_register_vs_real"] = [
            {
                key: k,
                "mean_real_t": round(a, 1),
                "mean_register_t": round(b, 2),
                "rank_by_real": i + 1,
                "rank_by_register": sorted(mg, reverse=True).index(b) + 1,
            }
            for i, (k, a, b) in enumerate(order)
        ]
    return out


def _data_quality(cyc: list[Row], feats: dict[Any, Row]) -> Row:
    cov: dict[str, list[int]] = collections.defaultdict(lambda: [0, 0, 0])
    for r in cyc:
        t = feats.get(r["ciclo_id"], {})
        n_l, n_v = num(t.get("n_lleno")) or 0, num(t.get("n_vacio")) or 0
        c = cov[r["camion"]]
        c[0] += 1
        c[1] += n_l == 0 and n_v == 0
        c[2] += n_l >= 5 and n_v >= 5
    frentes = {r["frente"] for r in cyc if r["frente"]}
    norm: dict[str, set[str]] = collections.defaultdict(set)
    for f in frentes:
        norm[re.sub(r"[-_\s]", "", f).upper()].add(f)
    dq: Row = {
        "cycles_total": len(cyc),
        "cycles_without_register_t": sum(1 for r in cyc if r["toneladas"] is None),
        "cycles_without_real_t": sum(1 for r in cyc if r["toneladas_reales"] is None),
        "cycles_real_t_zero": sum(1 for r in cyc if num(r["toneladas_reales"]) == 0),
        "cycles_without_operator": sum(1 for r in cyc if not r["has_operador"]),
        "cycles_without_frente": sum(1 for r in cyc if not (r["frente"] or "").strip()),
        "frente_distinct_names": len(frentes),
        "frente_names_after_normalizing": len(norm),
        "frente_groups_with_variants": sum(1 for v in norm.values() if len(v) > 1),
    }
    for k, (n, none, good) in sorted(cov.items(), key=lambda kv: str(kv[0])):
        dq[f"{k}_cycles"] = n
        dq[f"{k}_cycles_no_telemetry"] = none
        dq[f"{k}_cycles_telemetry_usable"] = good
    return dq


# ---- 2. Fuel, queues, gaps, cycle time by hour, speed -----------------------------------
def _ols(x: list[list[float]], y: list[float]) -> tuple[list[float], list[float]]:
    """Least squares via normal equations; returns coefficients and residuals."""
    k = len(x[0])
    a = [[sum(r[i] * r[j] for r in x) for j in range(k)] for i in range(k)]
    b = [sum(r[i] * yy for r, yy in zip(x, y, strict=True)) for i in range(k)]
    for i in range(k):
        for j in range(i + 1, k):
            m = a[j][i] / a[i][i]
            for c in range(i, k):
                a[j][c] -= m * a[i][c]
            b[j] -= m * b[i]
    s = [0.0] * k
    for i in reversed(range(k)):
        s[i] = (b[i] - sum(a[i][c] * s[c] for c in range(i + 1, k))) / a[i][i]
    res = [
        yy - sum(si * xi for si, xi in zip(s, r, strict=True)) for r, yy in zip(x, y, strict=True)
    ]
    return s, res


def _inv(a: list[list[float]]) -> list[list[float]]:
    """Inverse of a small square matrix (Gauss-Jordan)."""
    k = len(a)
    m = [list(r) + [1.0 if i == j else 0.0 for j in range(k)] for i, r in enumerate(a)]
    for i in range(k):
        p = m[i][i]
        m[i] = [v / p for v in m[i]]
        for j in range(k):
            if j != i:
                f = m[j][i]
                m[j] = [u - f * w for u, w in zip(m[j], m[i], strict=True)]
    return [r[k:] for r in m]


def _cluster_key(d: Row) -> tuple[Any, Any, Any]:
    """truck x crew (turno) x shift-date (date of loading start - 7 h)."""
    return (d["camion"], d["turno"], (d["start"] - timedelta(hours=7)).date())


def _fe(
    y_key: str, x_keys: list[str], data: list[Row]
) -> tuple[float, float, float, int, int] | None:
    """Within (fixed-effects) estimator, FE = truck x origin x destination.
    Returns slope of the first regressor, naive 95 % half-width, cluster-robust (CR1) 95 %
    half-width, n and clusters; None when the data cannot support the estimate."""
    g: dict[Any, list[Row]] = collections.defaultdict(list)
    for d in data:
        g[(d["camion"], d["carguio"], d["descarga"])].append(d)
    xs: list[list[float]] = []
    y: list[float] = []
    cl: list[Any] = []
    for v in g.values():
        if len(v) < 30:
            continue
        m = {c: st.mean(d[c] for d in v) for c in [*x_keys, y_key]}
        for d in v:
            xs.append([d[c] - m[c] for c in x_keys])
            y.append(d[y_key] - m[y_key])
            cl.append(_cluster_key(d))
    n, k = len(y), len(x_keys)
    if n <= k + 1:
        return None
    try:
        b, res = _ols(xs, y)
        vx = sum(r[0] ** 2 for r in xs)
        se_naive = (sum(r * r for r in res) / (n - k) / vx) ** 0.5
        xtx_inv = _inv([[sum(r[i] * r[j] for r in xs) for j in range(k)] for i in range(k)])
    except ZeroDivisionError:
        return None
    score: dict[Any, list[float]] = collections.defaultdict(lambda: [0.0] * k)
    for r, e, c in zip(xs, res, cl, strict=True):
        sc = score[c]
        for i in range(k):
            sc[i] += r[i] * e
    meat = [[sum(s[i] * s[j] for s in score.values()) for j in range(k)] for i in range(k)]
    big_g = len(score)
    if big_g < 2:
        return None
    corr = big_g / (big_g - 1) * (n - 1) / (n - k)
    v00 = corr * sum(xtx_inv[0][a] * meat[a][c] * xtx_inv[c][0] for a in range(k) for c in range(k))
    return b[0], 1.96 * se_naive, 1.96 * float(v00) ** 0.5, n, big_g


def _fuel_vs_payload(cyc: list[Row], tel: list[Row]) -> Row:
    ok = [
        t
        for t in tel
        if t["toneladas_reales"]
        and t["toneladas_reales"] > 100
        and t["toneladas"]
        and t["fuel_lleno"]
        and t["fuel_vacio"]
        and (t["n_lleno"] or 0) >= 5
        and (t["n_vacio"] or 0) >= 5
        and t["dist_lleno"]
        and t["dist_lleno"] > 0.3
        and t["dist_vacio"]
        and t["dist_vacio"] > 0.3
    ]
    main = _fe("fuel_lleno", ["toneladas_reales", "dist_lleno"], ok)
    placebo = _fe("fuel_vacio", ["toneladas_reales", "dist_vacio"], ok)
    if main is None or placebo is None or not ok:
        return {}
    slope, ci_naive, ci, n_fe, g_fe = main
    p_slope, p_ci_naive, p_ci, _, _ = placebo
    mean_fuel = st.mean(d["fuel_lleno"] for d in ok)
    both = [r for r in cyc if r["toneladas"] is not None and r["toneladas_reales"] is not None]
    gap_total = sum(r["toneladas_reales"] - r["toneladas"] for r in both)
    gap_trip = gap_total / len(both)
    lo_s, hi_s = slope - ci, slope + ci
    g: dict[Any, list[Row]] = collections.defaultdict(list)
    for d in ok:
        g[(d["camion"], d["carguio"], d["descarga"])].append(d)
    lo: list[float] = []
    hi: list[float] = []
    for v in g.values():
        if len(v) < 40:
            continue
        v = sorted(v, key=lambda d: d["toneladas_reales"])
        k = len(v) // 4
        lo += [d["fuel_lleno"] / d["dist_lleno"] for d in v[:k]]
        hi += [d["fuel_lleno"] / d["dist_lleno"] for d in v[-k:]]
    out: Row = {
        "fe_slope_fuel_per_t": round(slope, 4),
        "fe_slope_ci95": round(ci, 4),
        "fe_slope_ci95_naive": round(ci_naive, 4),
        "fe_n": n_fe,
        "fe_clusters": g_fe,
        "placebo_slope": round(p_slope, 4),
        "placebo_ci95": round(p_ci, 4),
        "placebo_ci95_naive": round(p_ci_naive, 4),
        "mean_loaded_fuel": round(mean_fuel, 2),
        "gap_t_per_trip": round(gap_trip, 2),
        "extra_fuel_month_units": round(slope * gap_total),
        "extra_fuel_month_low": round(lo_s * gap_total),
        "extra_fuel_month_high": round(hi_s * gap_total),
    }
    if lo and hi:
        out["fuel_per_km_light_q"] = round(st.median(lo), 3)
        out["fuel_per_km_heavy_q"] = round(st.median(hi), 3)
    return out


def _queues_and_hours(cyc: list[Row]) -> dict[str, Any]:
    timed = _timed(cyc)
    dump: dict[Any, list[tuple[float, int]]] = collections.defaultdict(list)
    load: dict[Any, list[tuple[float, int]]] = collections.defaultdict(list)
    for r in timed:
        a, b, c = r["llega_descarga"], r["sale_vacio"], r["llega_carguio"]
        dump[r["descarga"]].append((_minutes(a, b), a.hour))
        load[r["pala"]].append((_minutes(c, r["sale_cargado"]), c.hour))
    bot = [m for d, v in dump.items() if str(d).startswith("BOT") for m, _ in v]
    base = st.median(bot) if bot else 0.0
    queue: list[Row] = []
    for d in ("CHANCADORA_OXI", "CHANCADORA_SUL"):
        by_h: dict[int, list[float]] = collections.defaultdict(list)
        for m, h in dump.get(d, []):
            by_h[h].append(max(0.0, m - base))
        for h in sorted(by_h):
            queue.append(
                {
                    "crusher": d,
                    "hour": h,
                    "n": len(by_h[h]),
                    "mean_excess_min": round(st.mean(by_h[h]), 2),
                    "excess_truck_hours": round(sum(by_h[h]) / 60, 1),
                }
            )
    loading: list[Row] = []
    for p, v in sorted(load.items(), key=lambda kv: str(kv[0])):
        mins = [m for m, _ in v]
        p10 = _q(mins, 0.10)
        excess = sum(max(0.0, m - p10) for m in mins) / 60
        loading.append(
            {
                "pala": p,
                "n": len(v),
                "p10_min": round(p10, 2),
                "median_min": round(st.median(mins), 2),
                "p90_min": round(_q(mins, 0.9), 2),
                "truck_hours_above_p10": round(excess, 1),
            }
        )
    by_start: dict[int, list[float]] = collections.defaultdict(list)
    for r in timed:
        by_start[r["llega_carguio"].hour].append(_minutes(r["llega_carguio"], r["fin"]))
    hours: list[Row] = []
    if by_start:
        overall = st.median(m for v in by_start.values() for m in v)
        hours = [
            {
                "start_hour": h,
                "n": len(v),
                "median_min": round(st.median(v), 1),
                "mean_min": round(st.mean(v), 1),
                "truck_hours_above_overall_median": round(
                    sum(max(0, m - overall) for m in v) / 60, 1
                ),
            }
            for h, v in sorted(by_start.items())
        ]
    return {
        "crusher_queue_by_hour": queue,
        "loading_time_by_loader": loading,
        "cycle_time_by_hour": hours,
    }


def _gaps_by_window(gaps: list[Row]) -> list[Row]:
    def window(h: int) -> str:
        return (
            "07-09"
            if h in (7, 8)
            else "19-21"
            if h in (19, 20)
            else "11-13"
            if h in (11, 12)
            else "other"
        )

    win: dict[str, list[float]] = collections.defaultdict(lambda: [0, 0.0, 0.0, 0.0])
    for g in gaps:
        w = win[window(g["gap_start"].hour)]
        w[0] += 1
        w[1] += g["gap_min"] / 60
        w[2] += (g["sec_idle_on"] or 0) / 3600
        w[3] += g["fuel"] or 0
    return [
        {
            "window": k,
            "n_gaps": round(v[0], 1),
            "truck_hours": round(v[1], 1),
            "engine_on_parked_hours": round(v[2], 1),
            "fuel_units": round(v[3], 1),
        }
        for k, v in sorted(win.items())
    ]


def _speed_by_leg(tel: list[Row]) -> list[Row]:
    seg: dict[tuple[str, str], list[float]] = collections.defaultdict(list)
    for t in tel:
        for leg, dz, vm in (
            ("loaded", t["dz_lleno"], t["vmax_lleno"]),
            ("empty", t["dz_vacio"], t["vmax_vacio"]),
        ):
            if vm is None or dz is None:
                continue
            slope_dir = "uphill" if dz > 15 else "downhill" if dz < -15 else "flat"
            seg[(leg, slope_dir)].append(vm)
    return [
        {
            "leg": k[0],
            "grade": k[1],
            "n": len(v),
            "p50_vmax": _q(v, 0.5),
            "p90_vmax": _q(v, 0.9),
            "p99_vmax": _q(v, 0.99),
            "max_vmax": max(v),
            "n_vmax_ge_50": sum(x >= 50 for x in v),
            "n_vmax_ge_60": sum(x >= 60 for x in v),
        }
        for k, v in sorted(seg.items())
    ]


def _telemetry_rows(cyc: list[Row], feats: dict[Any, Row]) -> list[Row]:
    """Cycle + feature rows (what the reference script reads from ciclos_telemetria.csv)."""
    out: list[Row] = []
    for r in cyc:
        f = feats.get(r["ciclo_id"])
        if f is None or r["llega_carguio"] is None:
            continue
        row: Row = {
            "camion": r["camion"],
            "turno": r["turno"],
            "carguio": r["carguio"],
            "descarga": r["descarga"],
            "toneladas": r["toneladas"],
            "toneladas_reales": r["toneladas_reales"],
            "start": r["llega_carguio"],
        }
        row.update({k: num(v) for k, v in f.items() if k != "ciclo_id"})
        out.append(row)
    return out


# ---- assembly -------------------------------------------------------------------------
def find_forbidden_keys(obj: Any, path: str = "$") -> list[str]:
    """Paths of dictionary keys that must never leave the service."""
    found: list[str] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if str(k).lower() in FORBIDDEN_KEYS:
                found.append(f"{path}.{k}")
            found += find_forbidden_keys(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            found += find_forbidden_keys(v, f"{path}[{i}]")
    return found


def build_app_data(
    cycles: list[Row],
    features: dict[Any, Row],
    gaps: list[Row],
    quality: list[Row],
) -> dict[str, Any]:
    """Every publish-safe aggregate the app shows, in the order of app-data.json."""
    tel = _telemetry_rows(cycles, features)
    impact = _impact(cycles)
    shift = _shift_change(cycles)
    ranking = _ranking(cycles)
    qh = _queues_and_hours(cycles)
    data: dict[str, Any] = {
        "impact_total": impact["impact_total"],
        "impact_by_week": impact["impact_by_week"],
        "impact_by_day": impact["impact_by_day"],
        "impact_by_destination_type": impact["impact_by_destination_type"],
        "impact_by_origin": impact["impact_by_origin"],
        "impact_by_loader": impact["impact_by_loader"],
        "impact_by_origin_loader": impact["impact_by_origin_loader"],
        "impact_crusher_by_day": impact["impact_crusher_by_day"],
        "register_drivers": impact["register_drivers"],
        "register_vs_real_deciles": ranking["register_vs_real_deciles"],
        "ranking_pala_register_vs_real": ranking["ranking_pala_register_vs_real"],
        "ranking_carguio_register_vs_real": ranking["ranking_carguio_register_vs_real"],
        "fuel_vs_payload": _fuel_vs_payload(cycles, tel),
        "crusher_queue_by_hour": qh["crusher_queue_by_hour"],
        "loading_time_by_loader": qh["loading_time_by_loader"],
        "gaps_by_window": _gaps_by_window(gaps),
        "cycle_time_by_hour": qh["cycle_time_by_hour"],
        "shift_change_phases": shift["shift_change_phases"],
        "shift_change_loss": shift["shift_change_loss"],
        "speed_by_leg": _speed_by_leg(tel),
        "data_quality_cycles": _data_quality(cycles, features),
        "telemetry_quality": quality,
    }
    bad = find_forbidden_keys(data)
    if bad:
        raise ValueError(f"refusing to publish forbidden keys: {bad}")
    return data
