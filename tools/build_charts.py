"""Build the documentation charts (PNG, 1600 px wide) from aggregate CSVs.

Reads ONLY data/derived/*.csv (publish-safe aggregates). Never touches data/raw.
Run: python tools/build_charts.py
"""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DER = ROOT / "data" / "derived"
OUT = ROOT / "docs" / "img"
OUT.mkdir(parents=True, exist_ok=True)

# Validated categorical slots (dataviz reference palette, light surface).
BLUE = "#257de0"  # scale-measured
ORANGE = "#f47230"  # register / highlight
GRAY = "#b9bec6"  # de-emphasised context
INK = "#191919"
INK2 = "#666666"
GRID = "#e6e8eb"
SRC = "Fuente: ciclos, mes analizado (15-ago a 15-sep 2026); agregados"

W, DPI = 16, 100  # 1600 px wide
plt.rcParams.update(
    {
        "font.family": "DejaVu Sans",
        "font.size": 12,
        "text.color": INK,
        "axes.edgecolor": GRID,
        "axes.labelcolor": INK2,
        "xtick.color": INK2,
        "ytick.color": INK2,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "figure.facecolor": "white",
        "axes.facecolor": "white",
    }
)


def num(x, d=0):
    """Format with Peruvian convention: comma thousands, dot decimals."""
    return f"{x:,.{d}f}"


def clean(ax, grid_axis="y"):
    ax.grid(axis=grid_axis, color=GRID, lw=0.8)
    ax.set_axisbelow(True)
    ax.spines["left"].set_color(GRID)
    ax.spines["bottom"].set_color(GRID)


def header(fig, title, sub):
    fig.text(0.04, 0.955, title, fontsize=19, weight="bold", ha="left", va="top")
    fig.text(0.04, 0.905, sub, fontsize=12.5, color=INK2, ha="left", va="top")


def footer(fig, extra=""):
    fig.text(0.04, 0.02, SRC + extra, fontsize=10.5, color=INK2, ha="left")


def save(fig, name):
    fig.savefig(OUT / name, dpi=DPI, facecolor="white")
    plt.close(fig)


def kv(df):
    return dict(zip(df["metric"], df["value"]))


# ---------------------------------------------------------------- 01
def chart1():
    tot = pd.read_csv(DER / "impact_total.csv").iloc[0]
    wk = pd.read_csv(DER / "impact_by_week.csv").sort_values("iso_week")
    dec = pd.read_csv(DER / "register_vs_real_deciles.csv")

    fig = plt.figure(figsize=(W, 7.4))
    gs = fig.add_gridspec(
        1,
        3,
        width_ratios=[0.8, 1.25, 1.25],
        left=0.05,
        right=0.98,
        top=0.78,
        bottom=0.22,
        wspace=0.28,
    )
    header(
        fig,
        "La balanza del camión midió 10.7 % más que el registro de despacho",
        "Toneladas registradas vs medidas por la balanza; "
        + SRC.replace("Fuente: ", "fuente: "),
    )

    # Panel A: total
    ax = fig.add_subplot(gs[0])
    vals = [tot.reg_t / 1000, tot.real_t / 1000]
    ax.bar([0, 1], vals, color=[ORANGE, BLUE], width=0.62)
    for x, v in zip([0, 1], vals):
        ax.text(x, v + 30, f"{num(v)} kt", ha="center", fontsize=12.5, weight="bold")
    ax.set_xticks([0, 1], ["Registro", "Balanza"])
    ax.set_ylim(0, 2400)
    ax.set_ylabel("kt en el mes")
    ax.annotate(
        f"+{num(tot.gap_t / 1000, 1)} kt\n(+{tot.gap_pct:.1f} %)",
        xy=(1, vals[1] * 0.55),
        ha="center",
        fontsize=13,
        color="white",
        weight="bold",
    )
    ax.set_title("Total del mes", loc="left", fontsize=13, weight="bold")
    clean(ax)

    # Panel B: gap per week
    ax = fig.add_subplot(gs[1])
    labels = [w.split("-")[1] for w in wk.iso_week]
    colors = [BLUE if n > 1000 else GRAY for n in wk.n]
    ax.bar(labels, wk.gap_pct, color=colors, width=0.62)
    for i, (g, n) in enumerate(zip(wk.gap_pct, wk.n)):
        ax.text(i, g + 0.25, f"{g:.1f} %", ha="center", fontsize=12, weight="bold")
    ax.set_ylim(0, 14)
    ax.set_ylabel("Brecha balanza vs registro (%)")
    ax.set_title(
        "Brecha por semana: 9.0 % a 11.3 %", loc="left", fontsize=13, weight="bold"
    )
    ax.text(
        0.0,
        -0.2,
        "Gris: semanas parciales (W33 y W38, menos de 600 ciclos)",
        transform=ax.transAxes,
        fontsize=10.5,
        color=INK2,
    )
    clean(ax)

    # Panel C: deciles
    ax = fig.add_subplot(gs[2])
    ax.plot(dec.decile_of_real, dec.mean_real_t, color=BLUE, lw=2, marker="o", ms=7)
    ax.plot(
        dec.decile_of_real, dec.mean_register_t, color=ORANGE, lw=2, marker="o", ms=7
    )
    ax.text(
        10.15,
        dec.mean_real_t.iloc[-1],
        f"Balanza\n{dec.mean_real_t.iloc[-1]:.0f} t",
        color=INK,
        fontsize=11.5,
        va="center",
    )
    ax.text(
        10.15,
        dec.mean_register_t.iloc[-1],
        f"Registro\n{dec.mean_register_t.iloc[-1]:.0f} t",
        color=INK,
        fontsize=11.5,
        va="center",
    )
    ax.set_xlim(0.7, 11.6)
    ax.set_ylim(195, 260)
    ax.set_xticks(range(1, 11))
    ax.set_xlabel("Decil de carga medida por la balanza (1 = más liviano)")
    ax.set_ylabel("t por viaje (media del decil)")
    ax.set_title(
        "Más pesa el viaje, menos registra", loc="left", fontsize=13, weight="bold"
    )
    ax.text(
        0.22,
        0.03,
        "Spearman registro vs balanza: -0.63\n(sin lecturas < 150 t; ver FINDINGS)",
        transform=ax.transAxes,
        fontsize=10.5,
        color=INK2,
    )
    clean(ax)

    footer(
        fig,
        f". n = {num(tot.n)} ciclos con ambos valores. La balanza mide variaciones; "
        "su calibración absoluta está pendiente de verificación.",
    )
    save(fig, "01-registro-vs-balanza.png")
    return tot, wk, dec


