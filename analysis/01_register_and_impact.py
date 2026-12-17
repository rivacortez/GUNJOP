"""Register vs real tonnage: how the register is built, impact by origin/destination/time,
overload profile, and (anonymized) operator spread.

Input : data/raw/ciclos.csv, data/raw/ciclos_telemetria.csv
Output: data/derived/*.csv (aggregates only; operator names replaced by OP-### IDs)
Run   : python -I analysis/01_register_and_impact.py
"""

import collections
import csv
import pathlib
import statistics as st
from datetime import datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
RAW, OUT = ROOT / "data" / "raw", ROOT / "data" / "derived"
OUT.mkdir(parents=True, exist_ok=True)


def num(v):
    return float(v) if v not in ("", None) else None


def ts(v):
    return datetime.fromisoformat(v[:26]) if v else None


def dest_type(d):
    if d.startswith("CHANCADORA"):
        return d  # keep each crusher separate
    for p in ("STK", "BOT", "DIQ", "IPT", "IP_", "DES_"):
        if d.startswith(p):
            return {"IP_": "IPT", "DES_": "BOT"}.get(p, p)
    return "OTHER"


def write(name, header, rows):
    with open(OUT / name, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)


def corr(xs, ys):
    mx, my = st.mean(xs), st.mean(ys)
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    sxx = sum((x - mx) ** 2 for x in xs)
    syy = sum((y - my) ** 2 for y in ys)
    return sxy / (sxx * syy) ** 0.5 if sxx and syy else float("nan")


cyc = list(csv.DictReader(open(RAW / "ciclos.csv", encoding="utf-8")))
for r in cyc:
    r["reg"], r["real"] = num(r["toneladas"]), num(r["toneladas_reales"])
    r["start"] = ts(r["llega_carguio"])
    r["dtype"] = dest_type(r["descarga"])
both = [r for r in cyc if r["reg"] is not None and r["real"] is not None]
print(f"cycles={len(cyc)} with both tonnages={len(both)}")


def agg(rows):
    reg = sum(r["reg"] for r in rows)
    real = sum(r["real"] for r in rows)
    n = len(rows)
    ratio = [r["real"] / r["reg"] for r in rows]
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


COLS = [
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
]


def table(key_fn, rows, name, label):
    g = collections.defaultdict(list)
    for r in rows:
        g[key_fn(r)].append(r)
    out = []
    for k, v in sorted(g.items(), key=lambda kv: -len(kv[1])):
        a = agg(v)
        out.append(
            [k] + [round(a[c], 2) if isinstance(a[c], float) else a[c] for c in COLS]
        )
    write(name, [label] + COLS, out)
    return out


def show(title, out, limit=12):
    print(f"\n== {title} ==")
    for row in out[:limit]:
        print(
            f"  {str(row[0]):24} n={row[1]:5} reg={row[2]:10.0f} real={row[3]:10.0f} gap={row[4]:9.0f} "
            f"({row[5]:6.1f}%) >110={row[8]:5.1f}% >120={row[9]:4.1f}% <90={row[10]:4.1f}%"
        )


# 1. Impact -----------------------------------------------------------------
total = agg(both)
write(
    "impact_total.csv",
    COLS,
    [[round(total[c], 2) if isinstance(total[c], float) else total[c] for c in COLS]],
)
print(
    "TOTAL", {k: round(v, 1) if isinstance(v, float) else v for k, v in total.items()}
)
show(
    "by origin (carguio)",
    table(lambda r: r["carguio"], both, "impact_by_origin.csv", "carguio"),
)
show(
    "by destination type",
    table(
        lambda r: r["dtype"], both, "impact_by_destination_type.csv", "destination_type"
    ),
)
show("by loader", table(lambda r: r["pala"], both, "impact_by_loader.csv", "pala"))
show(
    "by origin x loader",
    table(
        lambda r: f"{r['carguio']} | {r['pala']}",
        both,
        "impact_by_origin_loader.csv",
        "origin_loader",
    ),
    25,
)
wk = table(
    lambda r: r["start"].strftime("%G-W%V"), both, "impact_by_week.csv", "iso_week"
)
show("by ISO week", sorted(wk))
table(lambda r: r["start"].date().isoformat(), both, "impact_by_day.csv", "day")
table(
    lambda r: (r["dtype"], r["start"].date().isoformat()),
    [r for r in both if r["dtype"].startswith("CHANCADORA")],
    "impact_crusher_by_day.csv",
    "crusher_day",
)

# Ore vs waste: crushers + stockpiles = ore; BOT/DIQ = waste (assumption, from naming)
ore = [r for r in both if r["dtype"].startswith("CHANCADORA") or r["dtype"] == "STK"]
waste = [r for r in both if r["dtype"] in ("BOT", "DIQ")]
for lbl, rows in (("ORE (crushers+stockpiles)", ore), ("WASTE (dumps+DIQ)", waste)):
    a = agg(rows)
    print(
        f"{lbl}: n={a['n']} reg={a['reg_t']:.0f} real={a['real_t']:.0f} gap={a['gap_t']:.0f} ({a['gap_pct']:.1f}%)"
    )

