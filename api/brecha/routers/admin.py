import secrets
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Request

from ..config import Settings
from ..deps import DbSession
from ..schemas import ResetOut
from ..seed import reset_demo

router = APIRouter(prefix="/admin", tags=["admin"])


@router.post("/reset-demo", response_model=ResetOut)
def reset_demo_state(
    request: Request,
    db: DbSession,
    x_admin_token: Annotated[str | None, Header()] = None,
) -> ResetOut:
    settings: Settings = request.app.state.settings
    if settings.admin_token is None:
        raise HTTPException(404, "Not found")  # disabled: behave as if it does not exist
    if x_admin_token is None or not secrets.compare_digest(
        x_admin_token.encode(), settings.admin_token.encode()
    ):
        raise HTTPException(401, "Invalid admin token")
    return ResetOut(status="reset", seeded_actions=reset_demo(db, settings))
