"""Deterministic evidence gate. Runs after the model and before anything is shown as supported.

A finding passes only if ALL checks hold. Failing findings are stored with the reasons and are
never listed as supported.
"""

import json
from typing import Any

from .compose import MATERIAL_CHANGE_REL
from .stats import ALPHA
from .tools import OWNER_MAP, ToolBox

CONSISTENCY_FRAC = 0.25  # each half of the period must keep >= 25 % of the overall effect

CHECKS = (
    "existence",
    "magnitude",
    "consistency",
    "contradiction",
    "reproducibility",
    "actionability",
    "novelty",
    "multiple_comparisons",
)


def novelty_of(existing: dict[str, Any] | None, impact_value: float | None) -> str:
    """nuevo | actualizado | repetido, checked against the agent memory."""
    if existing is None or existing.get("current_revision") is None:
        return "nuevo"
    prev = existing.get("effect")
    if prev is None or impact_value is None:
        return "actualizado"
    if prev == 0:
        return "actualizado" if impact_value != 0 else "repetido"
    return (
        "actualizado" if abs(impact_value - prev) >= MATERIAL_CHANGE_REL * abs(prev) else "repetido"
    )


def _same(a: Any, b: Any) -> bool:
    return json.dumps(a, sort_keys=True, default=str) == json.dumps(b, sort_keys=True, default=str)


def evaluate(
    rec: dict[str, Any],
    q_value: float | None,
    toolbox: ToolBox,
    novelty: str,
) -> dict[str, Any]:
    o = rec["output"]
    checks: list[dict[str, Any]] = []

    def add(name: str, passed: bool, detail: str) -> None:
        checks.append({"name": name, "passed": bool(passed), "detail": detail})

    ok = o.get("status") == "ok" and rec["tool"] == "test_hypothesis"
    if not ok:
        reason = o.get("reason") or "La prueba no produjo un resultado válido."
        for n in CHECKS:
            add(n, False, f"no evaluado: {reason}")
        return {"passed": False, "checks": checks, "failed": list(CHECKS), "q_value": q_value}

    exact = bool(o["exact"])
    if exact:
        add(
            "existence",
            o["value"] is not None and o["value"] > 0,
            "conteo exacto del periodo (sin muestreo)",
        )
    else:
        lo, hi = o["ci_low"], o["ci_high"]
        excl = lo is not None and hi is not None and (lo > 0 or hi < 0)
        add("existence", excl, f"IC 95 % [{lo}, {hi}] {'excluye' if excl else 'incluye'} el 0")
    add("magnitude", o["material"], f"umbral: {o['magnitude_rule']}")

    if exact:
        add("consistency", True, "no aplica a un conteo exacto")
    else:
        h = o["halves"] or [None, None]
        e = o["effect"] or 0.0
        good = all(x is not None for x in h) and all(
            x * e > 0 and abs(x) >= CONSISTENCY_FRAC * abs(e) for x in h if x is not None
        )
        add("consistency", good, f"efecto en las dos mitades del periodo: {h}")

    alts = o["alternatives"]
    away = [a["control"] for a in alts if a["explained_away"]]
    add(
        "contradiction",
        bool(alts) and not away,
        f"{len(alts)} explicaciones alternativas probadas"
        + (f"; lo explica: {', '.join(away)}" if away else ""),
    )

    pre_ok = all(c["passed"] for c in checks)
    if pre_ok:
        same = _same(toolbox.recompute(rec), o)
        add(
            "reproducibility",
            same,
            "recalcular con los mismos parámetros "
            + ("da cifras idénticas" if same else "da cifras distintas"),
        )
    else:
        add("reproducibility", False, "no evaluado: fallaron comprobaciones previas")

    add(
        "actionability",
        bool(o.get("owner_suggested")) and o["kind"] in OWNER_MAP,
        f"responsable: {o.get('owner_suggested')}",
    )
    add("novelty", True, f"contrastado con la memoria: {novelty}")
    if exact:
        add("multiple_comparisons", True, "no aplica: conteo exacto, sin prueba de hipótesis")
    else:
        add(
            "multiple_comparisons",
            q_value is not None and q_value <= ALPHA,
            f"q (Benjamini–Hochberg) = {None if q_value is None else round(q_value, 4)} ≤ {ALPHA}",
        )
    failed = [c["name"] for c in checks if not c["passed"]]
    return {"passed": not failed, "checks": checks, "failed": failed, "q_value": q_value}
