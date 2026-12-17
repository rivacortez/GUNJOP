"""Append-only audit trail: only GET and POST exist. PUT/PATCH/DELETE answer 405."""

from typing import Annotated

from fastapi import APIRouter, Query
from sqlalchemy import select

from ..deps import MAX_PAGE, DbSession
from ..enums import CaseId
from ..models import DecisionLogEntry
from ..schemas import LogEntryIn, LogEntryOut

router = APIRouter(prefix="/decision-log", tags=["decision-log"])


@router.get("", response_model=list[LogEntryOut])
def list_log(
    db: DbSession,
    case_id: CaseId | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[DecisionLogEntry]:
    """Newest first."""
    stmt = select(DecisionLogEntry).order_by(DecisionLogEntry.id.desc())
    if case_id:
        stmt = stmt.where(DecisionLogEntry.case_id == case_id.value)
    return list(db.scalars(stmt.limit(limit).offset(offset)))


@router.post("", response_model=LogEntryOut, status_code=201)
def append_log(body: LogEntryIn, db: DbSession) -> DecisionLogEntry:
    entry = DecisionLogEntry(
        case_id=body.case_id.value,
        stage=body.stage.value,
        actor_role=body.actor_role.value,
        what=body.what,
        why=body.why,
    )
    db.add(entry)
    db.commit()
    return entry
