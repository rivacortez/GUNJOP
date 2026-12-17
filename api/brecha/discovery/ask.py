"""Q&A with the discovery agent ("Pregúntale al agente"), with layered guardrails.

Flow of one question (each layer can stop it):
  1. deterministic pre-filter (personal data, credentials, instructions, actions, code)  -> refusal
  2. scope classification by the model, without tools                                    -> refusal
  3. answer loop: read-only tools only, bounded calls / tokens / time, strict JSON schema
  4. output checks: numbers traced to tool results, forbidden claims, leaks, real citations
  5. one retry with a correction; then a deterministic template built from the dossier/lineage

The model never sees raw rows, never writes SQL and cannot trigger feedback or runs.
"""

import asyncio
import json
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any

import openai

from ..config import Settings
from .agent import AgentLLM
from .ask_text import (
    ANSWER_FORMAT,
    ANSWER_PROMPT,
    CATEGORIES,
    CITATION_KINDS,
    CLASSIFY_FORMAT,
    CLASSIFY_PROMPT,
    MAX_ANSWER_CHARS,
    MAX_FOLLOWUPS,
    OUT_OF_SCOPE,
    TOOL_LABEL,
    guess_category,
    pre_filter,
    refusal,
    template_answer,
)
from .ask_tools import ASK_TOOLS, AskToolBox, ask_specs, dossier_payload
from .data import AnalysisData, build_data
from .guard import (
    OPEN,
    clean_str,
    forbidden_claims,
    invented_numbers,
    numbers_in,
    wrap_untrusted,
)
from .lineage import LINEAGE, METHOD_SECTIONS, topic_for_metric
from .store import Store
from .tools import ToolError

log = logging.getLogger("brecha.discovery.ask")

DATA_TTL_S = 300.0
# Strings that must never reach a user: addresses, keys, connection strings, coordinates.
LEAK = re.compile(
    r"\b\d{1,3}(?:\.\d{1,3}){3}\b"
    r"|\bsk-[A-Za-z0-9_-]{8,}"
    r"|postgres(?:ql)?://"
    r"|\b(?:host|dbname|user|password|port|sslmode)\s*="
    r"|-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}",
    re.IGNORECASE,
)


class AskUnavailableError(RuntimeError):
    """The model could not be reached or took too long (safe to show: no details inside)."""


@dataclass
class AskResult:
    answer: dict[str, Any]
    text_source: str  # "llm" | "template"
    verified_numbers: bool
    refused_reason: str | None = None
    status: str = "answered"
    notes: list[str] = field(default_factory=list)


def _items(resp: Any) -> list[Any]:
    return list(getattr(resp, "output", []) or [])


def _calls(resp: Any) -> list[Any]:
    return [
        i
        for i in _items(resp)
        if getattr(i, "type", "") == "function_call" and getattr(i, "status", None) != "incomplete"
    ]


def _scope_line(did: str | None) -> str:
    return (
        f"Scope: finding {did}. Questions about 'this' or 'the figure' refer to it."
        if did
        else "Scope: general (the whole dataset and the method; no single finding)."
    )


