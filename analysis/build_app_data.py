"""Build the app's data bundle from the safe aggregates in data/derived/.

Writes:
  app/src/data/app-data.json         every publish-safe aggregate the app shows
  data/derived/telemetry_kpis.json   telemetry KPIs for analysis/verify.py --telemetry

Only the files FINDINGS.md lists as safe to publish are read: aggregates, no operator
names, no raw rows, no credentials, no server address.
Usage: python -I analysis/build_app_data.py
"""

import ast
import csv
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
DERIVED = ROOT / "data" / "derived"
OUT = ROOT / "app" / "src" / "data" / "app-data.json"

SAFE = [
    "impact_total",
    "impact_by_week",
    "impact_by_day",
    "impact_by_destination_type",
    "impact_by_origin",
    "impact_by_loader",
    "impact_by_origin_loader",
    "impact_crusher_by_day",
    "register_drivers",
    "register_vs_real_deciles",
    "ranking_pala_register_vs_real",
    "ranking_carguio_register_vs_real",
    "fuel_vs_payload",
    "crusher_queue_by_hour",
    "loading_time_by_loader",
    "gaps_by_window",
    "cycle_time_by_hour",
    "shift_change_phases",
    "shift_change_loss",
    "speed_by_leg",
    "data_quality_cycles",
    "telemetry_quality",
]
FORBIDDEN_COLUMNS = {"operador", "operator", "ciclo_id", "fecha_hora", "x", "y"}


def coerce(v):
    if v == "":
        return None
    try:
        f = float(v)
        return int(f) if f.is_integer() and "." not in v else f
    except ValueError:
        return v


def read(name):
    with open(DERIVED / f"{name}.csv", encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    bad = FORBIDDEN_COLUMNS.intersection(rows[0].keys()) if rows else set()
    if bad:
        raise SystemExit(f"{name}: refuses to publish columns {bad}")
    return [{k: coerce(v) for k, v in r.items()} for r in rows]


def as_metrics(rows):
    return {r["metric"]: r["value"] for r in rows}


def main():
    data = {}
    for name in SAFE:
        rows = read(name)
        if rows and set(rows[0]) == {"metric", "value"}:
            data[name] = as_metrics(rows)
        elif name == "impact_crusher_by_day":
            out = []
            for r in rows:
                crusher, day = ast.literal_eval(r.pop("crusher_day"))
                out.append({"crusher": crusher, "day": day, **r})
            data[name] = sorted(out, key=lambda r: (r["crusher"], r["day"]))
        elif name in ("impact_by_week", "impact_by_day"):
            key = "iso_week" if name == "impact_by_week" else "day"
            data[name] = sorted(rows, key=lambda r: r[key])
        else:
            data[name] = rows

    tq = data["telemetry_quality"]
    telemetry = {
        "telemetry_gap_hours_worst_truck": max(
            r["hours_in_gaps_over_5min"] for r in tq
        ),
        "trucks_without_elevation": sum(
            1 for r in tq if r["null_elevation"] == r["n_rows"]
        ),
        "telemetry_per_truck": [
            {
                "camion": r["camion"],
                "gap_hours": r["hours_in_gaps_over_5min"],
                "no_elevation": r["null_elevation"] == r["n_rows"],
            }
            for r in tq
        ],
    }
    (DERIVED / "telemetry_kpis.json").write_text(
        json.dumps(telemetry, indent=1), encoding="utf-8"
    )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"OK -> {OUT} ({OUT.stat().st_size / 1024:.0f} KB, {len(data)} tables)")
    print(f"OK -> {DERIVED / 'telemetry_kpis.json'}")


if __name__ == "__main__":
    main()
