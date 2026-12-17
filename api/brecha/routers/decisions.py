from fastapi import APIRouter, HTTPException
from sqlalchemy import select

from ..deps import DbSession, add_log
from ..enums import CaseId, Stage
from ..models import Decision
from ..schemas import DecisionIn, DecisionOut

router = APIRouter(prefix="/decisions", tags=["decisions"])


@router.get("", response_model=list[DecisionOut])
def list_decisions(db: DbSession) -> list[Decision]:
    return list(db.scalars(select(Decision).order_by(Decision.case_id)))


@router.get("/{case_id}", response_model=DecisionOut)
def get_decision(case_id: CaseId, db: DbSession) -> Decision:
    row = db.get(Decision, case_id.value)
    if row is None:
        raise HTTPException(404, "Decision not found")
    return row


@router.put("/{case_id}", response_model=DecisionOut)
def set_decision(case_id: CaseId, body: DecisionIn, db: DbSession) -> Decision:
    """Replace the current decision for a case and append an audit entry."""
    row = db.get(Decision, case_id.value)
    if row is None:
        row = Decision(case_id=case_id.value)
        db.add(row)
    previous = row.status
    row.status = body.status.value
    row.justification = body.justification
    row.author_role = body.author_role.value
    add_log(
        db,
        case_id,
        Stage.DECISION,
        body.author_role,
        f"Decisión: {previous or 'pendiente'} -> {body.status.value}",
        body.justification,
    )
    db.commit()
    return row
