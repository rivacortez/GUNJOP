"""Parity test: analysis/verify.py and the browser code (app/src/verify/*.ts) must give the
same KPIs and the same before/after verdicts on the same input.

One command, from the repo root:
  python -I analysis/parity_test.py            # run all fixtures
  python -I analysis/parity_test.py --calibrate # print the week-to-week values behind TOL

Fixtures are built at run time from data/raw/ciclos.csv (local, never committed) into a
temporary folder that is deleted afterwards. The operator column is dropped first.
Needs Node >= 22.6 (runs TypeScript with --experimental-strip-types). Stdlib only.
"""

import csv
import itertools
import json
import math
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import verify as v  # noqa: E402

RAW = os.path.join(ROOT, "data", "raw", "ciclos.csv")
APP = os.path.join(ROOT, "app")
REL_TOL = 1e-9
CUTOFF = "2026-08-31"


def load_raw():
    with open(RAW, encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    for r in rows:
        r.pop("operador", None)
    return rows


def write_csv(path, rows, fields):
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)


def fixtures(raw):
    before = [r for r in raw if r["llega_carguio"][:10] < CUTOFF]
    after = [r for r in raw if r["llega_carguio"][:10] >= CUTOFF]
    nulls = []
    for i, r in enumerate(raw):
        r = dict(r)
        if i % 7 == 0:
            r["toneladas"] = ""
        if i % 11 == 0:
            r["toneladas_reales"] = ""
        nulls.append(r)
    return {
        "full month vs itself": (raw, raw),
        "W33-W35 vs W36-W38": (before, after),
        "empty new period": (before, []),
        "tiny new period (1 day)": (
            before,
            [r for r in after if r["llega_carguio"].startswith("2026-09-14")],
        ),
        "single truck (CA04)": (
            [r for r in before if r["camion"] == "CA04"],
            [r for r in after if r["camion"] == "CA04"],
        ),
        "NULL tonnage rows": (
            [r for r in nulls if r["llega_carguio"][:10] < CUTOFF],
            [r for r in nulls if r["llega_carguio"][:10] >= CUTOFF],
        ),
        "changed route mix": (
            before,
            [r for r in after if r["carguio"] == "TAJO JUSTA"],
        ),
    }


def py_side(base_raw, next_raw):
    base, nxt = v.prepare(base_raw), v.prepare(next_raw)
    weeks = {}
    for r in nxt:
        weeks.setdefault(v.iso_week(r["start"]), []).append(r)
    return {
        "kpis": {
            "base": v.kpis(base),
            "next": v.kpis(nxt),
            "weekly": [{"week": w, **v.kpis(x)} for w, x in sorted(weeks.items())],
        },
        "compare": {m: v.compare(base, nxt, m) for m in v.METRICS},
    }


def ts_side(base_csv, next_csv):
    res = subprocess.run(
        [
            "node",
            "--experimental-strip-types",
            "--no-warnings",
            "scripts/compare_cli.mts",
            base_csv,
            next_csv,
        ],
        cwd=APP,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if res.returncode:
        raise RuntimeError(res.stderr)
    return json.loads(res.stdout)


def diff(a, b, path=""):
    """List of mismatches between two JSON-like values (numbers within REL_TOL)."""
    out = []
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                out.append(f"{path}.{k}: missing on {'python' if k not in a else 'ts'}")
            else:
                out += diff(a[k], b[k], f"{path}.{k}")
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            return [f"{path}: length {len(a)} vs {len(b)}"]
        for i, (x, y) in enumerate(zip(a, b)):
            out += diff(x, y, f"{path}[{i}]")
    elif isinstance(a, bool) or isinstance(b, bool):
        if a != b:
            out.append(f"{path}: {a} vs {b}")
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)):
        if not math.isclose(a, b, rel_tol=REL_TOL, abs_tol=1e-12):
            out.append(f"{path}: {a} vs {b}")
    elif a != b:
        out.append(f"{path}: {a!r} vs {b!r}")
    return out


def calibrate(raw):
    rows = v.prepare(raw)
    wk = {}
    for r in rows:
        wk.setdefault(v.iso_week(r["start"]), []).append(r)
    weeks = ["2026-W34", "2026-W35", "2026-W36", "2026-W37"]
    print(
        "Largest change between any two full baseline weeks (W34-W37); TOL ~ 1.5 x, rounded up"
    )
    for m, spec in v.METRICS.items():
        mx = {}
        for a, b in itertools.combinations(weeks, 2):
            A = [r for r in wk[a] if spec["keep"](r)]
            Bb = [r for r in wk[b] if spec["keep"](r)]
            vals = {
                "hourTvd": v._tvd(
                    v._share(A, lambda r: str(r["start"].hour)),
                    v._share(Bb, lambda r: str(r["start"].hour)),
                ),
                "routeTvd": v._tvd(v._share(A, v._route), v._share(Bb, v._route)),
                "trucksRel": abs(
                    v._trucks_per_day(wk[b]) / v._trucks_per_day(wk[a]) - 1
                ),
                "orePts": abs(
                    sum(map(v._is_ore_row, A)) / len(A)
                    - sum(map(v._is_ore_row, Bb)) / len(Bb)
                ),
            }
            for k, x in vals.items():
                mx[k] = max(mx.get(k, 0), x)
        print(
            f"  {m:20} observed max { ({k: round(x, 3) for k, x in mx.items()}) }  TOL {v.TOL[m]}"
        )


def main():
    raw = load_raw()
    if "--calibrate" in sys.argv:
        calibrate(raw)
        return
    fields = list(raw[0].keys())
    failures = 0
    with tempfile.TemporaryDirectory(prefix="brecha-parity-") as tmp:
        for name, (b, n) in fixtures(raw).items():
            bp, np_ = os.path.join(tmp, "base.csv"), os.path.join(tmp, "next.csv")
            write_csv(bp, b, fields)
            write_csv(np_, n, fields)
            py = json.loads(json.dumps(py_side(b, n), default=str))
            ts = ts_side(bp, np_)
            d = diff(py, ts)
            verdicts = {
                m: (py["compare"][m]["verdict"], ts["compare"][m]["verdict"])
                for m in v.METRICS
            }
            same = all(a == b for a, b in verdicts.values())
            status = "PASS" if not d and same else "FAIL"
            failures += status == "FAIL"
            print(
                f"[{status}] {name}: "
                + ", ".join(f"{m}={p}" for m, (p, _) in verdicts.items())
            )
            for line in d[:8]:
                print("       ", line)
    print("ALL PASS" if not failures else f"{failures} FIXTURE(S) FAILED")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
