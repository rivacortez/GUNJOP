from fastapi import APIRouter, HTTPException, Response
from sqlalchemy import select

from ..deps import DbSession, add_log
from ..enums import CaseId, Stage
from ..models import Learning
from ..schemas import LearningIn, LearningOut

router = APIRouter(prefix="/learning", tags=["learning"])


@router.get("", response_model=list[LearningOut])
def list_learning(db: DbSession) -> list[Learning]:
    return list(db.scalars(select(Learning).order_by(Learning.case_id)))


@router.get("/{case_id}", response_model=LearningOut)
def get_learning(case_id: CaseId, db: DbSession) -> Learning:
    row = db.get(Learning, case_id.value)
    if row is None:
        raise HTTPException(404, "No learning recorded for this case")
    return row


@router.put("/{case_id}", response_model=LearningOut)
def set_learning(case_id: CaseId, body: LearningIn, db: DbSession) -> Learning:
    row = db.get(Learning, case_id.value)
    if row is None:
        row = Learning(case_id=case_id.value)
        db.add(row)
    row.outcome = body.outcome.value
    row.rationale = body.rationale
    row.author_role = body.author_role.value
    add_log(
        db,
        case_id,
        Stage.APRENDIZAJE,
        body.author_role,
        f"Aprendizaje: {body.outcome.value}",
        body.rationale,
    )
    db.commit()
    return row


@router.delete("/{case_id}", status_code=204)
def clear_learning(case_id: CaseId, db: DbSession) -> Response:
    row = db.get(Learning, case_id.value)
    if row is None:
        raise HTTPException(404, "No learning recorded for this case")
    db.delete(row)
    db.commit()
    return Response(status_code=204)
