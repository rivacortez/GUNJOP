"""Deterministic text templates and item assembly (the contract shape of a discovery)."""

import hashlib
from typing import Any

PRIORITIES = ("baja", "media", "alta", "critica")
CERTAINTIES = ("baja", "media", "alta")
CERT_WEIGHT = {"alta": 1.0, "media": 0.6, "baja": 0.25}
# Tonnes-equivalent per month; the monthly scale gap of the whole fleet is ~200 kt.
PRIORITY_STEPS = ((50_000.0, "critica"), (10_000.0, "alta"), (1_000.0, "media"))
MATERIAL_CHANGE_REL = (
    0.30  # impact moving >= 30 % is beyond bootstrap noise (CI half-width ~25-35 %)
)
ISSUE_TEXT = {
    "sin_registro": "sin peso registrado",
    "sin_medido": "sin peso medido por la balanza",
    "medido_cero": "con peso medido igual a cero",
    "sin_frente": "sin frente de carga",
    "frente_variante": "con el frente escrito de formas distintas",
    "tiempos_imposibles": "con tiempos fuera de orden o ciclos excesivamente largos",
    "valor_imposible": "con pesos imposibles (negativos o desproporcionados)",
}


def discovery_id(kind: str, metric: str, segment_key: str) -> str:
    h = hashlib.sha1(f"{kind}|{metric}|{segment_key}".encode(), usedforsecurity=False)
    return "disc-" + h.hexdigest()[:10]


INTEGER_UNITS = ("t/mes", "viajes")  # counts and tonnes are shown without decimals


def fmt(v: float | None, nd: int = 1) -> str:
    """es-PE number: comma for thousands, point for decimals, typographic minus.

    Mirrors Intl.NumberFormat("es-PE") used by app/src/lib/format.ts. The number guard
    reads this shape (and the dot-thousands variant) back as the same value.
    """
    if v is None:
        return "—"
    s = f"{v:,.{nd}f}"
    if s.startswith("-"):
        s = s[1:] if float(s.replace(",", "")) == 0 else "\u2212" + s[1:]
    return s


def certainty_of(o: dict[str, Any]) -> str:
    if o["exact"]:
        c = "alta"
    else:
        lo, hi, e = o["ci_low"], o["ci_high"], o["effect"]
        half = (hi - lo) / 2 if lo is not None and hi is not None else None
        c = "alta" if half is not None and e and half <= 0.5 * abs(e) else "media"
    if o["support_level"] != "observable" and c == "alta":
        c = "media"  # indirect or assumption-dependent evidence never gets the top tier
    return c


def priority_of(score: float) -> str:
    for floor, name in PRIORITY_STEPS:
        if score >= floor:
            return name
    return "baja"


def clamp(value: str, reference: str, order: tuple[str, ...], steps: int, down_only: bool) -> str:
    if value not in order:
        return reference
    i, j = order.index(value), order.index(reference)
    if down_only and i > j:
        return reference
    return order[max(j - steps, min(j + steps, i))]


