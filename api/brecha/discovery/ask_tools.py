"""Read-only tool box of the Q&A ("Pregúntale al agente").

A strict subset of the analysis tools plus two tools that only read the agent memory and the
static lineage. Nothing here writes to the source, proposes an intervention, or approves anything.
Every call returns {result_id, tool, params, output} like the run tool box, so the same number
guard and citation checks apply.
"""

from collections.abc import Callable
from typing import Any

from ..service import sanitize
from .data import AnalysisData
from .guard import clean_str, sanitize_value
from .lineage import TOPICS, describe
from .store import Store
from .tools import (
    _S,
    TOOL_DEFS,
    ToolError,
    Tools,
    _enum,
    tool_specs,
    validate_args,
)

# Analysis tools that are safe and cheap enough for a question. test_hypothesis is out (a new
# bootstrap per question is not "explaining what was done"), as are the tools that propose or
# verify interventions. retrieve_lessons is out too: it returns free-text human notes.
ANALYSIS_TOOLS = (
    "inspect_data_profile",
    "analyze_cycles",
    "analyze_payload",
    "analyze_fuel",
    "compare_segments",
    "search_previous_findings",
)
DOSSIER_TOOL = "get_discovery_dossier"
SOURCE_TOOL = "describe_source"
ASK_TOOLS = (DOSSIER_TOOL, SOURCE_TOOL, *ANALYSIS_TOOLS)

ASK_DEFS: dict[str, dict[str, Any]] = {
    DOSSIER_TOOL: {
        "description": (
            "Expediente guardado de un descubrimiento: texto, cifras, comprobaciones de la "
            "compuerta de evidencia, revisiones, explicaciones alternativas, límites y "
            "result_ids. Úsala para explicar un hallazgo concreto."
        ),
        "props": {"discovery_id": _S},
    },
    SOURCE_TOOL: {
        "description": (
            "Linaje de una cifra o del método: tablas y columnas lógicas, filtros, cómo se "
            "calcula, tamaño de los datos y en qué sección del Método se explica."
        ),
        "props": {"topic": _enum(list(TOPICS))},
    },
    **{n: TOOL_DEFS[n] for n in ANALYSIS_TOOLS},
}

_ID_KEYS = frozenset(
    {"id", "discovery_id", "result_id", "result_ids", "source_result", "run_id", "evidence_results"}
)
TEST_KEYS = (
    "metric",
    "metric_label",
    "dimension",
    "segment",
    "issue",
    "period",
    "n",
    "clusters",
    "value",
    "reference",
    "effect",
    "effect_unit",
    "ci_low",
    "ci_high",
    "p_value",
    "halves",
    "exact",
    "material",
    "magnitude_rule",
    "method",
    "seed",
    "bootstrap_draws",
    "support_level",
    "alternatives",
)


def ask_specs() -> list[dict[str, Any]]:
    return tool_specs(ASK_TOOLS, ASK_DEFS)


def strip_ids(obj: Any) -> Any:
    """Copy of a tool output without identifier fields (their digits are not claims)."""
    if isinstance(obj, dict):
        return {k: strip_ids(v) for k, v in obj.items() if k not in _ID_KEYS}
    if isinstance(obj, list):
        return [strip_ids(v) for v in obj]
    return obj


def dossier_payload(store: Store, did: str) -> dict[str, Any]:
    """The stored dossier of one discovery, trimmed to what an explanation needs."""
    d = store.get_discovery(did)
    revs = store.revisions(did) if d else []
    if d is None or not revs:
        raise ToolError("Descubrimiento no encontrado")
    cur = next((r for r in revs if r["revision"] == d["current_revision"]), revs[-1])
    item = cur["item"]
    results = store.get_results(list(item.get("result_ids", [])))
    test = next(
        (r for r in results.values() if r["tool"] == "test_hypothesis" and r["output"]), None
    )
    primary: dict[str, Any] | None = None
    if test is not None:
        o = test["output"]
        primary = {
            "result_id": test["result_id"],
            "params": test["params"],
            **{k: o[k] for k in TEST_KEYS if k in o},
            "verification": o.get("verification"),
        }
    gate = cur["gate"] or {}
    return {
        "status": "ok",
        "discovery_id": did,
        "kind": d["kind"],
        "metric": d["metric"],
        "segment_key": clean_str(d["segment_key"]),
        "origin": d["origin"],
        "review_state": d["state"],
        "current_revision": d["current_revision"],
        "support_level": d["support_level"],
        "item": {
            k: item.get(k)
            for k in (
                "question",
                "hypothesis",
                "summary",
                "why_it_matters",
                "recommended_decision",
                "alternatives",
                "limitations",
                "impact",
                "figures",
                "certainty",
                "priority",
                "text_source",
                "verified_numbers",
                "owner_suggested",
                "verification_method",
                "novelty",
                "known_case",
            )
        },
        "evidence": {k: v for k, v in (item.get("evidence") or {}).items() if k != "table"},
        "gate": {
            "passed": gate.get("passed"),
            "q_value": gate.get("q_value"),
            "checks": [
                {"name": c["name"], "passed": c["passed"], "detail": clean_str(c["detail"], 200)}
                for c in gate.get("checks", [])
            ],
        },
        "revisions": [
            {
                "revision": r["revision"],
                "author": r["author"],
                "created_at": r["created_at"],
                "gate_passed": r["gate_passed"],
                "text_source": r["text_source"],
            }
            for r in revs
        ],
        "primary_test": primary,
        "evidence_results": list(item.get("result_ids", [])),
        "human_review": [{"verdict": f["verdict"], "at": f["at"]} for f in store.feedback_for(did)],
    }


