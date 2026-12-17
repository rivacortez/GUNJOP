"""Scale validation via fuel, fuel cost of extra weight, queues, stoppages, shift change, speed.

Input : data/raw/ciclos.csv, data/raw/ciclos_telemetria.csv, data/derived/gaps_engine_state.csv
Output: data/derived/*.csv (aggregates only)
Run   : python -I analysis/02_fuel_time_speed.py
"""

import collections
import csv
import pathlib
import statistics as st
from datetime import datetime, timedelta

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data" / "raw", ROOT / "data" / "derived"


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def ts(v):
    return datetime.fromisoformat(v[:26]) if v else None


def write(name, header, rows):
    with open(OUT / name, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def q(vals, p):
    v = sorted(vals)
    return v[min(len(v) - 1, int(p * (len(v) - 1)))]


def ols(X, y):
    """Least squares via normal equations; returns coefficients and residuals."""
    k = len(X[0])
    A = [[sum(x[i] * x[j] for x in X) for j in range(k)] for i in range(k)]
    b = [sum(x[i] * yy for x, yy in zip(X, y)) for i in range(k)]
    for i in range(k):
        for j in range(i + 1, k):
            m = A[j][i] / A[i][i]
            for c in range(i, k):
                A[j][c] -= m * A[i][c]
            b[j] -= m * b[i]
    s = [0.0] * k
    for i in reversed(range(k)):
        s[i] = (b[i] - sum(A[i][c] * s[c] for c in range(i + 1, k))) / A[i][i]
    res = [yy - sum(si * xi for si, xi in zip(s, x)) for x, yy in zip(X, y)]
    return s, res


cyc = {
    r["ciclo_id"]: r for r in csv.DictReader(open(RAW / "ciclos.csv", encoding="utf-8"))
}
tel = list(csv.DictReader(open(RAW / "ciclos_telemetria.csv", encoding="utf-8")))
for t in tel:
    for k in list(t):
        if k not in ("ciclo_id", "camion", "pala", "carguio", "descarga", "turno"):
            t[k] = num(t[k])

# ---- 4. Fuel vs payload (fixed effects: truck x origin x destination) -----------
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


def cluster_key(d):
    """truck x crew (turno) x shift-date (date of loading start - 7 h): trips in the same
    cluster share driver, route and conditions, so they are not independent."""
    start = datetime.fromisoformat(cyc[d["ciclo_id"]]["llega_carguio"][:26])
    return (d["camion"], d.get("turno") or cyc[d["ciclo_id"]]["turno"], (start - timedelta(hours=7)).date())


def inv(A):
    """Inverse of a small square matrix (Gauss-Jordan)."""
    k = len(A)
    M = [list(r) + [1.0 if i == j else 0.0 for j in range(k)] for i, r in enumerate(A)]
    for i in range(k):
        p = M[i][i]
        M[i] = [x / p for x in M[i]]
        for j in range(k):
            if j != i:
                f = M[j][i]
                M[j] = [a - f * b for a, b in zip(M[j], M[i])]
    return [r[k:] for r in M]


def fe(y_key, x_keys, data):
    """Within (fixed-effects) estimator, FE = truck x origin x destination.
    Returns slope of the first regressor, naive 95 % half-width (the original, which
    assumed independent trips), cluster-robust (CR1) 95 % half-width, n and clusters."""
    g = collections.defaultdict(list)
    for d in data:
        g[(d["camion"], d["carguio"], d["descarga"])].append(d)
    X, y, cl = [], [], []
    for v in g.values():
        if len(v) < 30:
            continue
        m = {c: st.mean(d[c] for d in v) for c in x_keys + [y_key]}
        for d in v:
            X.append([d[c] - m[c] for c in x_keys])
            y.append(d[y_key] - m[y_key])
            cl.append(cluster_key(d))
    b, res = ols(X, y)
    n, k = len(y), len(x_keys)
    vx = sum(x[0] ** 2 for x in X)
    se_naive = (sum(r * r for r in res) / (n - k) / vx) ** 0.5
    # Cluster-robust sandwich: (X'X)^-1 [sum_g (X_g'u_g)(X_g'u_g)'] (X'X)^-1, CR1 correction.
    XtX_inv = inv([[sum(x[i] * x[j] for x in X) for j in range(k)] for i in range(k)])
    score = collections.defaultdict(lambda: [0.0] * k)
    for x, r, c in zip(X, res, cl):
        sc = score[c]
        for i in range(k):
            sc[i] += x[i] * r
    meat = [[sum(s[i] * s[j] for s in score.values()) for j in range(k)] for i in range(k)]
    G = len(score)
    corr = G / (G - 1) * (n - 1) / (n - k)
    V = [[corr * sum(XtX_inv[i][a] * meat[a][c] * XtX_inv[c][j] for a in range(k) for c in range(k)) for j in range(k)] for i in range(k)]
    se_cl = V[0][0] ** 0.5
    return b[0], 1.96 * se_naive, 1.96 * se_cl, n, G


slope, ci_naive, ci, n_fe, g_fe = fe("fuel_lleno", ["toneladas_reales", "dist_lleno"], ok)
p_slope, p_ci_naive, p_ci, _, _ = fe("fuel_vacio", ["toneladas_reales", "dist_vacio"], ok)
print(
    f"fuel slope CI95 half-width: naive {ci_naive:.4f} -> clustered {ci:.4f} ({g_fe} clusters truck x crew x shift-date); "
    f"placebo naive {p_ci_naive:.4f} -> clustered {p_ci:.4f}"
)
mean_fuel = st.mean(d["fuel_lleno"] for d in ok)
gap_total = sum(
    float(r["toneladas_reales"]) - float(r["toneladas"])
    for r in cyc.values()
    if r["toneladas"] and r["toneladas_reales"]
)
gap_trip = gap_total / sum(
    1 for r in cyc.values() if r["toneladas"] and r["toneladas_reales"]
)
print(f"usable cycles={len(ok)}; FE sample n={n_fe}")
print(
    f"loaded-leg fuel slope = {slope:.4f} +/- {ci:.4f} units per real tonne; placebo (empty leg) = {p_slope:.4f} +/- {p_ci:.4f}"
)
print(f"mean loaded-leg fuel = {mean_fuel:.2f} units; gap per trip = {gap_trip:.2f} t")
lo_s, hi_s = slope - ci, slope + ci
print(
    f"extra loaded-leg fuel for the gap above register: per trip {slope * gap_trip:.2f} ({lo_s * gap_trip:.2f}..{hi_s * gap_trip:.2f}) units "
    f"= {100 * slope * gap_trip / mean_fuel:.1f}% ({100 * lo_s * gap_trip / mean_fuel:.1f}..{100 * hi_s * gap_trip / mean_fuel:.1f}%); "
    f"month total {slope * gap_total:.0f} ({lo_s * gap_total:.0f}..{hi_s * gap_total:.0f}) units"
)
# same-route payload quartiles
g = collections.defaultdict(list)
for d in ok:
    g[(d["camion"], d["carguio"], d["descarga"])].append(d)
lo, hi = [], []
for v in g.values():
    if len(v) < 40:
        continue
    v = sorted(v, key=lambda d: d["toneladas_reales"])
    k = len(v) // 4
    lo += [d["fuel_lleno"] / d["dist_lleno"] for d in v[:k]]
    hi += [d["fuel_lleno"] / d["dist_lleno"] for d in v[-k:]]
print(
    f"same route fuel/km: light quartile {st.median(lo):.3f} vs heavy {st.median(hi):.3f} (+{100 * (st.median(hi) / st.median(lo) - 1):.1f}%), n={len(lo)}+{len(hi)}"
)
write(
    "fuel_vs_payload.csv",
    ["metric", "value"],
    [
        ["fe_slope_fuel_per_t", round(slope, 4)],
        ["fe_slope_ci95", round(ci, 4)],
        ["fe_slope_ci95_naive", round(ci_naive, 4)],
        ["fe_n", n_fe],
        ["fe_clusters", g_fe],
        ["placebo_slope", round(p_slope, 4)],
        ["placebo_ci95", round(p_ci, 4)],
        ["placebo_ci95_naive", round(p_ci_naive, 4)],
        ["mean_loaded_fuel", round(mean_fuel, 2)],
        ["gap_t_per_trip", round(gap_trip, 2)],
        ["extra_fuel_month_units", round(slope * gap_total)],
        ["extra_fuel_month_low", round(lo_s * gap_total)],
        ["extra_fuel_month_high", round(hi_s * gap_total)],
        ["fuel_per_km_light_q", round(st.median(lo), 3)],
        ["fuel_per_km_heavy_q", round(st.median(hi), 3)],
    ],
)

# ---- 5. Queues: dump phase at crushers vs waste dumps; loading phase vs loader best decile --------
dump = collections.defaultdict(list)
load = collections.defaultdict(list)
for r in cyc.values():
    a, b, c = ts(r["llega_descarga"]), ts(r["sale_vacio"]), ts(r["llega_carguio"])
    dump[r["descarga"]].append(((b - a).total_seconds() / 60, a.hour))
    load[r["pala"]].append(((ts(r["sale_cargado"]) - c).total_seconds() / 60, c.hour))
base = st.median([m for d, v in dump.items() if d.startswith("BOT") for m, _ in v])
print(f"\nwaste-dump median dump time (baseline) = {base:.2f} min")
rows = []
for d in ("CHANCADORA_OXI", "CHANCADORA_SUL"):
    v = dump[d]
    excess = [max(0.0, m - base) for m, _ in v]
    by_h = collections.defaultdict(list)
    for (m, h), e in zip(v, excess):
        by_h[h].append(e)
    print(
        f"{d}: n={len(v)} median={st.median(m for m, _ in v):.1f} p90={q([m for m, _ in v], 0.9):.1f} min; "
        f"excess over baseline = {sum(excess) / 60:.0f} truck-h/month; worst hours: "
        f"{sorted(((round(st.mean(x), 1), h) for h, x in by_h.items() if len(x) >= 10), reverse=True)[:4]}"
    )
    for h in sorted(by_h):
        rows.append(
            [
                d,
                h,
                len(by_h[h]),
                round(st.mean(by_h[h]), 2),
                round(sum(by_h[h]) / 60, 1),
            ]
        )
write(
    "crusher_queue_by_hour.csv",
    ["crusher", "hour", "n", "mean_excess_min", "excess_truck_hours"],
    rows,
)
rows = []
tot_q = 0
for p, v in sorted(load.items()):
    mins = [m for m, _ in v]
    p10 = q(mins, 0.10)
    excess = sum(max(0.0, m - p10) for m in mins) / 60
    tot_q += excess
    rows.append(
        [
            p,
            len(v),
            round(p10, 2),
            round(st.median(mins), 2),
            round(q(mins, 0.9), 2),
            round(excess, 1),
        ]
    )
write(
    "loading_time_by_loader.csv",
    ["pala", "n", "p10_min", "median_min", "p90_min", "truck_hours_above_p10"],
    rows,
)
print(
    f"loading phase: truck-hours above each loader's p10 = {tot_q:.0f} (upper bound for queue + slow loading)"
)
for r in rows:
    print("  ", r)

# ---- 6a. Long gaps between cycles (truck out of the cycle) ----------------------
gaps = list(csv.DictReader(open(OUT / "gaps_engine_state.csv", encoding="utf-8")))
tot = sum(num(g["gap_min"]) for g in gaps) / 60
on = sum(num(g["sec_idle_on"]) or 0 for g in gaps) / 3600
off = sum(num(g["sec_off"]) or 0 for g in gaps) / 3600
mov = sum(num(g["sec_moving"]) or 0 for g in gaps) / 3600
cov = sum(num(g["sec_covered"]) or 0 for g in gaps) / 3600
fuel = sum(num(g["fuel"]) or 0 for g in gaps)
print(
    f"\nlong gaps (>10 min) between cycles: n={len(gaps)} total={tot:.0f} truck-h; median gap={st.median(num(g['gap_min']) for g in gaps) / 60:.1f} h; "
    f"telemetry covers {cov:.0f} h: engine-on parked {on:.0f} h, off/no-flow {off:.0f} h, moving {mov:.0f} h; fuel in gaps {fuel:.0f} units"
)
win = collections.defaultdict(lambda: [0, 0.0, 0.0, 0.0])


def window(h):
    return (
        "07-09"
        if h in (7, 8)
        else "19-21"
        if h in (19, 20)
        else "11-13"
        if h in (11, 12)
        else "other"
    )


for g in gaps:
    w = win[window(ts(g["gap_start"]).hour)]
    w[0] += 1
    w[1] += num(g["gap_min"]) / 60
    w[2] += (num(g["sec_idle_on"]) or 0) / 3600
    w[3] += num(g["fuel"]) or 0
write(
    "gaps_by_window.csv",
    ["window", "n_gaps", "truck_hours", "engine_on_parked_hours", "fuel_units"],
    [[k] + [round(x, 1) for x in v] for k, v in sorted(win.items())],
)
print("  by window:", {k: [round(x, 1) for x in v] for k, v in sorted(win.items())})

# ---- 6b. Shift change inside cycles: cycle time by start hour ---------------------
by_h = collections.defaultdict(list)
for r in cyc.values():
    s = ts(r["llega_carguio"])
    by_h[s.hour].append((ts(r["fin"]) - s).total_seconds() / 60)
overall = st.median(m for v in by_h.values() for m in v)
rows = [
    [
        h,
        len(v),
        round(st.median(v), 1),
        round(st.mean(v), 1),
        round(sum(max(0, m - overall) for m in v) / 60, 1),
    ]
    for h, v in sorted(by_h.items())
]
write(
    "cycle_time_by_hour.csv",
    ["start_hour", "n", "median_min", "mean_min", "truck_hours_above_overall_median"],
    rows,
)
print(f"\ncycle time by start hour (overall median {overall:.1f} min):")
for r in rows:
    print("  ", r)
idle_load = sum(t["idle_carguio"] or 0 for t in tel) / 60
fuel_load = sum(t["fuel_carguio"] or 0 for t in tel)
print(
    f"engine-on stationary inside loading window: {idle_load:.0f} h, fuel there {fuel_load:.0f} units (includes actual loading)"
)

# ---- 7. Speed ------------------------------------------------------------------
seg = collections.defaultdict(list)
for t in tel:
    for leg, dz, vm in (
        ("loaded", t["dz_lleno"], t["vmax_lleno"]),
        ("empty", t["dz_vacio"], t["vmax_vacio"]),
    ):
        if vm is None or dz is None:
            continue
        slope_dir = "uphill" if dz > 15 else "downhill" if dz < -15 else "flat"
        seg[(leg, slope_dir)].append(vm)
rows = []
for k, v in sorted(seg.items()):
    rows.append(
        [
            k[0],
            k[1],
            len(v),
            q(v, 0.5),
            q(v, 0.9),
            q(v, 0.99),
            max(v),
            sum(x >= 50 for x in v),
            sum(x >= 60 for x in v),
        ]
    )
write(
    "speed_by_leg.csv",
    [
        "leg",
        "grade",
        "n",
        "p50_vmax",
        "p90_vmax",
        "p99_vmax",
        "max_vmax",
        "n_vmax_ge_50",
        "n_vmax_ge_60",
    ],
    rows,
)
print("\nmax speed per leg (km/h assumed):")
for r in rows:
    print("  ", r)
