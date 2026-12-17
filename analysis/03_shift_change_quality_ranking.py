"""Shift-change loss hidden inside cycles, register anti-correlation and ranking inversion,
data-quality inventory.

Input : data/raw/ciclos.csv, data/raw/ciclos_telemetria.csv, data/derived/telemetry_quality.csv
Output: data/derived/*.csv (aggregates only)
Run   : python -I analysis/03_shift_change_quality_ranking.py
"""

import collections
import csv
import pathlib
import re
import statistics as st
from datetime import datetime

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


def rank(xs):
    order = sorted(range(len(xs)), key=lambda i: xs[i])
    r = [0] * len(xs)
    for pos, i in enumerate(order):
        r[i] = pos + 1
    return r


cyc = list(csv.DictReader(open(RAW / "ciclos.csv", encoding="utf-8")))
PH = (
    ("loading", "llega_carguio", "sale_cargado"),
    ("haul_loaded", "sale_cargado", "llega_descarga"),
    ("dump", "llega_descarga", "sale_vacio"),
    ("return_empty", "sale_vacio", "fin"),
)

# ---- Shift boundary: when does `turno` flip? ----------------------------------------
flip = collections.Counter()
by_truck = collections.defaultdict(list)
for r in cyc:
    by_truck[r["camion"]].append(r)
for v in by_truck.values():
    v.sort(key=lambda r: r["llega_carguio"])
    for a, b in zip(v, v[1:]):
        if a["turno"] != b["turno"]:
            flip[ts(b["llega_carguio"]).hour] += 1
print(
    "hour at which `turno` changes between consecutive cycles:",
    dict(flip.most_common(6)),
)

# ---- Phase breakdown: cycles starting in the shift-change hours vs the rest ------------
groups = {"06h": [], "18h": [], "other": []}
for r in cyc:
    h = ts(r["llega_carguio"]).hour
    groups["06h" if h == 6 else "18h" if h == 18 else "other"].append(r)
rows = []
for g, v in groups.items():
    meds = [
        st.median((ts(r[b]) - ts(r[a])).total_seconds() / 60 for r in v)
        for _, a, b in PH
    ]
    means = [
        st.mean((ts(r[b]) - ts(r[a])).total_seconds() / 60 for r in v) for _, a, b in PH
    ]
    rows.append(
        [g, len(v)] + [round(x, 1) for x in meds] + [round(x, 1) for x in means]
    )
    print(
        f"{g:5} n={len(v):5} median phase min {dict(zip([p for p, _, _ in PH], [round(x, 1) for x in meds]))} | mean {[round(x, 1) for x in means]}"
    )
write(
    "shift_change_phases.csv",
    ["group", "n"]
    + [f"median_{p}" for p, _, _ in PH]
    + [f"mean_{p}" for p, _, _ in PH],
    rows,
)

# Loss estimate: cycles started per hour-of-day vs the typical hour
per_hour = collections.Counter(ts(r["llega_carguio"]).hour for r in cyc)
typical = st.median(per_hour[h] for h in range(24) if h not in (6, 18))
lost_cycles = sum(max(0, typical - per_hour[h]) for h in (6, 18))
real = [num(r["toneladas_reales"]) for r in cyc if num(r["toneladas_reales"])]
mean_real = st.mean(real)
extra_min = 0.0
med_all = st.median(
    (ts(r["fin"]) - ts(r["llega_carguio"])).total_seconds() / 60
    for r in groups["other"]
)
for g in ("06h", "18h"):
    extra_min += sum(
        max(0.0, (ts(r["fin"]) - ts(r["llega_carguio"])).total_seconds() / 60 - med_all)
        for r in groups[g]
    )
print(
    f"typical cycles started per clock hour (month) = {typical}; at 06h={per_hour[6]}, 18h={per_hour[18]}; "
    f"cycles lost ~{lost_cycles:.0f} = ~{lost_cycles * mean_real:.0f} real t/month ({100 * lost_cycles / len(cyc):.1f}% of cycles); "
    f"extra time in 06h/18h cycles above the median = {extra_min / 60:.0f} truck-h/month"
)
write(
    "shift_change_loss.csv",
    ["metric", "value"],
    [
        ["typical_cycles_per_hour", typical],
        ["cycles_06h", per_hour[6]],
        ["cycles_18h", per_hour[18]],
        ["lost_cycles_month", round(lost_cycles)],
        ["lost_real_t_month", round(lost_cycles * mean_real)],
        ["extra_truck_hours_month", round(extra_min / 60)],
        ["median_cycle_other_min", round(med_all, 1)],
    ],
)
# per-day consistency of the 06h/18h effect
day_eff = collections.defaultdict(list)
for g in ("06h", "18h"):
    for r in groups[g]:
        day_eff[g].append((ts(r["fin"]) - ts(r["llega_carguio"])).total_seconds() / 60)
