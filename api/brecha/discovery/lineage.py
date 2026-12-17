"""Data lineage of every figure the agent reports: where it comes from and how it is computed.

Written against the real code (source.py queries, analytics/verifier.py, discovery/data.py and
discovery/tools.py) and kept as plain data so the Q&A can answer "where does this number come
from" without inventing anything. Logical names only: tables, columns, filters and formulas.
It never carries a host, port, database name, user, DSN or credential, and a test enforces it.
"""

from typing import Any

# Sections of the Method page (app/src/pages/Method.tsx) a citation may point to.
METHOD_SECTIONS: dict[str, str] = {
    "m-how": "Cómo se verificó",
    "m-disc": "Hipótesis descartadas",
    "m-lim": "Límites y supuestos",
    "m-rep": "Reproducir",
}

CYCLES = {
    "table": "ciclos",
    "columns": [
        "ciclo_id",
        "camion",
        "turno",
        "pala",
        "carguio",
        "frente",
        "descarga",
        "toneladas (registro de despacho)",
        "toneladas_reales (balanza)",
        "llega_carguio",
        "sale_cargado",
        "llega_descarga",
        "sale_vacio",
        "fin",
    ],
}
TELEMETRY = {
    "table": "telemetria",
    "columns": [
        "camion",
        "fecha_hora",
        "cota",
        "velocidad",
        "caudal",
        "combustible",
    ],
}
OPERATOR_NOTE = (
    "La columna del operador se reduce a un sí/no (¿hay un nombre?) dentro de la consulta: "
    "los nombres nunca salen de la base ni llegan a la app ni al modelo."
)
GPS_NOTE = "Las coordenadas de la telemetría no se leen: solo se agregan cota, velocidad, caudal y combustible."
READ_ONLY = (
    "Las consultas son solo de lectura (sesión de solo lectura y tiempo máximo por consulta); "
    "el agente escribe únicamente en su memoria local."
)

