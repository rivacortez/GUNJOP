from fastapi import APIRouter, HTTPException, Request

from ..enums import CaseId
from ..schemas import CaseOut

router = APIRouter(prefix="/cases", tags=["cases"])


@router.get("", response_model=list[CaseOut])
def list_cases(request: Request) -> list[CaseOut]:
    cases: list[CaseOut] = request.app.state.cases
    return cases


@router.get("/{case_id}", response_model=CaseOut)
def get_case(case_id: CaseId, request: Request) -> CaseOut:
    for c in request.app.state.cases:
        if c.id == case_id:
            return c  # type: ignore[no-any-return]
    raise HTTPException(404, "Case not found")
