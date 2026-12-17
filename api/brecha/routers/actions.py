from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import select

from ..deps import MAX_PAGE, DbSession, add_log
from ..enums import ActionState, CaseId, Role, Stage
from ..models import Action
from ..schemas import ActionIn, ActionOut, ActionPatch

router = APIRouter(prefix="/actions", tags=["actions"])


def _get(db: DbSession, action_id: str) -> Action:
    row = db.get(Action, action_id)
    if row is None:
        raise HTTPException(404, "Action not found")
    return row


@router.get("", response_model=list[ActionOut])
def list_actions(
    db: DbSession,
    case_id: CaseId | None = None,
    state: ActionState | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = MAX_PAGE,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[Action]:
    stmt = select(Action).order_by(Action.created_at, Action.id)
    if case_id:
        stmt = stmt.where(Action.case_id == case_id.value)
    if state:
        stmt = stmt.where(Action.state == state.value)
    return list(db.scalars(stmt.limit(limit).offset(offset)))


@router.post("", response_model=ActionOut, status_code=201)
def create_action(body: ActionIn, db: DbSession) -> Action:
    row = Action(
        case_id=body.case_id.value,
        title=body.title,
        owner_role=body.owner_role.value,
        state=body.state.value,
        due_date=body.due_date,
        notes=body.notes,
        kpi_id=body.kpi_id.value if body.kpi_id else None,
        origin=body.origin.value,
    )
    db.add(row)
    add_log(db, body.case_id, Stage.INTERVENCION, body.owner_role, f"Acción creada: {body.title}")
    db.commit()
    return row


@router.get("/{action_id}", response_model=ActionOut)
def get_action(action_id: str, db: DbSession) -> Action:
    return _get(db, action_id)


@router.patch("/{action_id}", response_model=ActionOut)
def update_action(action_id: str, body: ActionPatch, db: DbSession) -> Action:
    row = _get(db, action_id)
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        return row
    for non_nullable in ("title", "owner_role", "state", "notes"):
        if non_nullable in changes and changes[non_nullable] is None:
            raise HTTPException(422, f"{non_nullable} cannot be null")
    old_state = row.state
    for key, value in changes.items():
        setattr(row, key, value.value if hasattr(value, "value") else value)
    if "state" in changes and row.state != old_state:
        add_log(
            db,
            row.case_id,
            Stage.INTERVENCION,
            Role(row.owner_role),
            f'Acción "{row.title}": {old_state} -> {row.state}',
        )
    db.commit()
    return row


@router.delete("/{action_id}", status_code=204)
def delete_action(action_id: str, db: DbSession) -> Response:
    row = _get(db, action_id)
    add_log(
        db, row.case_id, Stage.INTERVENCION, Role(row.owner_role), f"Acción eliminada: {row.title}"
    )
    db.delete(row)
    db.commit()
    return Response(status_code=204)
