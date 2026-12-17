from datetime import UTC, datetime

from fastapi import APIRouter, Response
from sqlalchemy import text

from .. import __version__
from ..deps import DbSession
from ..schemas import HealthOut

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthOut)
def health(db: DbSession, response: Response, strict: bool = False) -> HealthOut:
    """Liveness plus DB connectivity.

    Always 200 while the process serves requests (so a Postgres hiccup on the free
    plan does not make Render restart a healthy web service); the `db` field says
    whether the database answered. `?strict=true` returns 503 when it did not.
    """
    try:
        db.execute(text("SELECT 1"))
        db_state = "ok"
    except Exception:
        db_state = "error"
    if strict and db_state != "ok":
        response.status_code = 503
    return HealthOut(
        status="ok" if db_state == "ok" else "degraded",
        db=db_state,
        version=__version__,
        time=datetime.now(UTC),
    )
