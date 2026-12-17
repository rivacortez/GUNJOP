"""Discovery agent endpoints. GET reads the agent memory; the POST routes are the only writes
of the API and never touch the source database (they write the local SQLite memory)."""

import hmac
from datetime import UTC, date, datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..config import Settings
from ..discovery.agent import AgentLLM
from ..discovery.ask import Asker, AskUnavailableError
from ..discovery.ask_text import clean_question
from ..discovery.feedback import FeedbackError, apply_feedback
from ..discovery.lineage import LINEAGE, describe
from ..discovery.runner import AgentDisabledError, AgentRunner
from ..discovery.store import Store
from ..middleware import LOOPBACK
from ..service import DataService

router = APIRouter(prefix="/discoveries", tags=["discoveries"])


class OutcomeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kpi: str = Field(max_length=60)
    base_start: str = Field(max_length=10)
    base_end: str = Field(max_length=10)
    new_start: str = Field(max_length=10)
    new_end: str = Field(max_length=10)


class FeedbackIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    verdict: Literal["approve", "modify", "request_evidence", "dismiss", "learned"]
    reason: str = Field(default="", max_length=1000)
    role: str = Field(min_length=1, max_length=80)
    edited_proposal: str | None = Field(default=None, max_length=1000)
    outcome: OutcomeIn | None = None


class RunIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    from_: str | None = Field(default=None, alias="from", max_length=10)
    to: str | None = Field(default=None, max_length=10)
    force: bool = False

    @field_validator("from_", "to")
    @classmethod
    def _iso(cls, v: str | None) -> str | None:
        if v is not None:
            date.fromisoformat(v)
        return v


class AskIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(min_length=1, max_length=500)
    discovery_id: str | None = Field(default=None, pattern=r"^[A-Za-z0-9-]{1,40}$")
    thread_id: str | None = Field(default=None, pattern=r"^ask-[0-9a-f]{10}$")


def _st(request: Request) -> tuple[Settings, Store, AgentRunner, DataService]:
    a = request.app.state
    return a.settings, a.agent_store, a.runner, a.service


def require_local_write(request: Request) -> None:
    """Live mode only (the method guard answers 405 in snapshot), loopback client, local
    Origin and, when BRECHA_LOCAL_TOKEN is set, a matching X-Brecha-Token header."""
    settings: Settings = request.app.state.settings
    if not settings.is_live:
        raise HTTPException(405, "Disponible solo en modo live")
    client = request.client
    if (client.host if client else "") not in LOOPBACK:
        raise HTTPException(403, "Solo clientes locales")
    origin = request.headers.get("origin")
    if origin is not None and origin.rstrip("/") not in settings.cors_origin_list:
        raise HTTPException(403, "Origen no permitido")
    token = settings.brecha_local_token.get_secret_value()
    if token and not hmac.compare_digest(request.headers.get("x-brecha-token", ""), token):
        raise HTTPException(403, "Token local inválido")


Write = Annotated[None, Depends(require_local_write)]


def _render(d: dict[str, Any], fb: list[dict[str, Any]]) -> dict[str, Any]:
    item = dict(d["item"])
    last = fb[-1] if fb else None
    item["state"] = d["state"]
    item["revision"] = d["current_revision"]
    item["feedback"] = {
        "verdict": last["verdict"] if last else None,
        "reason": last["reason"] if last else None,
        "at": last["at"] if last else None,
    }
    item["created_at"] = d["first_seen"]
    return item


ASK_UNAVAILABLE = "Las preguntas al agente están desactivadas (agente apagado o ASK_ENABLED=false)"
RATE_WINDOWS = (
    ("rate_per_min", 60, "Hiciste muchas preguntas seguidas; espera un minuto"),
    ("rate_per_day", 86400, "Llegaste al límite de preguntas de hoy"),
)


def _ask_llm(request: Request) -> AgentLLM | None:
    a = request.app.state
    llm: AgentLLM | None = a.ask_llm or a.runner.llm
    return llm if llm is not None and llm.enabled else None


def _rate_limit(settings: Settings, store: Store, client: str) -> None:
    """429 with Retry-After when this client asked too often (the count lives in SQLite)."""
    now = datetime.now(UTC)
    for field, seconds, detail in RATE_WINDOWS:
        limit: int = getattr(settings, f"ask_{field}")
        since = (now - timedelta(seconds=seconds)).isoformat(timespec="seconds")
        if store.count_asks_since(client, since) >= limit:
            oldest = store.oldest_ask_since(client, since)
            wait = seconds
            if oldest:
                wait = max(1, int(seconds - (now - datetime.fromisoformat(oldest)).total_seconds()))
            raise HTTPException(429, detail, headers={"Retry-After": str(wait)})


