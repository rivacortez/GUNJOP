from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from sqlalchemy import select

from ..deps import MAX_PAGE, DbSession, add_log
from ..enums import CaseId, Stage
from ..models import Verification
from ..schemas import VerificationIn, VerificationOut

router = APIRouter(prefix="/verifications", tags=["verifications"])


def _to_out(v: Verification) -> VerificationOut:
    return VerificationOut.model_validate(
        {
            "id": v.id,
            "case_id": v.case_id,
            "kpi_id": v.kpi_id,
            "author_role": v.author_role,
            "baseline": {
                "period": {"start": v.baseline_from, "end": v.baseline_to},
                "n": v.baseline_n,
                "clusters": v.baseline_clusters,
            },
            "new": {
                "period": {"start": v.new_from, "end": v.new_to},
                "n": v.new_n,
                "clusters": v.new_clusters,
            },
            "effect": v.effect,
            "ci_low": v.ci_low,
            "ci_high": v.ci_high,
            "unit": v.unit,
            "verdict": v.verdict,
            "checks": v.checks,
            "notes": v.notes,
            "created_at": v.created_at,
        }
    )


def _get(db: DbSession, item_id: str) -> Verification:
    row = db.get(Verification, item_id)
    if row is None:
        raise HTTPException(404, "Verification not found")
    return row


@router.get("", response_model=list[VerificationOut])
def list_verifications(
    db: DbSession,
    case_id: CaseId | None = None,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[VerificationOut]:
    stmt = select(Verification).order_by(Verification.created_at.desc(), Verification.id)
    if case_id:
        stmt = stmt.where(Verification.case_id == case_id.value)
    return [_to_out(v) for v in db.scalars(stmt.limit(limit).offset(offset))]


@router.post("", response_model=VerificationOut, status_code=201)
def create_verification(body: VerificationIn, db: DbSession) -> VerificationOut:
    row = Verification(
        case_id=body.case_id.value,
        kpi_id=body.kpi_id.value,
        author_role=body.author_role.value,
        baseline_from=body.baseline.period.start,
        baseline_to=body.baseline.period.end,
        new_from=body.new.period.start,
        new_to=body.new.period.end,
        baseline_n=body.baseline.n,
        new_n=body.new.n,
        baseline_clusters=body.baseline.clusters,
        new_clusters=body.new.clusters,
        effect=body.effect,
        ci_low=body.ci_low,
        ci_high=body.ci_high,
        unit=body.unit,
        verdict=body.verdict.value,
        checks=[c.model_dump() for c in body.checks],
        notes=body.notes,
    )
    db.add(row)
    add_log(
        db,
        body.case_id,
        Stage.MEDICION,
        body.author_role,
        f"Verificación guardada: {body.verdict.value}",
    )
    db.commit()
    return _to_out(row)


@router.get("/{item_id}", response_model=VerificationOut)
def get_verification(item_id: str, db: DbSession) -> VerificationOut:
    return _to_out(_get(db, item_id))


@router.delete("/{item_id}", status_code=204)
def delete_verification(item_id: str, db: DbSession) -> Response:
    db.delete(_get(db, item_id))
    db.commit()
    return Response(status_code=204)