# ---------------------------------------------------------------- 02
def chart2():
    d = pd.read_csv(DER / "impact_by_destination_type.csv").set_index(
        "destination_type"
    )
    names = {"CHANCADORA_OXI": "Chancadora OXI", "CHANCADORA_SUL": "Chancadora SUL"}
    fig = plt.figure(figsize=(W, 6.8))
    gs = fig.add_gridspec(1, 1, left=0.07, right=0.96, top=0.76, bottom=0.17)
    header(
        fig,
        "Las chancadoras recibieron 10.8 % a 13.5 % más mineral que el registrado",
        "Toneladas por chancadora: registro vs balanza; "
        + SRC.replace("Fuente: ", "fuente: "),
    )
    ax = fig.add_subplot(gs[0])
    bw = 0.34
    for i, k in enumerate(names):
        r, m = d.loc[k, "reg_t"] / 1000, d.loc[k, "real_t"] / 1000
        ax.bar(i - bw / 2 - 0.01, r, bw, color=ORANGE)
        ax.bar(i + bw / 2 + 0.01, m, bw, color=BLUE)
        ax.text(
            i - bw / 2 - 0.01, r + 4, f"Registro\n{r:.1f} kt", ha="center", fontsize=12
        )
        ax.text(
            i + bw / 2 + 0.01, m + 4, f"Balanza\n{m:.1f} kt", ha="center", fontsize=12
        )
        ax.text(
            i,
            -52,
            f"+{m - r:.1f} kt (+{d.loc[k, 'gap_pct']:.1f} %)",
            ha="center",
            fontsize=13,
            weight="bold",
            clip_on=False,
        )
    ax.set_xticks(range(2), [names[k] for k in names])
    ax.tick_params(axis="x", pad=8)
    ax.set_ylim(0, 290)
    ax.set_ylabel("kt en el mes")
    clean(ax)
    footer(fig, ". Mineral clasificado por nombre de destino (supuesto).")
    save(fig, "02-chancadoras.png")
    return d.loc[list(names)]