@router.post("/ask")
async def ask_agent(body: AskIn, request: Request, _: Write) -> dict[str, Any]:
    settings, store, runner, _svc = _st(request)
    if not settings.ask_active or not store.available:
        raise HTTPException(409, ASK_UNAVAILABLE)
    llm = _ask_llm(request)
    if llm is None:
        raise HTTPException(409, "Preguntar al agente necesita OPENAI_API_KEY")
    question = clean_question(body.question)
    if not question:
        raise HTTPException(422, "Escribe una pregunta")
    client = request.client.host if request.client else ""
    discovery_id = body.discovery_id
    tid = body.thread_id
    prev = ""
    if tid:
        thread = store.get_ask_thread(tid)
        if thread is None:
            raise HTTPException(404, "Conversación no encontrada")
        if discovery_id and discovery_id != thread["discovery_id"]:
            raise HTTPException(422, "Esa conversación es de otro hallazgo")
        discovery_id = thread["discovery_id"]
        if store.ask_turns(tid) >= settings.ask_max_turns:
            raise HTTPException(409, "Esta conversación llegó al máximo de preguntas; empieza otra")
        last = [m for m in store.ask_messages(tid) if m["status"] == "answered"][-1:]
        if last and last[0]["answer"]:
            prev = f"{last[0]['question']} -> {last[0]['answer']['answer']['text']}"[:700]
    elif discovery_id and store.get_discovery(discovery_id) is None:
        raise HTTPException(404, "Descubrimiento no encontrado")
    _rate_limit(settings, store, client)
    if tid is None:
        tid = store.create_ask_thread(discovery_id, client)
    mid, seq = store.add_ask_message(tid, client, question)
    asker = Asker(settings, store, llm, runner.inputs, request.app.state.ask_cache)
    try:
        res = await asker.ask(question, discovery_id, mid, f"{tid}-m{seq}", prev)
    except AskUnavailableError as exc:
        store.finish_ask_message(mid, "error", {})
        raise HTTPException(
            503, "El agente no pudo responder ahora. Inténtalo de nuevo en un momento."
        ) from exc
    out: dict[str, Any] = {
        "answer": res.answer,
        "text_source": res.text_source,
        "verified_numbers": res.verified_numbers,
    }
    if res.refused_reason:
        out["refused_reason"] = res.refused_reason
    store.finish_ask_message(mid, res.status, out)
    return {
        "thread_id": tid,
        "message_seq": seq,
        **out,
        "has_payload": bool(store.ask_llm_calls(mid)),
    }


@router.get("/lineage/{topic}")
def get_lineage(topic: str) -> dict[str, Any]:
    """Static data lineage of a figure or of the method (logical names only)."""
    if topic not in LINEAGE:
        raise HTTPException(404, "Tema no encontrado")
    out = describe(topic, None)
    out.pop("dataset", None)
    return out


@router.get("/ask/{thread_id}")
def get_ask_thread(thread_id: str, request: Request) -> dict[str, Any]:
    settings, store, _, _ = _st(request)
    thread = store.get_ask_thread(thread_id)
    if thread is None:
        raise HTTPException(404, "Conversación no encontrada")
    return {
        "thread_id": thread_id,
        "discovery_id": thread["discovery_id"],
        "max_turns": settings.ask_max_turns,
        "messages": store.ask_messages(thread_id),
    }


@router.get("/ask/{thread_id}/{seq}/payload")
def get_ask_payload(thread_id: str, seq: int, request: Request) -> dict[str, Any]:
    _, store, _, _ = _st(request)
    msg = store.ask_message(thread_id, seq)
    calls = store.ask_llm_calls(msg["id"]) if msg else []
    if not calls:
        raise HTTPException(404, "No se envió nada al modelo en esta respuesta")
    return {
        "thread_id": thread_id,
        "seq": seq,
        "model": calls[0]["request"].get("model"),
        "calls": calls,
    }