# 2. How the register is built ------------------------------------------------
print("\n== register value drivers ==")
regs = [r["reg"] for r in both]
print(
    f"register: mean={st.mean(regs):.2f} sd={st.stdev(regs):.2f} min={min(regs)} max={max(regs)} distinct={len(set(regs))}"
)
print(f"corr(register, real) overall = {corr(regs, [r['real'] for r in both]):.3f}")
rows_drv = []
for key in ("carguio", "pala", "camion", "turno", "dtype"):
    g = collections.defaultdict(list)
    for r in both:
        g[r[key]].append(r)
    means = {k: st.mean(x["reg"] for x in v) for k, v in g.items() if len(v) >= 30}
    sds = {k: st.stdev(x["reg"] for x in v) for k, v in g.items() if len(v) >= 30}
    within_corr = {
        k: corr([x["reg"] for x in v], [x["real"] for x in v])
        for k, v in g.items()
        if len(v) >= 30
    }
    spread = max(means.values()) - min(means.values())
    print(
        f"  by {key:8}: group means span {spread:.2f} t; within-group sd {min(sds.values()):.2f}-{max(sds.values()):.2f}; "
        f"within corr(reg,real) {min(within_corr.values()):.2f}..{max(within_corr.values()):.2f}"
    )
    for k in means:
        rows_drv.append(
            [
                key,
                k,
                len(g[k]),
                round(means[k], 2),
                round(sds[k], 2),
                round(within_corr[k], 3),
            ]
        )
write(
    "register_drivers.csv",
    ["dimension", "value", "n", "mean_register", "sd_register", "corr_register_real"],
    rows_drv,
)
# over time
wk_reg = collections.defaultdict(list)
for r in both:
    wk_reg[r["start"].strftime("%G-W%V")].append(r["reg"])
print(
    "  register weekly mean:",
    {k: round(st.mean(v), 2) for k, v in sorted(wk_reg.items())},
)

# 3. Overload profile ----------------------------------------------------------
over120 = [r for r in both if r["real"] > 1.2 * r["reg"]]
c = collections.Counter(r["carguio"] for r in over120)
print(f"\n== >120% trips: {len(over120)}; by origin:", dict(c.most_common()))
under90 = [r for r in both if r["real"] < 0.9 * r["reg"]]
c = collections.Counter(r["carguio"] for r in under90)
print(f"== <90% trips: {len(under90)}; by origin:", dict(c.most_common()))
zero = [r for r in cyc if r["real"] == 0]
print(
    f"== real == 0: {len(zero)}; origins:",
    dict(collections.Counter(r["carguio"] for r in zero)),
)
noreg = [r for r in cyc if r["reg"] is None]
print(
    f"== no register: {len(noreg)}; real tonnes on them: {sum(r['real'] or 0 for r in noreg):.0f}; origins:",
    dict(collections.Counter(r["carguio"] for r in noreg)),
)

# 9. Operators (anonymized) -------------------------------------------------------
names = sorted({r["operador"] for r in cyc if r["operador"]})
anon = {n: f"OP-{i + 1:03d}" for i, n in enumerate(names)}
tel = {
    r["ciclo_id"]: r
    for r in csv.DictReader(open(RAW / "ciclos_telemetria.csv", encoding="utf-8"))
}
route = collections.Counter((r["carguio"], r["descarga"]) for r in both).most_common(1)[
    0
][0]
op = collections.defaultdict(list)
for r in both:
    if (r["carguio"], r["descarga"]) == route and r["operador"]:
        op[anon[r["operador"]]].append(r)
rows_op = []
for k, v in op.items():
    if len(v) < 30:
        continue
    cyc_min = [(ts(x["fin"]) - x["start"]).total_seconds() / 60 for x in v]
    fk = []
    for x in v:
        t = tel.get(x["ciclo_id"])
        if (
            t
            and num(t["fuel_lleno"])
            and num(t["dist_lleno"])
            and num(t["dist_lleno"]) > 0.3
            and num(t["fuel_vacio"])
            and num(t["dist_vacio"])
            and num(t["dist_vacio"]) > 0.3
        ):
            fk.append(
                (num(t["fuel_lleno"]) + num(t["fuel_vacio"]))
                / (num(t["dist_lleno"]) + num(t["dist_vacio"]))
            )
    rows_op.append(
        [
            k,
            len(v),
            round(st.mean(x["real"] for x in v), 1),
            round(st.median(cyc_min), 1),
            len(fk),
            round(st.median(fk), 3) if len(fk) >= 15 else None,
        ]
    )
rows_op.sort(key=lambda r: r[3])
write(
    "operators_main_route_anon.csv",
    [
        "operator_id",
        "n_cycles",
        "mean_real_t",
        "median_cycle_min",
        "n_fuel",
        "median_fuel_per_km",
    ],
    rows_op,
)
print(f"\n== operators on main route {route} (>=30 cycles): {len(rows_op)}")
for r in rows_op:
    print("  ", r)