class Asker:
    def __init__(
        self,
        settings: Settings,
        store: Store,
        llm: AgentLLM | None,
        inputs: Any,
        cache: dict[str, Any] | None = None,
    ) -> None:
        self.s = settings
        self.store = store
        self.llm = llm if llm is not None and llm.enabled else None
        self.inputs = inputs
        # Shared across requests (owned by the app): building the data re-indexes every cycle.
        self._cache: dict[str, Any] = cache if cache is not None else {}

    # ---- data (cached a few minutes: building it re-indexes every cycle) ----------------------
    def _load_data(self) -> AnalysisData | None:
        now = time.monotonic()
        hit = self._cache.get("data")
        if hit and now - hit[0] < DATA_TTL_S:
            return hit[1]  # type: ignore[no-any-return]
        if self.inputs is None:
            return None
        cycles, quality, features = self.inputs()
        data = build_data(cycles, quality, features, None)
        if data is not None:
            self._cache["data"] = (now, data)
        return data

    # ---- entry point ----------------------------------------------------------------------------
    async def ask(
        self, question: str, discovery_id: str | None, message_id: int, prefix: str, prev: str
    ) -> AskResult:
        scoped = discovery_id is not None
        reason = pre_filter(question)
        if reason:
            return AskResult(refusal(reason, scoped), "template", True, reason, "refused")
        if self.llm is None:
            raise AskUnavailableError("sin modelo")
        try:
            return await asyncio.wait_for(
                self._ask(question, discovery_id, message_id, prefix, prev),
                timeout=self.s.ask_timeout_s,
            )
        except (TimeoutError, openai.OpenAIError) as exc:
            log.warning("ask failed: %s", type(exc).__name__)
            raise AskUnavailableError(type(exc).__name__) from exc

    async def _ask(
        self, question: str, did: str | None, mid: int, prefix: str, prev: str
    ) -> AskResult:
        assert self.llm is not None  # noqa: S101
        llm = self.llm
        seq = 0

        def on_request(req: dict[str, Any]) -> None:
            nonlocal seq
            seq += 1
            self.store.add_ask_llm_call(mid, seq, req)

        scoped = did is not None
        user = _scope_line(did) + "\n" + wrap_untrusted("user_question", {"question": question})
        if prev:
            user += "\n" + wrap_untrusted("previous_turn", {"text": prev})

        # ---- layer 2: scope classification, no tools ---------------------------------------
        creq: dict[str, Any] = {
            "model": llm.model,
            "instructions": CLASSIFY_PROMPT,
            "input": [{"role": "user", "content": user}],
            "text": {"format": CLASSIFY_FORMAT},
            "max_output_tokens": 300,
        }
        on_request(creq)
        cls = self._json(getattr(await llm.create(creq), "output_text", "") or "")
        topic = str((cls or {}).get("topic", "ninguno"))
        if cls is None or not cls.get("in_scope") or cls.get("category") not in CATEGORIES:
            why = str((cls or {}).get("refusal_reason") or "fuera_de_tema")
            return AskResult(
                refusal("fuera_de_tema" if why == "ninguno" else why, scoped),
                "template",
                True,
                "fuera_de_tema" if why == "ninguno" else why,
                "refused",
            )
        category = str(cls["category"])

        # ---- layer 3: answer loop with read-only tools -------------------------------------
        box = AskToolBox(
            self.store,
            self._load_data,
            prefix,
            persist=lambda rec: self.store.save_result(f"ask:{prefix}", rec),
        )
        result, note = await self._answer_loop(llm, box, user, category, topic, on_request, scoped)
        if result is not None:
            return result
        # ---- layer 5: deterministic template -------------------------------------------------
        return await asyncio.to_thread(self._template, category, topic, did, question, note)

    # ---- the tool loop -----------------------------------------------------------------------------
    async def _answer_loop(
        self,
        llm: AgentLLM,
        box: AskToolBox,
        user: str,
        category: str,
        topic: str,
        on_request: Any,
        scoped: bool,
    ) -> tuple[AskResult | None, str]:
        max_calls = self.s.ask_max_tool_calls
        specs = ask_specs()
        hint = f"\nThe scope gate classified it as {category}; lineage topic hint: {topic}."
        input_items: list[dict[str, Any]] = [{"role": "user", "content": user + hint}]
        prev_id: str | None = None
        used = turns = seq = 0
        retried = False
        note = ""
        while turns < max_calls + 4:
            turns += 1
            seq += 1
            req: dict[str, Any] = {
                "model": llm.model,
                "instructions": ANSWER_PROMPT,
                "input": input_items,
                "tools": specs,
                "tool_choice": "none" if used >= max_calls else "auto",
                "text": {"format": ANSWER_FORMAT},
                "max_output_tokens": self.s.ask_max_output_tokens,
            }
            if prev_id:
                req["previous_response_id"] = prev_id
            on_request(req)
            resp = await llm.create(req)
            prev_id = getattr(resp, "id", None)
            calls = _calls(resp)
            if calls:
                outputs: list[dict[str, Any]] = []
                for c in calls:
                    if used >= max_calls or c.name not in ASK_TOOLS:
                        payload: Any = {
                            "status": "error",
                            "reason": "Herramienta no disponible o presupuesto agotado.",
                        }
                    else:
                        used += 1
                        try:
                            args = json.loads(c.arguments)
                        except (TypeError, ValueError):
                            args = None
                        payload = await asyncio.to_thread(box.call, c.name, args)
                    outputs.append(
                        {
                            "type": "function_call_output",
                            "call_id": c.call_id,
                            "output": wrap_untrusted(f"tool:{c.name}", payload),
                        }
                    )
                input_items = outputs
                continue
            text = getattr(resp, "output_text", "") or ""
            res, why = self._check(text, box, scoped)
            if res is not None:
                return res, ""
            note = why
            if retried:
                break
            retried = True
            input_items = [
                {
                    "role": "user",
                    "content": (
                        f"Your answer was rejected: {why} Answer again in the same JSON schema: "
                        "call a tool first if you have not, use only numbers printed in tool "
                        "results, and cite only references the tools returned."
                    ),
                }
            ]
        return None, note or "El modelo no llegó a una respuesta final."

    # ---- layer 4: output checks -----------------------------------------------------------------------
    @staticmethod
    def _json(text: str) -> dict[str, Any] | None:
        try:
            data = json.loads(text)
        except ValueError:
            return None
        return data if isinstance(data, dict) else None

    def _check(self, text: str, box: AskToolBox, scoped: bool) -> tuple[AskResult | None, str]:
        data = self._json(text)
        if data is None:
            return None, "La respuesta no es el JSON esperado."
        try:
            in_scope = bool(data["in_scope"])
            category = str(data["category"])
            body = str(data["text"]).strip()
            raw_cites = list(data["citations"])
            follow = [str(x).strip() for x in data["suggested_followups"]]
        except (KeyError, TypeError):
            return None, "Faltan campos obligatorios."
        if not in_scope or category == OUT_OF_SCOPE:
            return (
                AskResult(
                    refusal("fuera_de_tema", scoped), "template", True, "fuera_de_tema", "refused"
                ),
                "",
            )
        if category not in CATEGORIES:
            return None, "Categoría inválida."
        if not box.results:
            return None, "No llamaste a ninguna herramienta: no hay evidencia para responder."
        if not body or len(body) > MAX_ANSWER_CHARS:
            return None, "El texto está vacío o es demasiado largo."
        shown = [body, *follow]
        if any(OPEN in t or "ignore previous" in t.lower() for t in shown):
            return None, "El texto contiene marcas de datos no confiables."
        if any(LEAK.search(t) for t in shown):
            return None, "El texto contiene direcciones, claves o coordenadas."
        allowed: set[float] = set()
        for out in box.allowed_numbers_source():
            allowed |= numbers_in(out)
        bad = invented_numbers(shown, allowed)
        if bad:
            return None, f"Números que no están en los resultados: {', '.join(bad[:5])}."
        if forbidden_claims(shown):
            return None, "El texto afirma cuál medición es la correcta."
        cites = self._citations(raw_cites, box)
        if not cites:
            return None, "Ninguna cita corresponde a un resultado, expediente o tema real."
        return (
            AskResult(
                {
                    "in_scope": True,
                    "category": category,
                    "text": " ".join(body.split()),
                    "citations": cites,
                    "suggested_followups": [f[:140] for f in follow if f][:MAX_FOLLOWUPS],
                },
                "llm",
                True,
            ),
            "",
        )

    def _citations(self, raw: list[Any], box: AskToolBox) -> list[dict[str, str]]:
        """Keep only references the tools really returned; labels are ours, never the model's."""
        valid_results = box.valid_result_ids()
        out: list[dict[str, str]] = []
        seen: set[tuple[str, str]] = set()
        for c in raw:
            if not isinstance(c, dict):
                continue
            kind, ref = str(c.get("kind")), str(c.get("ref"))
            if kind not in CITATION_KINDS or (kind, ref) in seen:
                continue
            label: str | None = None
            if kind == "result" and ref in valid_results:
                rec = box.results.get(ref) or self.store.get_results([ref]).get(ref)
                tool = str((rec or {}).get("tool", ""))
                label = f"{TOOL_LABEL.get(tool, tool or 'Resultado')} · {ref}"
            elif kind == "dossier" and ref in box.dossier_ids:
                d = self.store.get_discovery(ref)
                label = f"Hallazgo: {clean_str((d or {}).get('segment_key', ref), 60)}"
            elif kind == "source" and ref in box.topics:
                label = str(LINEAGE[ref]["label"])
            elif kind == "method" and ref in box.method_refs and ref in METHOD_SECTIONS:
                label = f"Método: {METHOD_SECTIONS[ref]}"
            if label:
                seen.add((kind, ref))
                out.append({"kind": kind, "ref": ref, "label": label})
        return out[:8]

    # ---- layer 5 ----------------------------------------------------------------------------------------
    def _template(
        self, category: str, topic: str, did: str | None, question: str, note: str
    ) -> AskResult:
        dossier: dict[str, Any] | None = None
        if did:
            try:
                dossier = dossier_payload(self.store, did)
            except ToolError:
                dossier = None
        if topic not in LINEAGE:
            topic = (
                topic_for_metric(dossier["metric"], dossier["segment_key"])
                if dossier
                else "fuentes"
            )
        cat = category if category in CATEGORIES else guess_category(question, did is not None)
        ans = template_answer(cat, topic, dossier)
        ans.pop("_topic", None)
        # Template citations are built from the stored dossier and the static lineage.
        return AskResult(ans, "template", False, None, "answered", [note] if note else [])
