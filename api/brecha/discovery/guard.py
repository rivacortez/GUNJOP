"""Guards between the model and anything shown to a human.

* untrusted data is delimited and escaped (never instructions);
* the payload allowlist keeps only aggregate columns (no names, no coordinates);
* the number guard: every number in the model's text must trace to a cited tool result;
* the claims guard: never say which measurement is right.
"""

import json
import re
from typing import Any

# Columns an evidence table may carry. Allowlist, not denylist: anything else is dropped.
ALLOWED_COLUMNS = frozenset(
    {
        "Segmento",
        "Viajes",
        "Ciclos",
        "Registrado (t)",
        "Medido (t)",
        "Brecha (%)",
        "Mediana del ciclo (min)",
        "Mediana del regreso sin carga (min)",
        "Viajes sobre el umbral",
        "% sobre el umbral",
        "Casos",
        "% de casos",
        "Volquete",
        "Registros",
        "Horas sin señal",
        "Huecos > 5 min",
        "Registros sin cota (%)",
        "Valores imposibles",
        "Concepto",
        "Valor",
    }
)
MAX_CELL_CHARS = 60
OPEN, CLOSE = "<untrusted_data", "</untrusted_data>"


def clean_str(s: str, limit: int = MAX_CELL_CHARS) -> str:
    """Printable text only, no angle brackets (they could close our delimiters)."""
    s = "".join(ch for ch in s if ch.isprintable())
    return s.replace("<", "‹").replace(">", "›")[:limit]


def sanitize_value(v: Any) -> Any:
    if isinstance(v, str):
        return clean_str(v)
    if isinstance(v, dict):
        return {clean_str(str(k), 80): sanitize_value(x) for k, x in v.items()}
    if isinstance(v, list | tuple):
        return [sanitize_value(x) for x in v]
    return v


def wrap_untrusted(source: str, payload: Any) -> str:
    """Delimited data block. JSON-encoded with < and > escaped so it cannot break out."""
    body = json.dumps(payload, ensure_ascii=False).replace("<", "\\u003c").replace(">", "\\u003e")
    return f'{OPEN} source="{clean_str(source, 40)}">\n{body}\n{CLOSE}'


def sanitize_table(columns: list[str], rows: list[list[Any]]) -> tuple[list[str], list[list[Any]]]:
    keep = [i for i, c in enumerate(columns) if c in ALLOWED_COLUMNS]
    return (
        [columns[i] for i in keep],
        [[sanitize_value(r[i]) for i in keep] for r in rows],
    )


# ---- numbers -------------------------------------------------------------------------
_TOKEN = re.compile(r"\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)*")


def _interpretations(tok: str) -> list[list[tuple[float, int]]]:
    """Possible readings of a token as [(value, decimals), ...]."""
    if re.search(r"[ \u00a0\u202f]", tok):
        merged = re.sub(r"[ \u00a0\u202f]", "", tok)
        parts = re.split(r"[ \u00a0\u202f]", tok)
        out = _interpretations(merged)
        out.append([x for p in parts for x in _interpretations(p)[0]])
        return out
    seps = [c for c in tok if c in ".,"]
    if not seps:
        return [[(float(tok), 0)]]
    if len(set(seps)) == 2:
        dec = seps[-1]
        thousands = "," if dec == "." else "."
        head, _, tail = tok.rpartition(dec)
        return [[(float(head.replace(thousands, "") + "." + tail), len(tail))]]
    sep = seps[0]
    head, _, tail = tok.rpartition(sep)
    if len(seps) > 1:  # 1.234.567
        return [[(float(tok.replace(sep, "")), 0)]]
    reads = [[(float(head + "." + tail), len(tail))]]
    if len(tail) == 3 and len(head) <= 3:  # 195,804 -> also thousands
        reads.insert(0, [(float(head + tail), 0)])
    return reads


def extract_numbers(text: str) -> list[list[list[tuple[float, int]]]]:
    return [_interpretations(m.group(0)) for m in _TOKEN.finditer(text)]


def numbers_in(obj: Any) -> set[float]:
    """Every number present in a JSON-like value (numbers and numbers inside strings)."""
    out: set[float] = set()
    if isinstance(obj, bool) or obj is None:
        return out
    if isinstance(obj, int | float):
        out.add(abs(float(obj)))
    elif isinstance(obj, str):
        for reads in extract_numbers(obj):
            for read in reads:
                out.update(abs(v) for v, _ in read)
    elif isinstance(obj, dict):
        for k, v in obj.items():
            out |= numbers_in(k)
            out |= numbers_in(v)
    elif isinstance(obj, list | tuple):
        for v in obj:
            out |= numbers_in(v)
    return out


def _ok(x: float, dec: int, allowed: set[float]) -> bool:
    tol = 0.5 * 10 ** (-dec) + 1e-9
    for a in allowed:
        for scale in (1.0, 1e-3, 1e-6):
            if abs(x - a * scale) <= tol:
                return True
    return False


def invented_numbers(texts: list[str], allowed: set[float]) -> list[str]:
    """Numbers in `texts` that match nothing in `allowed` (with rounding tolerance)."""
    bad: list[str] = []
    for t in texts:
        for m in _TOKEN.finditer(t):
            reads = _interpretations(m.group(0))
            if not any(all(_ok(abs(v), d, allowed) for v, d in read) for read in reads):
                bad.append(m.group(0))
    return bad


FORBIDDEN_CLAIMS = [
    re.compile(p, re.IGNORECASE)
    for p in (
        r"balanza no miente",
        r"balanza (es|est[áa]) (correcta|calibrada|exacta|precisa)",
        r"balanza mide (bien|correctamente)",
        r"(el )?registro (es|est[áa]) (incorrecto|equivocado|err[óo]neo|malo)",
        r"(el )?registro miente",
        r"(la )?medici[óo]n correcta es",
        r"peso (real|verdadero) es",
    )
]


def forbidden_claims(texts: list[str]) -> list[str]:
    return [p.pattern for t in texts for p in FORBIDDEN_CLAIMS if p.search(t)]


def sentence_count(text: str) -> int:
    return len([s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s])
