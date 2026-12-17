"""Discovery agent endpoints. GET reads the agent memory; the POST routes are the only writes
of the API and never touch the source database (they write the local SQLite memory)."""

import hmac
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..config import Settings
from ..discovery.feedback import FeedbackError, apply_feedback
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


@router.get("")
def list_discoveries(request: Request) -> dict[str, Any]:
    _, store, runner, _ = _st(request)
    items = [_render(d, store.feedback_for(d["id"])) for d in store.list_discoveries()]
    return {"status": runner.status(), "items": items}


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