@router.get("")
def list_discoveries(request: Request) -> dict[str, Any]:
    settings, store, runner, _ = _st(request)
    items = [_render(d, store.feedback_for(d["id"])) for d in store.list_discoveries()]
    status = runner.status()
    status["ask_enabled"] = bool(settings.ask_active and store.available and _ask_llm(request))
    return {"status": status, "items": items}


@router.post("/runs", status_code=202)
def start_run(request: Request, _: Write, body: RunIn | None = None) -> dict[str, Any]:
    settings, _store, runner, _svc = _st(request)
    if not settings.agent_active or not runner.active:
        raise HTTPException(409, "El agente está desactivado (DISCOVERY_AGENT_ENABLED=false)")
    period = None
    if body and (body.from_ or body.to):
        if not (body.from_ and body.to):
            raise HTTPException(422, "Indica 'from' y 'to' juntos")
        period = (body.from_, body.to)
    try:
        rid, skipped = runner.enqueue_manual(period, bool(body and body.force))
    except AgentDisabledError as exc:
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    out: dict[str, Any] = {"run_id": rid}
    if skipped:
        out["skipped"] = True
        out["message"] = "Esta versión de los datos ya fue analizada; usa force para repetirla."
    return out


@router.get("/runs/{run_id}")
def get_run(run_id: str, request: Request) -> dict[str, Any]:
    _, store, _, _ = _st(request)
    run = store.get_run(run_id)
    if run is None:
        raise HTTPException(404, "Ejecución no encontrada")
    return {
        "run_id": run["id"],
        "state": run["state"],
        "trigger": run["trigger"],
        "created_at": run["created_at"],
        "started_at": run["started_at"],
        "finished_at": run["finished_at"],
        "period": {"from": run["period_from"], "to": run["period_to"]},
        "data_version": run["data_version"],
        "message": run["message"],
        "stats": run["stats"],
        "hypotheses": store.run_hypotheses(run_id),
    }


@router.get("/{discovery_id}")
def get_discovery(discovery_id: str, request: Request) -> dict[str, Any]:
    _, store, _, _ = _st(request)
    d = store.get_discovery(discovery_id)
    if d is None:
        raise HTTPException(404, "Descubrimiento no encontrado")
    fb = store.feedback_for(discovery_id)
    current = next((x for x in store.list_discoveries() if x["id"] == discovery_id), None)
    revisions = store.revisions(discovery_id)
    ids = sorted({i for r in revisions for i in r["item"]["result_ids"]})
    return {
        "id": discovery_id,
        "supported": current is not None,
        "item": _render(current, fb) if current else None,
        "state": d["state"],
        "origin": d["origin"],
        "revisions": revisions,
        "feedback": fb,
        "interventions": store.interventions(discovery_id),
        "results": store.get_results(ids),
        "memory": [m for m in store.memory(limit=200) if m["segment"] == d["segment_key"]],
    }


@router.get("/{discovery_id}/payload")
def get_payload(discovery_id: str, request: Request) -> dict[str, Any]:
    settings, store, _, _ = _st(request)
    d = store.get_discovery(discovery_id)
    revs = store.revisions(discovery_id) if d else []
    if not revs:
        raise HTTPException(404, "Descubrimiento no encontrado")
    rev = (
        next((r for r in revs if r["revision"] == d["current_revision"]), revs[-1])
        if d
        else revs[-1]
    )
    calls = store.llm_calls(rev["run_id"])
    if not calls:
        raise HTTPException(404, "El texto salió de la plantilla: no se envió nada a OpenAI")
    return {
        "discovery_id": discovery_id,
        "revision": rev["revision"],
        "run_id": rev["run_id"],
        "model": calls[0]["request"].get("model"),
        "text_source": rev["text_source"],
        "verified_numbers": rev["item"]["verified_numbers"],
        "text_guard": rev["text_guard"],
        "calls": calls,
    }


@router.post("/{discovery_id}/feedback", status_code=204)
def post_feedback(discovery_id: str, body: FeedbackIn, request: Request, _: Write) -> Response:
    settings, store, runner, service = _st(request)
    if not settings.agent_active or not store.available:
        raise HTTPException(409, "El agente está desactivado (DISCOVERY_AGENT_ENABLED=false)")
    try:
        apply_feedback(
            settings, store, runner, service, discovery_id, body.model_dump(exclude_none=False)
        )
    except FeedbackError as exc:
        raise HTTPException(exc.status, exc.detail) from exc
    return Response(status_code=204)
