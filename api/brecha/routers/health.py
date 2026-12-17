from datetime import UTC, datetime

from fastapi import APIRouter, Request, Response

from .. import __version__
from ..schemas import HealthOut, SourceStatus
from ..service import DataService

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthOut)
def health(request: Request, response: Response, strict: bool = False) -> HealthOut:
    """Liveness, mode and (live mode) whether the source database answers.

    Always 200 while the process serves requests; `source.reachable` is null in snapshot
    mode. `?strict=true` returns 503 when the live source is not reachable.
    """
    service: DataService = request.app.state.service
    reachable = service.source_reachable()
    degraded = reachable is False
    if strict and degraded:
        response.status_code = 503
    return HealthOut(
        status="degraded" if degraded else "ok",
        mode=service.mode,
        source=SourceStatus(reachable=reachable),
        version=__version__,
        time=datetime.now(UTC),
    )
