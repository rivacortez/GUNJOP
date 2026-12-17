"""Human review of a discovery: the only write path, and it never touches the source database."""

from typing import Any

from ..config import Settings
from ..service import DataService, SnapshotUnavailableError
from .guard import clean_str
from .runner import AgentRunner
from .store import Store

STATE_OF = {
    "approve": "approved",
    "modify": "modification_requested",
    "request_evidence": "evidence_requested",
    "dismiss": "dismissed",
    "learned": "learned",
}
NEEDS_REASON = {"modify", "request_evidence", "dismiss"}


class FeedbackError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        super().__init__(detail)
        self.status, self.detail = status, detail


def apply_feedback(
    settings: Settings,
    store: Store,
    runner: AgentRunner,
    service: DataService,
    did: str,
    body: dict[str, Any],
) -> None:
    d = store.get_discovery(did)
    if d is None or d["current_revision"] is None:
        raise FeedbackError(404, "Descubrimiento no encontrado")
    verdict: str = body["verdict"]
    reason = clean_str(str(body.get("reason") or ""), 1000)
    role = clean_str(str(body.get("role") or ""), 80)
    edited = clean_str(str(body["edited_proposal"]), 1000) if body.get("edited_proposal") else None
    if verdict in NEEDS_REASON and not reason:
        raise FeedbackError(422, "Este veredicto necesita una razón.")
    if verdict == "modify" and not edited:
        raise FeedbackError(422, "'modify' necesita edited_proposal.")
    state = d["state"]
    outcome: dict[str, Any] | None = None
    if verdict == "learned":
        if state != "approved":
            raise FeedbackError(409, "Aprueba la propuesta antes de registrar un aprendizaje.")
        spec = body.get("outcome")
        if not spec:
            raise FeedbackError(422, "'learned' necesita un resultado del verificador (outcome).")
        try:
            res, _ = service.verify(
                spec["kpi"],
                (spec["base_start"], spec["base_end"]),
                (spec["new_start"], spec["new_end"]),
            )
        except (KeyError, ValueError) as exc:
            raise FeedbackError(422, "Parámetros del verificador inválidos.") from exc
        except SnapshotUnavailableError as exc:
            raise FeedbackError(409, "El verificador no puede responder ese periodo.") from exc
        success = res.get("verdict") == "mejora"
        outcome = {
            "kpi": spec["kpi"],
            "verdict": res.get("verdict"),
            "verdictLabel": res.get("verdictLabel"),
            "diff": res.get("diff"),
            "ci95": res.get("ci95"),
            "periods": {k: spec[k] for k in ("base_start", "base_end", "new_start", "new_end")},
            "success": success,
            "source": "verifier.compare",
        }
    store.add_feedback(did, d["current_revision"], verdict, reason, role, edited, outcome)
    store.set_state(did, STATE_OF[verdict])
    kind, seg = d["kind"], d["segment_key"]
    if verdict == "approve":
        store.update_interventions(did, "approved")
        store.add_memory("recommendation", kind, seg, f"Propuesta aprobada por {role}.", None)
    elif verdict == "dismiss":
        store.update_interventions(did, "dismissed")
        store.add_memory("observation", kind, seg, f"Descartado por {role}: {reason}", None)
    elif verdict == "learned" and outcome is not None:
        store.update_interventions(
            did, "verified_success" if outcome["success"] else "verified_no_improvement", outcome
        )
        if outcome["success"]:
            store.add_memory(
                "validated_knowledge",
                kind,
                seg,
                f"La intervención en {seg} mejoró {outcome['kpi']} según el verificador. {reason}",
                outcome,
            )
        else:
            store.add_memory(
                "observation",
                kind,
                seg,
                f"La intervención en {seg} no mostró mejora en {outcome['kpi']} "
                f"(veredicto: {outcome['verdict']}). {reason}",
                outcome,
            )
    else:  # modify / request_evidence: reformulate as a new revision in a follow-up run
        runner.enqueue_followup(
            did, {"verdict": verdict, "reason": reason, "role": role, "edited_proposal": edited}
        )