class AskToolBox:
    """Executes the allowed tools for ONE question and remembers what they returned."""

    def __init__(
        self,
        store: Store,
        load_data: Callable[[], AnalysisData | None],
        prefix: str,
        persist: Callable[[dict[str, Any]], None] | None = None,
    ) -> None:
        self.store = store
        self._load_data = load_data
        self.prefix = prefix
        self.persist = persist
        self.seq = 0
        self.results: dict[str, dict[str, Any]] = {}
        self.dossier_ids: set[str] = set()
        self.dossier_result_ids: set[str] = set()
        self.topics: set[str] = set()
        self.method_refs: set[str] = set()
        self._data: AnalysisData | None = None
        self._tools: Tools | None = None

    # ---- lazy data -----------------------------------------------------------------------
    def _analysis(self) -> Tools:
        if self._tools is None:
            self._data = self._load_data()
            if self._data is None:
                raise ToolError("No hay datos cargados para analizar")
            self._tools = Tools(self._data, self.store)
        return self._tools

    def dataset(self) -> dict[str, Any] | None:
        try:
            data = self._analysis().data
        except ToolError:
            return None
        both = sum(1 for r in data.rows if r["reg"] is not None and r["real"] is not None)
        return {
            "period": {"from": data.period_from, "to": data.period_to},
            "cycles": len(data.rows),
            "cycles_with_register_and_scale": both,
            "trucks": len(data.segments("volquete")),
            "trucks_with_telemetry": len(data.quality),
        }

    # ---- execution -----------------------------------------------------------------------
    def call(self, name: str, args: Any) -> dict[str, Any]:
        self.seq += 1
        rid = f"{self.prefix}-r{self.seq:03d}"
        params: dict[str, Any] = args if isinstance(args, dict) else {}
        try:
            clean = validate_args(name, args, ASK_DEFS)
            params = clean
            out = sanitize(self._run(name, clean))
        except ToolError as exc:
            out = {"status": "error", "reason": str(exc)}
        except (ValueError, TypeError, KeyError, ZeroDivisionError) as exc:
            out = {"status": "error", "reason": f"Fallo interno ({type(exc).__name__})"}
        rec = {"result_id": rid, "tool": name, "params": sanitize_value(params), "output": out}
        self.results[rid] = rec
        if self.persist:
            self.persist(rec)
        return rec

    def _run(self, name: str, a: dict[str, Any]) -> dict[str, Any]:
        if name == DOSSIER_TOOL:
            out = dossier_payload(self.store, str(a["discovery_id"]))
            self.dossier_ids.add(out["discovery_id"])
            self.dossier_result_ids.update(out["evidence_results"])
            return out
        if name == SOURCE_TOOL:
            topic = str(a["topic"])
            out = describe(topic, self.dataset())
            self.topics.add(topic)
            self.method_refs.update(e["ref"] for e in out.get("explained_in", []))
            return out
        out = getattr(self._analysis(), name)(**a)
        return dict(out)

    # ---- what a citation may point to ------------------------------------------------------
    def valid_result_ids(self) -> set[str]:
        own = {i for i, r in self.results.items() if r["output"].get("status") == "ok"}
        return own | self.dossier_result_ids

    def allowed_numbers_source(self) -> list[Any]:
        """Tool outputs whose numbers the answer may use (identifier fields stripped)."""
        return [strip_ids(r["output"]) for r in self.results.values()]