LINEAGE: dict[str, dict[str, Any]] = {
    "fuentes": {
        "label": "De dónde salen los datos",
        "definition": (
            "Dos tablas de la base de la operación: ciclos de acarreo (una fila por viaje) y "
            "telemetría de los volquetes. Se leen con 4 consultas agregadas; nunca se traen "
            "filas de telemetría ni nombres de operadores."
        ),
        "tables": [CYCLES, TELEMETRY],
        "filters": [
            "Ciclos: todos los de la tabla; el análisis usa los que tienen hora de llegada al carguío.",
            "Telemetría: agregada en la base por volquete y por ciclo; solo salen totales.",
        ],
        "notes": [OPERATOR_NOTE, GPS_NOTE, READ_ONLY],
        "computed_in": "api/brecha/source.py (4 consultas) y api/brecha/discovery/data.py",
        "explained_in": ["m-how", "m-lim"],
    },
    "periodo_y_volumen": {
        "label": "Periodo y cantidad de datos analizados",
        "definition": (
            "El periodo va de la primera a la última llegada al carguío. Un viaje cuenta una "
            "vez; los viajes con registro y balanza a la vez son los únicos que entran a la "
            "brecha."
        ),
        "tables": [CYCLES],
        "filters": [
            "Ciclos sin hora de llegada al carguío se descartan.",
            "Una corrida usa todo el periodo disponible, salvo que se pida otro.",
        ],
        "notes": [],
        "computed_in": "api/brecha/discovery/data.py (build_data)",
        "explained_in": ["m-how"],
    },
    "brecha_balanza_registro": {
        "label": "Brecha entre la balanza y el registro",
        "definition": (
            "Por cada viaje con ambas mediciones: toneladas de la balanza menos toneladas del "
            "registro. La brecha (%) es 100 × (suma de balanza − suma de registro) / suma de "
            "registro. En un segmento se compara con el resto de la flota (diferencia en puntos)."
        ),
        "tables": [CYCLES],
        "filters": [
            "Solo viajes con registro mayor que 0 y peso de balanza presente.",
            "Pesos de balanza negativos o mayores a 400 t se marcan como imposibles (calidad de datos).",
        ],
        "notes": [
            "El registro y la balanza son dos mediciones distintas del mismo viaje; no hay "
            "calibración independiente, así que no se sabe cuál es la correcta.",
            "El intervalo sale de un remuestreo por conglomerados (volquete × guardia × fecha).",
        ],
        "columns_used": ["toneladas", "toneladas_reales", "carguio", "camion", "llega_carguio"],
        "computed_in": "api/brecha/discovery/tools.py (Ratio, test_hypothesis)",
        "explained_in": ["m-how", "m-lim"],
    },
    "viajes_sobre_umbral": {
        "label": "Viajes sobre el 110 % o el 120 % de lo registrado",
        "definition": (
            "Porcentaje de viajes cuyo peso de balanza supera 1.1 o 1.2 veces el registro. "
            "Toma el registro como carga objetivo, algo que aún no está calibrado."
        ),
        "tables": [CYCLES],
        "filters": ["Solo viajes con registro mayor que 0 y peso de balanza presente."],
        "notes": [
            "La regla de carga 10/10/20 tolera 10 % de viajes sobre 110 % y ninguno sobre 120 %.",
            "Evidencia con calibración pendiente: depende de que el registro sea la carga objetivo.",
        ],
        "columns_used": ["toneladas", "toneladas_reales", "carguio", "camion"],
        "computed_in": "api/brecha/discovery/tools.py (Ratio)",
        "explained_in": ["m-how", "m-lim"],
    },
    "tiempo_ciclo": {
        "label": "Tiempo de ciclo",
        "definition": (
            "Minutos entre la llegada al carguío y el fin del ciclo, en mediana. Un ciclo de más "
            "de 360 minutos no se considera un ciclo de acarreo y no entra."
        ),
        "tables": [CYCLES],
        "filters": ["Ciclos con fin posterior al inicio y de hasta 360 minutos."],
        "notes": ["La diferencia debe ser de al menos 3 minutos y 20 % sobre la referencia."],
        "columns_used": ["llega_carguio", "fin", "descarga", "carguio"],
        "computed_in": "api/brecha/discovery/data.py (cycle_min) y tools.py",
        "explained_in": ["m-how"],
    },
    "regreso_sin_carga": {
        "label": "Regreso sin carga y relevo de guardia",
        "definition": (
            "Minutos entre la salida del punto de descarga (sale_vacio) y el fin del ciclo, en "
            "mediana. El relevo mira los ciclos que empiezan a las 06:00 y a las 18:00."
        ),
        "tables": [CYCLES],
        "filters": ["Regresos de entre 0 y 360 minutos."],
        "notes": ["Es una asociación observada: no se atribuye una causa."],
        "columns_used": ["sale_vacio", "fin", "llega_carguio"],
        "computed_in": "api/brecha/analytics/verifier.py y api/brecha/discovery/data.py",
        "explained_in": ["m-how"],
    },
    "calidad_ciclos": {
        "label": "Ciclos con datos faltantes o imposibles",
        "definition": (
            "Porcentaje de ciclos con algún problema: sin registro, sin peso de balanza, peso "
            "cero, sin frente de carga, frente escrito de formas distintas, tiempos fuera de "
            "orden o pesos imposibles."
        ),
        "tables": [CYCLES],
        "filters": ["Todos los ciclos del periodo."],
        "notes": ["Un ciclo puede tener más de un problema."],
        "columns_used": [
            "toneladas",
            "toneladas_reales",
            "frente",
            "llega_carguio",
            "sale_cargado",
            "llega_descarga",
            "sale_vacio",
            "fin",
        ],
        "computed_in": "api/brecha/discovery/data.py (_issues)",
        "explained_in": ["m-how", "m-lim"],
    },
    "telemetria_senal": {
        "label": "Horas sin señal de la telemetría",
        "definition": (
            "Por volquete: suma de las horas en huecos de más de 5 minutos entre registros "
            "consecutivos de telemetría."
        ),
        "tables": [TELEMETRY],
        "filters": ["Todos los registros del volquete; huecos de más de 300 segundos."],
        "notes": [
            "El identificador del volquete se normaliza (CA01 en ciclos, CA-01 en telemetría)."
        ],
        "columns_used": ["camion", "fecha_hora"],
        "computed_in": "api/brecha/source.py (consulta de calidad de telemetría)",
        "explained_in": ["m-how", "m-lim"],
    },
    "telemetria_cota": {
        "label": "Registros de telemetría sin cota",
        "definition": "Porcentaje de registros del volquete cuya cota viene vacía.",
        "tables": [TELEMETRY],
        "filters": ["Todos los registros del volquete."],
        "notes": ["Sin cota no se pueden separar subidas y bajadas en el análisis de combustible."],
        "columns_used": ["camion", "cota"],
        "computed_in": "api/brecha/source.py (consulta de calidad de telemetría)",
        "explained_in": ["m-how"],
    },
    "telemetria_valores": {
        "label": "Valores imposibles de telemetría",
        "definition": (
            "Porcentaje de registros con flujo negativo, contador de combustible que baja o "
            "salta más de 10, cota negativa o velocidad sobre 70."
        ),
        "tables": [TELEMETRY],
        "filters": ["Todos los registros del volquete."],
        "notes": [],
        "columns_used": ["camion", "caudal", "combustible", "cota", "velocidad"],
        "computed_in": "api/brecha/source.py (consulta de calidad de telemetría)",
        "explained_in": ["m-how"],
    },
    "combustible": {
        "label": "Combustible frente al peso medido",
        "definition": (
            "Pendiente del combustible del tramo cargado por tonelada de la balanza, con efectos "
            "fijos por volquete y distancia, y una prueba placebo con el tramo sin carga."
        ),
        "tables": [CYCLES, TELEMETRY],
        "filters": [
            "Ciclos con más de 100 t medidas, registro y al menos 5 lecturas por tramo.",
            "Tramos con distancia mayor a 0.3 km.",
        ],
        "notes": [
            "Evidencia indirecta: el combustible sube con la lectura de la balanza, pero no "
            "prueba calibración absoluta."
        ],
        "columns_used": ["combustible", "velocidad", "cota", "toneladas_reales"],
        "computed_in": "api/brecha/analytics/appdata.py y discovery/tools.py (analyze_fuel)",
        "explained_in": ["m-how", "m-lim"],
    },
    "metodo_estadistico": {
        "label": "Cómo se prueba una hipótesis y qué filtros pasa",
        "definition": (
            "Remuestreo (bootstrap) por conglomerados de 2000 repeticiones con semilla fija e "
            "intervalo percentil de 95 %. Después de la prueba, una compuerta de evidencia "
            "revisa 8 condiciones: existencia, magnitud, consistencia entre las dos mitades del "
            "periodo, contradicción con explicaciones alternativas, reproducibilidad, "
            "accionabilidad, novedad y comparaciones múltiples (q de 0.05)."
        ),
        "tables": [],
        "filters": [],
        "notes": [
            "Las explicaciones alternativas se prueban estratificando por mezcla de material, "
            "origen, volquete y hora.",
            "Cada cifra del texto debe aparecer en un resultado citado; si no, se usa una plantilla.",
        ],
        "computed_in": "api/brecha/discovery/tools.py, gate.py, stats.py, guard.py",
        "explained_in": ["m-how", "m-disc", "m-rep"],
    },
    "privacidad": {
        "label": "Qué datos nunca salen",
        "definition": (
            "Al modelo solo llegan agregados. No se envían filas, nombres de operadores, "
            "coordenadas ni credenciales."
        ),
        "tables": [],
        "filters": [],
        "notes": [OPERATOR_NOTE, GPS_NOTE, READ_ONLY],
        "computed_in": "api/brecha/discovery/guard.py (lista permitida de columnas)",
        "explained_in": ["m-lim"],
    },
}

