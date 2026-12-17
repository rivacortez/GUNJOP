"""Impact verifier: recompute every case KPI for any period, and compare two periods.

Design principle: "Brecha no debe exigir que el usuario se convierta en analista de datos
para mejorar su operación." Statistics are backing, never the product.

The same definitions run in the browser (app/src/verify/kpis.ts and compare.ts). This script
is the reference implementation; the app's baseline JSON is produced by it, and the browser
must give the same numbers and the same verdicts on the same input.

Usage (python -I):
  python -I analysis/verify.py --csv data/raw/ciclos.csv --out app/src/data/kpis_baseline.json
  python -I analysis/verify.py --db --from 2026-10-01 --to 2026-10-31 --out kpis_oct.json
  # before/after comparison (five verdicts), one file split at the intervention day:
  python -I analysis/verify.py --csv ciclos.csv --compare-cutoff 2026-08-31 --out compare.json
  # or two files:
  python -I analysis/verify.py --csv after.csv --baseline-csv before.csv --compare-cutoff none --out compare.json

--db reads `ciclos` (and telemetry KPIs) with psql. The connection comes from the standard
libpq environment (PGHOST, PGPORT, PGDATABASE, PGUSER) or BRECHA_PG_DSN, and the password from
pgpass. No connection details live in this file.
Stdlib only.
"""

import argparse
import math
import os
import collections
import csv
import io
import json
import statistics as st
import subprocess
import sys
from datetime import date, datetime, timedelta

DSN = os.environ.get("BRECHA_PG_DSN", "")  # empty: psql uses PGHOST/PGPORT/PGDATABASE/PGUSER
COLUMNS = [
    "ciclo_id",
    "camion",
    "operador",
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
]
SHIFT_HOURS = (
    6,
    18,
)  # cycles that start in the hour before the shift flips (07:00 / 19:00)