# ---------------------------------------------------------------- 03
def chart3():
    h = pd.read_csv(DER / "cycle_time_by_hour.csv")
    ph = pd.read_csv(DER / "shift_change_phases.csv").set_index("group")
    loss = kv(pd.read_csv(DER / "shift_change_loss.csv"))

    fig = plt.figure(figsize=(W, 7.2))
    gs = fig.add_gridspec(
        1,
        2,
        width_ratios=[2.3, 1],
        left=0.05,
        right=0.98,
        top=0.76,
        bottom=0.14,
        wspace=0.16,
    )
    header(
        fig,
        "El cambio de turno se esconde dentro del ciclo: 06 h y 18 h duran el doble",
        "Mediana de ciclo por hora de inicio y mediana del retorno vacío; "
        + SRC.replace("Fuente: ", "fuente: "),
    )

    ax = fig.add_subplot(gs[0])
    cols = [ORANGE if x in (6, 18) else BLUE for x in h.start_hour]
    ax.bar(h.start_hour, h.median_min, color=cols, width=0.72)
    for x, v in zip(h.start_hour, h.median_min):
        if x in (6, 18):
            ax.text(x, v + 0.8, f"{v:.1f} min", ha="center", fontsize=12, weight="bold")
    ax.axhline(loss["median_cycle_other_min"], color=INK2, lw=1, ls="--")
    ax.text(
        23.6,
        loss["median_cycle_other_min"] + 0.8,
        f"Resto de horas: {loss['median_cycle_other_min']:.0f} min",
        ha="right",
        fontsize=11,
        color=INK2,
    )
    ax.set_xticks(range(0, 24, 2), [f"{x:02d}" for x in range(0, 24, 2)])
    ax.set_xlabel("Hora de inicio del ciclo")
    ax.set_ylabel("Mediana del ciclo (min)")
    ax.set_ylim(0, 47)
    ax.set_title(
        "Ciclo por hora de inicio (el turno cambia a las 07 h y 19 h)",
        loc="left",
        fontsize=13,
        weight="bold",
    )
    clean(ax)

    ax = fig.add_subplot(gs[1])
    keys = ["06h", "18h", "other"]
    labs = ["06 h", "18 h", "Resto"]
    vals = [ph.loc[k, "median_return_empty"] for k in keys]
    ax.bar(labs, vals, color=[ORANGE, ORANGE, BLUE], width=0.6)
    for i, v in enumerate(vals):
        ax.text(i, v + 0.6, f"{v:.1f} min", ha="center", fontsize=12, weight="bold")
    ax.set_ylim(0, 30)
    ax.set_ylabel("Mediana del retorno vacío (min)")
    ax.set_title(
        "Todo el exceso está en el retorno vacío",
        loc="left",
        fontsize=13,
        weight="bold",
    )
    clean(ax)

    footer(
        fig,
        f". Costo estimado: ~{loss['lost_cycles_month']:.0f} ciclos/mes "
        f"(~{loss['lost_real_t_month'] / 1000:.0f} kt) y {loss['extra_truck_hours_month']:.0f} "
        "camión-horas sobre la mediana.",
    )
    save(fig, "03-ciclo-por-hora.png")
    return h, ph, loss


# ---------------------------------------------------------------- 04
def chart4():
    f = kv(pd.read_csv(DER / "fuel_vs_payload.csv"))
    rows = [
        (
            "Tramo cargado:\ncombustible vs carga de balanza",
            f["fe_slope_fuel_per_t"],
            f["fe_slope_ci95"],
            BLUE,
        ),
        (
            "Retorno vacío (placebo):\ncombustible vs la misma carga",
            f["placebo_slope"],
            f["placebo_ci95"],
            GRAY,
        ),
    ]
    fig = plt.figure(figsize=(W, 6.6))
    gs = fig.add_gridspec(1, 1, left=0.33, right=0.95, top=0.70, bottom=0.2)
    header(
        fig,
        "El combustible sube con la carga medida por la balanza; el placebo no",
        "Pendiente (unidades del contador de combustible por t) con IC 95 % robusto por clúster; "
        + SRC.replace("Fuente: ", "fuente: "),
    )
    fig.text(
        0.04,
        0.84,
        "Evidencia: media",
        fontsize=13,
        weight="bold",
        color=INK,
        bbox=dict(boxstyle="round,pad=0.35", fc="#f3f4f6", ec=GRID),
    )
    ax = fig.add_subplot(gs[0])
    ys = [1, 0]
    for y, (lab, b, ci, c) in zip(ys, rows):
        ax.plot([b - ci, b + ci], [y, y], color=c, lw=3, solid_capstyle="round")
        ax.plot([b], [y], "o", color=c, ms=12, mec="white", mew=2)
        ax.text(
            b,
            y + 0.25,
            f"{b:.3f}  (IC {b - ci:.3f} a {b + ci:.3f})",
            ha="center",
            bbox=dict(fc="white", ec="none", pad=3),
            fontsize=12,
            weight="bold",
        )
    ax.axvline(0, color=INK2, lw=1.2)
    ax.set_yticks(ys, [r[0] for r in rows])
    ax.tick_params(axis="y", labelsize=12, labelcolor=INK)
    ax.set_ylim(-0.6, 1.6)
    ax.set_xlim(-0.1, 0.2)
    ax.set_xlabel("Pendiente (unidades del contador por t)  |  0 = sin efecto")
    clean(ax, "x")
    fig.text(
        0.04,
        0.085,
        f"n = {num(f['fe_n'])} viajes en {num(f['fe_clusters'])} clústeres "
        "(camión x cuadrilla x fecha de turno); efectos fijos camión x origen x destino. "
        "El IC excluye 0 por poco: evidencia de apoyo, no concluyente.",
        fontsize=11,
        color=INK2,
    )
    footer(fig, ". Unidades de combustible desconocidas.")
    save(fig, "04-combustible-placebo.png")
    return f


if __name__ == "__main__":
    for fn in (chart1, chart2, chart3, chart4):
        fn()
    print("ok")