def template_texts(o: dict[str, Any]) -> dict[str, Any]:
    """Spanish (Peru, 'tú') text built only from the numbers of the primary result."""
    seg, m, kind = o["segment"], o["metric"], o["kind"]
    e, v, ref = o["effect"], o["value"], o["reference"]
    ci = (
        f" (IC 95 % de {fmt(o['ci_low'])} a {fmt(o['ci_high'])})" if o["ci_low"] is not None else ""
    )
    imp = o["impact"]
    impact = f"{fmt(imp['value'], 0 if imp['unit'] in INTEGER_UNITS else 1)} {imp['unit']}"
    fleet = o["dimension"] == "flota"
    where = "en toda la flota" if fleet else f"en {seg}"
    alts: list[str] = [
        f"Se probó: {a['control']}; "
        + ("explica el efecto." if a["explained_away"] else "el efecto se mantiene.")
        for a in o["alternatives"]
    ] or ["No se pudo probar una explicación alternativa."]
    lim = ["Es una asociación observada: no se atribuye una causa."]
    base_limits = {
        "observable": "Ambas cifras están en los mismos registros; no se sabe cuál es la correcta.",
        "indirecta": "La evidencia es indirecta (combustible), no prueba calibración.",
        "calibracion_pendiente": "Supone el registro como carga objetivo; falta calibración "
        "independiente de la balanza.",
    }
    lim.append(base_limits[o["support_level"]])
    if m == "register_gap_pct":
        if fleet:
            q = "¿Por qué la balanza mide más que el registro en toda la flota?"
            hyp = f"La balanza mide {fmt(v)} % más que el registro en toda la flota."
            summ = (
                f"La balanza mide {fmt(v)} % más que el registro{ci}. "
                f"Son {impact} que no aparecen en el registro."
            )
        else:
            dir_ = "más" if e > 0 else "menos"
            q = f"¿Por qué en {seg} la brecha entre balanza y registro es distinta al resto?"
            hyp = (
                f"En {seg} la balanza mide {fmt(abs(e))} puntos {dir_} sobre el registro "
                "que en el resto de la flota."
            )
            summ = (
                f"En {seg} la brecha es {fmt(v)} % frente a {fmt(ref)} % en el resto de la flota"
                f", una diferencia de {fmt(e)} puntos{ci}. Equivale a {impact}."
            )
        why = (
            "Las dos mediciones no coinciden y los reportes que usen una u otra darán "
            "cifras distintas; hasta auditar ambas no se puede decir cuál refleja mejor la realidad."
        )
        dec = (
            f"Auditar ambas mediciones {where} (muestra con una báscula de referencia y revisión "
            "de la regla de cálculo del despacho) antes de elegir la fuente oficial."
        )
    elif m == "cycle_min":
        q = f"¿Por qué los ciclos que empiezan a las {seg} duran más?"
        hyp = f"Los ciclos que empiezan a las {seg} duran {fmt(e)} min más que el resto."
        summ = (
            f"La mediana del ciclo a las {seg} es {fmt(v)} min frente a {fmt(ref)} min en el "
            f"resto del día{ci}. Equivale a {impact} por mes."
        )
        why = "Cada minuto extra por ciclo son viajes que la flota no hace en el mes."
        dec = (
            f"Revisar con los supervisores qué ocurre a las {seg} (por ejemplo el relevo de "
            "guardia) y probar un cambio en ese horario."
        )
    elif m in ("over_110_pct", "over_120_pct"):
        th = "110" if m == "over_110_pct" else "120"
        if fleet:
            q = f"¿Por qué hay viajes sobre el {th} % de la carga registrada?"
            hyp = f"El {fmt(v, 2)} % de los viajes supera el {th} % de lo registrado."
            summ = (
                f"El {fmt(v, 2)} % de los viajes supera el {th} % de lo registrado{ci}. "
                f"Son {impact} por mes."
            )
        else:
            q = f"¿Por qué {seg} concentra viajes sobre el {th} % de la carga registrada?"
            hyp = f"En {seg} el {fmt(v, 2)} % de los viajes supera el {th} % de lo registrado."
            summ = (
                f"En {seg} el {fmt(v, 2)} % de los viajes supera el {th} % frente a {fmt(ref, 2)} % "
                f"en el resto{ci}. Son {impact} por mes."
            )
        why = (
            "La regla de carga por viaje protege neumáticos y chasis; esta lectura toma el "
            "registro como carga objetivo, algo que aún no está calibrado."
        )
        dec = f"Definir una meta de carga por material {where} y revisar el control de carguío."
    elif kind == "data_quality" and m == "dq_share":
        txt = ISSUE_TEXT.get(o["issue"] or "", "con datos incompletos")
        q = "¿Por qué hay ciclos con datos faltantes o imposibles?"
        hyp = f"El {fmt(v, 2)} % de los ciclos está {txt}."
        summ = f"El {fmt(v, 2)} % de los ciclos está {txt}{ci}. Son {impact} por mes."
        why = "Esos ciclos quedan fuera o distorsionan los reportes de producción."
        dec = "Corregir la captura en origen y agregar una validación al cargar el ciclo."
    elif m == "telemetry_gap_hours":
        q = f"¿Por qué el volquete {seg} pasó tantas horas sin señal?"
        hyp = f"El volquete {seg} acumuló {fmt(v)} h sin señal en el periodo."
        summ = f"El volquete {seg} suma {fmt(v)} h sin señal; la mediana del resto es {fmt(ref)} h."
        why = "Sin señal no se pueden verificar consumos, rutas ni paradas de ese volquete."
        dec = f"Revisar la transmisión del equipo del volquete {seg}."
    elif m == "telemetry_no_elevation":
        q = f"¿Por qué el volquete {seg} no reporta cota?"
        hyp = f"El {fmt(v)} % de los registros del volquete {seg} no trae cota."
        summ = f"El {fmt(v)} % de los registros del volquete {seg} no trae cota."
        why = "Sin cota no se pueden separar subidas y bajadas en los análisis de combustible."
        dec = f"Revisar el sensor de cota del volquete {seg}."
    else:
        q = f"¿Por qué el volquete {seg} reporta valores imposibles?"
        hyp = f"El {fmt(v, 2)} % de los registros del volquete {seg} tiene valores imposibles."
        summ = (
            f"El {fmt(v, 2)} % de los registros del volquete {seg} trae flujo negativo "
            "o contadores que bajan."
        )
        why = "Esos valores distorsionan el consumo calculado para ese volquete."
        dec = f"Revisar el sensor de caudal y el contador de combustible del volquete {seg}."
    just = (
        f"Se propone la acción porque {hyp[0].lower() + hyp[1:]} "
        f"Evidencia: n = {fmt(o['n'], 0)}, periodo {o['period']['from']} a {o['period']['to']}."
    )
    return {
        "question": q,
        "hypothesis": hyp,
        "summary": summ,
        "why_it_matters": why,
        "recommended_decision": dec,
        "draft_justification": just,
        "alternatives": alts,
        "limitations": lim,
    }