print(
    "share of 06h/18h cycles longer than 30 min:",
    {g: round(100 * sum(m > 30 for m in v) / len(v), 1) for g, v in day_eff.items()},
    "vs other:",
    round(
        100
        * sum(
            (ts(r["fin"]) - ts(r["llega_carguio"])).total_seconds() / 60 > 30
            for r in groups["other"]
        )
        / len(groups["other"]),
        1,
    ),
)

# ---- Register vs real: anti-correlation and ranking inversion ---------------------
both = [
    r
    for r in cyc
    if num(r["toneladas"]) is not None and num(r["toneladas_reales"]) is not None
]
x = [num(r["toneladas_reales"]) for r in both]
y = [num(r["toneladas"]) for r in both]
lr = st.linear_regression(x, y)
clean = [(a, b) for a, b in zip(x, y) if a >= 150]
print(
    f"\nregister = {lr.intercept:.2f} + {lr.slope:.4f} * real (all n={len(x)}, corr {st.correlation(x, y):.3f}); "
    f"real>=150 t: corr {st.correlation([a for a, _ in clean], [b for _, b in clean]):.3f} (n={len(clean)}), "
    f"spearman {st.correlation(rank([a for a, _ in clean]), rank([b for _, b in clean])):.3f}"
)
z = sorted(zip(x, y))
dec = []
for i in range(10):
    s = z[i * len(z) // 10 : (i + 1) * len(z) // 10]
    dec.append(
        [
            i + 1,
            len(s),
            round(st.mean(a for a, _ in s), 1),
            round(st.mean(b for _, b in s), 2),
        ]
    )
write(
    "register_vs_real_deciles.csv",
    ["decile_of_real", "n", "mean_real_t", "mean_register_t"],
    dec,
)
for key in ("pala", "carguio"):
    g = collections.defaultdict(list)
    for r in both:
        g[r[key]].append(r)
    g = {k: v for k, v in g.items() if len(v) >= 50}
    ks = sorted(g)
    mr = [st.mean(num(r["toneladas_reales"]) for r in g[k]) for k in ks]
    mg = [st.mean(num(r["toneladas"]) for r in g[k]) for k in ks]
    rho = st.correlation(rank(mr), rank(mg))
    print(f"ranking of {key} by register vs by real: spearman {rho:.2f}")
    order = sorted(zip(ks, mr, mg), key=lambda t: -t[1])
    write(
        f"ranking_{key}_register_vs_real.csv",
        [key, "mean_real_t", "mean_register_t", "rank_by_real", "rank_by_register"],
        [
            [k, round(a, 1), round(b, 2), i + 1, sorted(mg, reverse=True).index(b) + 1]
            for i, (k, a, b) in enumerate(order)
        ],
    )
    for k, a, b in order:
        print(f"   {k:22} real {a:6.1f}  register {b:6.2f}")

# ---- Data-quality inventory ----------------------------------------------------------
tel = {
    r["ciclo_id"]: r
    for r in csv.DictReader(open(RAW / "ciclos_telemetria.csv", encoding="utf-8"))
}
cov = collections.defaultdict(lambda: [0, 0, 0])
for r in cyc:
    t = tel[r["ciclo_id"]]
    c = cov[r["camion"]]
    c[0] += 1
    c[1] += (num(t["n_lleno"]) or 0) == 0 and (num(t["n_vacio"]) or 0) == 0
    c[2] += (num(t["n_lleno"]) or 0) >= 5 and (num(t["n_vacio"]) or 0) >= 5
frentes = {r["frente"] for r in cyc if r["frente"]}
norm = collections.defaultdict(set)
for f in frentes:
    norm[re.sub(r"[-_\s]", "", f).upper()].add(f)
dq = [
    ["cycles_total", len(cyc)],
    ["cycles_without_register_t", sum(1 for r in cyc if not r["toneladas"])],
    ["cycles_without_real_t", sum(1 for r in cyc if not r["toneladas_reales"])],
    ["cycles_real_t_zero", sum(1 for r in cyc if num(r["toneladas_reales"]) == 0)],
    ["cycles_without_operator", sum(1 for r in cyc if not r["operador"].strip())],
    ["cycles_without_frente", sum(1 for r in cyc if not r["frente"].strip())],
    ["frente_distinct_names", len(frentes)],
    ["frente_names_after_normalizing", len(norm)],
    ["frente_groups_with_variants", sum(1 for v in norm.values() if len(v) > 1)],
]
for k, (n, none, good) in sorted(cov.items()):
    dq += [
        [f"{k}_cycles", n],
        [f"{k}_cycles_no_telemetry", none],
        [f"{k}_cycles_telemetry_usable", good],
    ]
write("data_quality_cycles.csv", ["metric", "value"], dq)
print("\ndata quality:")
for row in dq:
    print("  ", row)
print("frente variant groups:", {k: sorted(v) for k, v in norm.items() if len(v) > 1})
for r in csv.DictReader(open(OUT / "telemetry_quality.csv", encoding="utf-8")):
    print("  telemetry", r)