TOPICS: tuple[str, ...] = tuple(LINEAGE)

# Which lineage topic explains a discovery metric.
METRIC_TOPIC: dict[str, str] = {
    "register_gap_pct": "brecha_balanza_registro",
    "over_110_pct": "viajes_sobre_umbral",
    "over_120_pct": "viajes_sobre_umbral",
    "cycle_min": "tiempo_ciclo",
    "dq_share": "calidad_ciclos",
    "telemetry_gap_hours": "telemetria_senal",
    "telemetry_no_elevation": "telemetria_cota",
    "telemetry_bad_values": "telemetria_valores",
}


def topic_for_metric(metric: str, segment_key: str = "") -> str:
    """Lineage topic of a discovery metric (return-phase cycle findings use the return topic)."""
    if metric == "cycle_min" and segment_key.startswith("hora:"):
        return "tiempo_ciclo"
    return METRIC_TOPIC.get(metric, "fuentes")


def describe(topic: str, dataset: dict[str, Any] | None) -> dict[str, Any]:
    """The lineage record of `topic`, plus the size of the data it was computed on."""
    entry = LINEAGE.get(topic)
    if entry is None:
        return {"status": "error", "reason": "Tema desconocido"}
    out: dict[str, Any] = {
        "status": "ok",
        "topic": topic,
        **entry,
        "explained_in": [
            {"ref": r, "label": METHOD_SECTIONS[r]} for r in entry.get("explained_in", [])
        ],
        "dataset": dataset
        if dataset is not None
        else {"note": "El tamaño de los datos no está disponible en este momento."},
    }
    return out