# KPI catalogue: the single source of targets. direction: "max" = value must be <= target,
# "min" = value must be >= target. `requires` = data the KPI needs.
CATALOGUE = {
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


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def ts(v):
    return datetime.fromisoformat(v[:26]) if v else None


def is_ore(dest):
    return dest.startswith("CHANCADORA") or dest.startswith("STK")


def corr(xs, ys):
    if len(xs) < 3:
        return None
    mx, my = mean_seq(xs), mean_seq(ys)
    sxy = fsum_seq((x - mx) * (y - my) for x, y in zip(xs, ys))
    sxx = fsum_seq((x - mx) * (x - mx) for x in xs)
    syy = fsum_seq((y - my) * (y - my) for y in ys)
    return sxy / (sxx * syy) ** 0.5 if sxx and syy else None


def fsum_seq(xs):
    """Left-to-right float sum, like JavaScript's reduce. Python 3.12's sum() compensates
    rounding, which would make the browser and this script differ in the last digit."""
    s = 0.0
    for x in xs:
        s += x
    return s


def mean_seq(xs):
    xs = list(xs)
    return fsum_seq(xs) / len(xs)


def minutes(a, b):
    """b - a in minutes, computed like the browser: integer milliseconds / 60000."""
    return ((b - a) // timedelta(microseconds=1)) / 60e6


def r1(v, nd=2):
    return None if v is None else round(v, nd)


def kpis(rows):
    """KPIs for one set of cycles. Mirrors app/src/verify/kpis.ts exactly."""
    n = len(rows)
    out = {"n_cycles": n}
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
    out["pct_over_110"] = (
        r1(100 * sum(x > 1.1 for x in ratio) / len(ratio)) if ratio else None
    )
    out["pct_over_120"] = (
        r1(100 * sum(x > 1.2 for x in ratio) / len(ratio)) if ratio else None
    )
    out["n_over_120"] = sum(x > 1.2 for x in ratio)
    # Shift change: empty-return phase of cycles starting at 06h/18h vs the rest
    shift = [r for r in rows if r["start"].hour in SHIFT_HOURS]
    other = [r for r in rows if r["start"].hour not in SHIFT_HOURS]
    ret = lambda r: minutes(r["sale_vacio"], r["fin"])  # noqa: E731
    out["relevo_return_min"] = (
        r1(st.median(ret(r) for r in shift), 1) if shift else None
    )
    out["normal_return_min"] = (
        r1(st.median(ret(r) for r in other), 1) if other else None
    )
    per_hour = collections.Counter(r["start"].hour for r in rows)
    typical = st.median(per_hour[h] for h in range(24) if h not in SHIFT_HOURS)
    lost = sum(max(0, typical - per_hour[h]) for h in SHIFT_HOURS)
    days = max(
        1.0,
        (max(r["start"] for r in rows) - min(r["start"] for r in rows)).total_seconds()
        / 86400,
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


def prepare(raw_rows):
    rows = []
    for r in raw_rows:
        start = ts(r.get("llega_carguio"))
        if start is None:
            continue
        rows.append(
            {
                "reg": num(r.get("toneladas")),
                "real": num(r.get("toneladas_reales")),
                "descarga": r.get("descarga") or "",
                "origin": r.get("carguio") or "",
                "crew": r.get("turno") or "",
                "truck": r.get("camion") or "",
                "frente": r.get("frente") or "",
                "start": start,
                "sale_vacio": ts(r.get("sale_vacio")) or start,
                "fin": ts(r.get("fin")) or start,
            }
        )
    return rows


# ---------------------------------------------------------------------------
# Before/after comparison with five verdicts. Mirrors app/src/verify/compare.ts
# line by line (filters, tolerances, cluster bootstrap, RNG); parity_test.py
# checks that both give the same numbers and verdicts on the same input.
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
# Comparability tolerances, per metric: about 1.5 x the largest change seen between any
# two full weeks of the baseline month (W34-W37), a stretch with no deliberate change,
# rounded up. Weeks are smaller than real evaluation periods, so this is a lenient,
# auditable bound; `python -I analysis/parity_test.py --calibrate` prints the values.
# hourTvd: max total variation distance (0-1) of the start-hour mix; routeTvd: max TVD of
# the route mix (origin -> destination class; dump points rotate, classes do not);
# trucksRel: max relative change of mean active trucks per day; orePts: max change
# (share 0-1) of trips to ore destinations.
TOL = {
    "register_gap_pct": {"hourTvd": 0.09, "routeTvd": 0.26, "trucksRel": 0.15, "orePts": 0.16},
    "pct_over_120": {"hourTvd": 0.09, "routeTvd": 0.26, "trucksRel": 0.15, "orePts": 0.16},
    "hygiene_share_pct": {"hourTvd": 0.09, "routeTvd": 0.27, "trucksRel": 0.15, "orePts": 0.17},
    "relevo_return_min": {"hourTvd": 0.13, "routeTvd": 0.4, "trucksRel": 0.15, "orePts": 0.26},
}


def _median(xs):
    xs = sorted(xs)
    if not xs:
        return None
    m = len(xs) // 2
    return xs[m] if len(xs) % 2 else (xs[m - 1] + xs[m]) / 2


def _has_both(r):
    return r["reg"] is not None and r["real"] is not None and r["reg"] > 0


def _stat_gap(rows):
    reg = real = 0.0
    for r in rows:
        reg += r["reg"]
        real += r["real"]
    return 100 * (real - reg) / reg if reg else None


METRICS = {
    "register_gap_pct": dict(
        label="Brecha registro–balanza (% sobre lo registrado)", unit="%", better="lower",
        minN=100, minClusters=30, keep=_has_both, stat=_stat_gap,
        scope="viajes con peso registrado y medido",
    ),
    "relevo_return_min": dict(
        label="Retorno vacío en el relevo (mediana, min)", unit="min", better="lower",
        minN=30, minClusters=20, keep=lambda r: r["start"].hour in SHIFT_HOURS,
        stat=lambda rows: _median([minutes(r["sale_vacio"], r["fin"]) for r in rows]),
        scope="ciclos que empiezan a las 06 h y 18 h",
    ),
    "pct_over_120": dict(
        label="Viajes sobre 120 % de lo registrado (% de viajes)", unit="%", better="lower",
        minN=100, minClusters=30, keep=_has_both,
        stat=lambda rows: 100 * sum(1 for r in rows if r["real"] / r["reg"] > 1.2) / len(rows) if rows else None,
        scope="viajes con peso registrado y medido",
    ),
    "hygiene_share_pct": dict(
        label="Ciclos con datos incompletos (% de ciclos)", unit="%", better="lower",
        minN=100, minClusters=30, keep=lambda r: True,
        stat=lambda rows: 100 * sum(
            1 for r in rows
            if r["reg"] is None or r["real"] is None or r["real"] == 0 or not r["frente"].strip()
        ) / len(rows) if rows else None,
        scope="todos los ciclos",
    ),
}


def mulberry32(seed):
    """Same 32-bit sequence as the JavaScript version in compare.ts."""
    state = [seed & 0xFFFFFFFF]
    M = 0xFFFFFFFF

    def imul(a, b):
        return (a * b) & M

    def rnd():
        state[0] = (state[0] + 0x6D2B79F5) & M
        t = state[0]
        t = imul(t ^ (t >> 15), t | 1)
        t = (t ^ ((t + imul(t ^ (t >> 7), t | 61)) & M)) & M
        return ((t ^ (t >> 14)) & M) / 4294967296

    return rnd


def _share(rows, key):
    m = {}
    for r in rows:
        k = key(r)
        m[k] = m.get(k, 0) + 1
    n = len(rows) or 1
    return {k: v / n for k, v in m.items()}


def _tvd(a, b):
    s = 0.0
    for k in sorted(set(a) | set(b)):
        s += abs(a.get(k, 0) - b.get(k, 0))
    return s / 2


def _day(r):
    return r["start"].date().isoformat()


def _trucks_per_day(rows):
    m = {}
    for r in rows:
        m.setdefault(_day(r), set()).add(r["truck"])
    tot = 0
    for d in sorted(m):
        tot += len(m[d])
    return tot / len(m) if m else 0


def cluster_of(r):
    """truck x crew x shift-date (date of start - 7 h)."""
    return f"{r['truck']}|{r['crew']}|{(r['start'] - timedelta(hours=7)).date().isoformat()}"


def _clusters(rows):
    m = {}
    for r in rows:
        m.setdefault(cluster_of(r), []).append(r)
    return [m[k] for k in sorted(m)]


def _summary(rows, value):
    days = sorted({_day(r) for r in rows})
    return {
        "from": days[0] if days else "—",
        "to": days[-1] if days else "—",
        "n": len(rows),
        "clusters": len(_clusters(rows)),
        "days": len(days),
        "value": value,
    }


def _is_ore_row(r):
    return is_ore(r["descarga"])


def dest_class(d):
    return d if d.startswith("CHANCADORA") else d.split("-")[0]


def _route(r):
    return f"{r['origin']} -> {dest_class(r['descarga'])}"


def compare(base_all, next_all, metric):
    spec = METRICS[metric]
    tol = TOL[metric]
    base = [r for r in base_all if spec["keep"](r)]
    nxt = [r for r in next_all if spec["keep"](r)]
    vb, vn = spec["stat"](base), spec["stat"](nxt)
    dh = _tvd(_share(base, lambda r: str(r["start"].hour)), _share(nxt, lambda r: str(r["start"].hour)))
    dr = _tvd(_share(base, _route), _share(nxt, _route))
    tb, tn = _trucks_per_day(base_all), _trucks_per_day(next_all)
    ob = sum(1 for r in base if _is_ore_row(r)) / len(base) if base else 0
    on = sum(1 for r in nxt if _is_ore_row(r)) / len(nxt) if nxt else 0
    dt = abs(tn / tb - 1) if tb else 1
    dm = abs(on - ob)
    checks = [
        dict(id="hour", label="Franja horaria", base=0, next=0, distance=dh, tolerance=tol["hourTvd"], ok=dh <= tol["hourTvd"]),
        dict(id="route", label="Rutas (origen → destino)", base=0, next=0, distance=dr, tolerance=tol["routeTvd"], ok=dr <= tol["routeTvd"]),
        dict(id="trucks", label="Volquetes activos por día", base=tb, next=tn, distance=dt, tolerance=tol["trucksRel"], ok=dt <= tol["trucksRel"]),
        dict(id="material", label="Mezcla de material", base=ob, next=on, distance=dm, tolerance=tol["orePts"], ok=dm <= tol["orePts"]),
    ]
    sb, sn = _summary(base, vb), _summary(nxt, vn)
    diff = vn - vb if vb is not None and vn is not None else None
    out = {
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
        "diffPct": 100 * (vn - vb) / vb if diff is not None and vb != 0 else None,
        "ci95": None,
        "bootstrap": {"B": B, "seed": SEED, "unit": "volquete × guardia × fecha de guardia"},
        "tolerances": tol,
        "checks": checks,
    }
    enough = diff is not None and all(
        p["n"] >= spec["minN"] and p["clusters"] >= spec["minClusters"] and p["days"] >= MIN_DAYS
        for p in (sb, sn)
    )
    if enough:
        cb, cn = _clusters(base), _clusters(nxt)
        rnd = mulberry32(SEED)

        def draw(cs):
            o = []
            for _ in range(len(cs)):
                o.extend(cs[int(rnd() * len(cs))])
            return o

        diffs = []
        for _ in range(B):
            s0 = spec["stat"](draw(cb))
            s1 = spec["stat"](draw(cn))
            diffs.append(s1 - s0)
        diffs.sort()
        out["ci95"] = [diffs[math.floor(0.025 * B)], diffs[math.ceil(0.975 * B) - 1]]
    if not enough:
        v = "insuficiente"
    elif not all(c["ok"] for c in checks):
        v = "no_comparable"
    elif out["ci95"][0] > 0 or out["ci95"][1] < 0:
        improved = diff < 0 if spec["better"] == "lower" else diff > 0
        v = "mejora" if improved else "empeora"
    else:
        v = "sin_diferencia"
    out["verdict"] = v
    out["verdictLabel"], out["meaning"] = VERDICT_TEXT[v]
    return out


def split_at(rows, cutoff_iso):
    cut = datetime.fromisoformat(cutoff_iso)
    return [r for r in rows if r["start"] < cut], [r for r in rows if r["start"] >= cut]


def iso_week(d):
    y, w, _ = d.isocalendar()
    return f"{y}-W{w:02d}"


def psql(sql):
    res = subprocess.run(
        ["psql", "-X", "-w", "-A", "-F", ",", "-P", "pager=off", "-c", sql, DSN],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if res.returncode:
        sys.exit(f"psql failed: {res.stderr.strip()}")
    return res.stdout


def load_db(dfrom, dto):
    where = []
    if dfrom:
        where.append(f"llega_carguio >= '{dfrom}'")
    if dto:
        where.append(f"llega_carguio < '{dto}'::date + 1")
    cond = ("where " + " and ".join(where)) if where else ""
    sql = f"copy (select {', '.join(COLUMNS)} from ciclos {cond} order by ciclo_id) to stdout with csv header"
    return list(csv.DictReader(io.StringIO(psql(sql))))


def telemetry_db(dfrom, dto):
    where = ["true"]
    if dfrom:
        where.append(f"fecha_hora >= '{dfrom}'")
    if dto:
        where.append(f"fecha_hora < '{dto}'::date + 1")
    sql = f"""copy (
      select camion,
        sum(case when dt > 300 then dt else 0 end)/3600.0 gap_hours,
        count(*) - count(cota) null_cota, count(*) n
      from (select camion, cota, extract(epoch from fecha_hora - lag(fecha_hora) over (partition by camion order by fecha_hora)) dt
            from telemetria where {" and ".join(where)}) s
      group by camion order by camion) to stdout with csv header"""
    rows = list(csv.DictReader(io.StringIO(psql(sql))))
    per_truck = [
        {
            "camion": r["camion"],
            "gap_hours": round(float(r["gap_hours"] or 0), 1),
            "no_elevation": int(r["null_cota"]) == int(r["n"]),
        }
        for r in rows
    ]
    return {
        "telemetry_gap_hours_worst_truck": max(
            (t["gap_hours"] for t in per_truck), default=None
        ),
        "trucks_without_elevation": sum(t["no_elevation"] for t in per_truck),
        "telemetry_per_truck": per_truck,
    }


def main():
    ap = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=(
            "Comparability tolerances between periods, per metric (above any of them the "
            "verdict is 'Condiciones no comparables'): hourTvd = max total variation distance "
            "of the start-hour mix; routeTvd = max TVD of the origin -> destination-class mix; "
            "trucksRel = max relative change of active trucks per day; orePts = max change of "
            "the ore share (0-1).\n"
            + "\n".join(f"  {m:20} {t}" for m, t in TOL.items())
            + "\n"
            f"Bootstrap: {B} cluster resamples (truck x crew x shift-date), seed {SEED}. "
            "Minimum per period: rows and clusters per metric (relevo 30/20, others 100/30), "
            f"{MIN_DAYS} days."
        ),
    )
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--csv", help="ciclos CSV with the server's column names")
    src.add_argument(
        "--db",
        action="store_true",
        help="read from the database through the SSH tunnel",
    )
    ap.add_argument("--from", dest="dfrom", help="first day (YYYY-MM-DD), inclusive")
    ap.add_argument("--to", dest="dto", help="last day (YYYY-MM-DD), inclusive")
    ap.add_argument(
        "--telemetry", help="JSON file with telemetry KPIs to embed (CSV mode)"
    )
    ap.add_argument("--label", default="", help="free-text label for this period")
    ap.add_argument(
        "--compare-cutoff",
        help="compare before/after this day (YYYY-MM-DD); 'none' with --baseline-csv",
    )
    ap.add_argument("--baseline-csv", help="baseline cycles CSV (the --csv is the new period)")
    ap.add_argument("--metric", default="all", choices=["all", *METRICS])
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    if a.db:
        raw = load_db(a.dfrom, a.dto)
    else:
        with open(a.csv, encoding="utf-8", newline="") as f:
            raw = list(csv.DictReader(f))
    rows = prepare(raw)
    if a.dfrom:
        rows = [r for r in rows if r["start"].date() >= date.fromisoformat(a.dfrom)]
    if a.dto:
        rows = [r for r in rows if r["start"].date() <= date.fromisoformat(a.dto)]
    if a.compare_cutoff or a.baseline_csv:
        if a.baseline_csv:
            with open(a.baseline_csv, encoding="utf-8", newline="") as f:
                base_rows, next_rows = prepare(list(csv.DictReader(f))), rows
        else:
            base_rows, next_rows = split_at(rows, a.compare_cutoff)
        metrics = list(METRICS) if a.metric == "all" else [a.metric]
        res = {m: compare(base_rows, next_rows, m) for m in metrics}
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(
                {"schema": "brecha.compare.v1", "cutoff": a.compare_cutoff, "results": res},
                f, ensure_ascii=False, indent=1,
            )
        print(f"OK -> {a.out}")
        for m, c in res.items():
            ci = c["ci95"]
            print(
                f"  {m:20} base {c['base']['value']} (n={c['base']['n']}, clusters={c['base']['clusters']})"
                f" -> new {c['next']['value']} (n={c['next']['n']}, clusters={c['next']['clusters']})"
                f"  CI95 {ci}  checks {[(k['id'], round(k['distance'], 3), k['ok']) for k in c['checks']]}"
                f"  => {c['verdictLabel']}"
            )
        return
    if not rows:
        sys.exit("no cycles in the selected period")

    overall = kpis(rows)
    weeks = collections.defaultdict(list)
    for r in rows:
        weeks[iso_week(r["start"])].append(r)
    weekly = [{"week": w, **kpis(v)} for w, v in sorted(weeks.items())]

    telemetry = None
    if a.db:
        telemetry = telemetry_db(a.dfrom, a.dto)
    elif a.telemetry:
        with open(a.telemetry, encoding="utf-8") as f:
            telemetry = json.load(f)
    if telemetry:
        overall.update(
            {
                k: telemetry[k]
                for k in ("telemetry_gap_hours_worst_truck", "trucks_without_elevation")
            }
        )

    out = {
        "schema": "brecha.kpis.v1",
        "label": a.label,
        "source": "db" if a.db else "csv",
        "period": {
            "from": min(r["start"] for r in rows).date().isoformat(),
            "to": max(r["start"] for r in rows).date().isoformat(),
        },
        "overall": overall,
        "weekly": weekly,
        "telemetry_per_truck": (telemetry or {}).get("telemetry_per_truck"),
        "catalogue": CATALOGUE,
    }
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(
        f"OK -> {a.out}: {overall['n_cycles']} cycles, {out['period']['from']}..{out['period']['to']}"
    )
    for k, c in CATALOGUE.items():
        v = overall.get(k)
        if v is None:
            print(f"  {k:34} n/a (needs {c['requires']})")
            continue
        ok = v <= c["target"] if c["direction"] == "max" else v >= c["target"]
        print(
            f"  {k:34} {v:>10} target {'<=' if c['direction'] == 'max' else '>='} {c['target']:<6} {'OK' if ok else 'OFF'}"
        )


if __name__ == "__main__":
    main()