def build_item(
    did: str,
    o: dict[str, Any],
    texts: dict[str, Any],
    *,
    certainty: str,
    priority: str,
    text_source: str,
    verified: bool,
    novelty: str,
    result_ids: list[str],
    origin: str,
    impact: dict[str, Any] | None = None,
) -> dict[str, Any]:
    imp = impact or o["impact"]
    return {
        "id": did,
        "kind": o["kind"],
        "question": texts["question"],
        "hypothesis": texts["hypothesis"],
        "summary": texts["summary"],
        "why_it_matters": texts["why_it_matters"],
        "recommended_decision": texts["recommended_decision"],
        "draft_justification": texts["draft_justification"],
        "alternatives": list(texts["alternatives"]),
        "limitations": list(texts["limitations"]),
        "impact": {
            "label": imp["label"],
            "value": imp["value"],
            "unit": imp["unit"],
            "ci_low": imp.get("ci_low"),
            "ci_high": imp.get("ci_high"),
        },
        "figures": o["figures"][:3],
        "evidence": {
            "method": o["method"],
            "n": o["n"],
            "clusters": o["clusters"],
            "seed": o["seed"],
            "period": o["period"],
            "table": o["table"],
        },
        "certainty": certainty,
        "priority": priority,
        "text_source": text_source,
        "verified_numbers": verified,
        "known_case": o["known_case"],
        "support_level": o["support_level"],
        "owner_suggested": o["owner_suggested"],
        "verification_method": o["verification"]["method"],
        "novelty": novelty,
        "result_ids": result_ids,
        "origin": origin,
    }
