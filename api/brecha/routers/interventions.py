from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import select

from ..deps import MAX_PAGE, DbSession, add_log
from ..enums import CaseId, Stage
from ..models import Intervention
from ..schemas import InterventionIn, InterventionOut

router = APIRouter(prefix="/interventions", tags=["interventions"])


def _get(db: DbSession, item_id: str) -> Intervention:
    row = db.get(Intervention, item_id)
    if row is None:
        raise HTTPException(404, "Intervention not found")
    return row


@router.get("", response_model=list[InterventionOut])
def list_interventions(
    db: DbSession,
    case_id: CaseId | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = MAX_PAGE,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[Intervention]:
    stmt = select(Intervention).order_by(Intervention.created_at, Intervention.id)
    if case_id:
        stmt = stmt.where(Intervention.case_id == case_id.value)
    return list(db.scalars(stmt.limit(limit).offset(offset)))


@router.post("", response_model=InterventionOut, status_code=201)
def create_intervention(body: InterventionIn, db: DbSession) -> Intervention:
    row = Intervention(
        **body.model_dump(exclude={"case_id", "owner_role"}),
        case_id=body.case_id.value,
        owner_role=body.owner_role.value,
    )
    db.add(row)
    add_log(
        db, body.case_id, Stage.INTERVENCION, body.owner_role, "Borrador de intervención creado"
    )
    db.commit()
    return row


@router.get("/{item_id}", response_model=InterventionOut)
def get_intervention(item_id: str, db: DbSession) -> Intervention:
    return _get(db, item_id)


@router.put("/{item_id}", response_model=InterventionOut)
def replace_intervention(item_id: str, body: InterventionIn, db: DbSession) -> Intervention:
    row = _get(db, item_id)
    if body.case_id.value != row.case_id:
        raise HTTPException(422, "case_id cannot be changed")
    for key, value in body.model_dump(exclude={"case_id", "owner_role"}).items():
        setattr(row, key, value)
    row.owner_role = body.owner_role.value
    add_log(
        db,
        body.case_id,
        Stage.INTERVENCION,
        body.owner_role,
        "Borrador de intervención actualizado",
    )
    db.commit()
    return row


@router.delete("/{item_id}", status_code=204)
def delete_intervention(item_id: str, db: DbSession) -> Response:
    row = _get(db, item_id)
    db.delete(row)
    db.commit()
    return Response(status_code=204)
