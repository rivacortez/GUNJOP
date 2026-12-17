"""App factory for the SYNTHETIC end-to-end check only. Never use it to run the API.

The normal API answers questions with the real model (OPENAI_API_KEY). The E2E has no key and
must not call OpenAI, so this factory builds the same app and plugs a scripted fake model into
the Q&A only (`ask_llm`); the discovery runs keep the template path, exactly as before.

Why this cannot reach production by accident:
  * the fake lives here, in scripts/, outside the `brecha` package: nothing in the API imports it;
  * `create_app` only receives an `ask_llm` from code that calls it, never from the environment;
  * the factory refuses to start unless BRECHA_E2E_SYNTHETIC names the E2E's own temp directory
    AND the agent memory lives inside it AND no OpenAI key is set.
"""

import json
import os
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from fastapi import FastAPI

from brecha.config import get_settings
from brecha.discovery.agent import AgentLLM
from brecha.main import create_app


def _question(req: dict[str, Any]) -> str:
    content = str(req["input"][0]["content"]) if isinstance(req.get("input"), list) else ""
    start = content.find('source="user_question">')
    if start < 0:
        return ""
    body = content[start:].split("\n", 2)[1]
    return str(json.loads(body).get("question", ""))


def _call(name: str, args: dict[str, Any], n: int) -> Any:
    return SimpleNamespace(
        type="function_call", name=name, arguments=json.dumps(args), call_id=f"e2e-{n}"
    )


def _resp(n: int, calls: list[Any] | None = None, text: str = "") -> Any:
    return SimpleNamespace(
        id=f"resp_e2e_{n}", output=calls or [SimpleNamespace(type="message")], output_text=text
    )


def _unwrap(block: str) -> dict[str, Any]:
    inner = block.split("\n", 1)[1].rsplit("\n", 1)[0]
    data: dict[str, Any] = json.loads(inner)
    return data


class FakeAskClient:
    """Scripted stand-in for the OpenAI client. It classifies by keyword, calls the real tools of
    the Q&A and writes an answer whose numbers all come from those tool results."""

    def __init__(self) -> None:
        self.n = 0
        self.responses = SimpleNamespace(create=self.create)

    async def create(self, **req: Any) -> Any:
        self.n += 1
        fmt = req["text"]["format"]["name"]
        if fmt == "ask_scope":
            q = _question(req).lower()
            if "francia" in q:
                out = ("fuera_de_alcance", False, "fuera_de_tema")
            else:
                out = ("fuente", True, "ninguno")
            return _resp(
                self.n,
                text=json.dumps(
                    {
                        "in_scope": out[1],
                        "category": out[0],
                        "topic": "fuentes",
                        "refusal_reason": out[2],
                    }
                ),
            )
        first = str(req["input"][0].get("content", ""))
        outputs = [i for i in req["input"] if i.get("type") == "function_call_output"]
        if not outputs:
            calls = [_call("describe_source", {"topic": "fuentes"}, self.n)]
            if "finding disc-" in first:
                did = first.split("finding ", 1)[1].split(".", 1)[0]
                calls.insert(
                    0, _call("get_discovery_dossier", {"discovery_id": did}, self.n + 1000)
                )
            return _resp(self.n, calls)
        recs = [_unwrap(str(o["output"])) for o in outputs]
        dossier = next((r for r in recs if r["tool"] == "get_discovery_dossier"), None)
        cites = [{"kind": "source", "ref": "fuentes"}, {"kind": "method", "ref": "m-how"}]
        if dossier:
            o = dossier["output"]
            ev = o["evidence"]
            text = (
                f"Esta cifra sale de {ev['n']} viajes del periodo {ev['period']['from']} a "
                f"{ev['period']['to']}, leídos de la tabla ciclos."
            )
            cites = [
                {"kind": "dossier", "ref": o["discovery_id"]},
                {"kind": "result", "ref": o["evidence_results"][0]},
                *cites,
            ]
        else:
            text = "Los datos salen de las tablas ciclos y telemetria, solo como totales."
        return _resp(
            self.n,
            text=json.dumps(
                {
                    "in_scope": True,
                    "category": "fuente",
                    "text": text,
                    "citations": cites,
                    "suggested_followups": ["¿Qué explicaciones descartaste?"],
                }
            ),
        )


def app_factory() -> FastAPI:
    work = os.environ.get("BRECHA_E2E_SYNTHETIC", "")
    settings = get_settings()
    if not work or not str(settings.db_path).startswith(str(Path(work).resolve())):
        raise RuntimeError("e2e_app is only for the synthetic E2E (its own temp directory)")
    if settings.openai_api_key.get_secret_value():
        raise RuntimeError("e2e_app refuses to start with an OpenAI key in the environment")
    llm = AgentLLM("e2e-fake", "fake-model", client=FakeAskClient(), backoff_s=0.0)
    return create_app(settings, ask_llm=llm)
