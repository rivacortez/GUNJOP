"""Computed aggregates (live or snapshot). Every payload carries a `meta` object."""

from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import JSONResponse

from ..schemas import VerifyRange, VerifyWindow
from ..service import DataService, SnapshotUnavailableError
from ..source import SourceUnavailableError

router = APIRouter(tags=["data"])

Refresh = Annotated[
    bool,
    Query(description="Recompute now. Honoured at most once per REFRESH_MIN_INTERVAL_S (60 s)."),
]
VerifyKpi = Literal["register_gap_pct", "relevo_return_min", "pct_over_120", "hygiene_share_pct"]
MAX_PERIOD_DAYS = 400


def _service(request: Request) -> DataService:
    service: DataService = request.app.state.service
    return service


def _json(payload: dict[str, Any]) -> JSONResponse:
    meta = payload.get("meta", {})
    headers = {"X-Brecha-Source": str(meta.get("source", ""))}
    return JSONResponse(payload, headers=headers)


def _unavailable(exc: Exception) -> HTTPException:
    return HTTPException(503, str(exc))


@router.get("/data/app", summary="Aggregates shown by the app (app-data.json + meta)")
def data_app(request: Request, refresh: Refresh = False) -> JSONResponse:
    try:
        return _json(_service(request).app_data(refresh))
    except SourceUnavailableError as exc:
        raise _unavailable(exc) from exc


@router.get("/data/kpis", summary="KPI baseline (kpis_baseline.json + meta)")
def data_kpis(request: Request, refresh: Refresh = False) -> JSONResponse:
    try:
        return _json(_service(request).kpis(refresh))
    except SourceUnavailableError as exc:
        raise _unavailable(exc) from exc


@router.get("/data/demo-loop", summary="Retrospective before/after demo (demo_loop.json + meta)")
def data_demo_loop(request: Request, refresh: Refresh = False) -> JSONResponse:
    try:
        return _json(_service(request).demo_loop(refresh))
    except SourceUnavailableError as exc:
        raise _unavailable(exc) from exc
    except SnapshotUnavailableError as exc:
        raise HTTPException(404, str(exc)) from exc


@router.get(
    "/verify",
    summary="Before/after verdict for one KPI (same method as analysis/verify.py)",
    description=(
        "Seeded cluster bootstrap (B=2000, seed 20261217), five verdicts and comparability "
        "checks. Live mode computes any period. Snapshot mode only answers the stored "
        "retrospective windows (see /verify/windows); other periods answer 409."
    ),
)
def verify(
    request: Request,
    kpi: VerifyKpi,
    base_start: date,
    base_end: date,
    new_start: date,
    new_end: date,
) -> JSONResponse:
    for lo, hi in ((base_start, base_end), (new_start, new_end)):
        if hi < lo:
            raise HTTPException(422, "each period needs start <= end")
        if (hi - lo).days > MAX_PERIOD_DAYS:
            raise HTTPException(422, f"periods are limited to {MAX_PERIOD_DAYS} days")
    try:
        result, meta = _service(request).verify(
            kpi,
            (base_start.isoformat(), base_end.isoformat()),
            (new_start.isoformat(), new_end.isoformat()),
        )
    except SourceUnavailableError as exc:
        raise _unavailable(exc) from exc
    except SnapshotUnavailableError as exc:
        raise HTTPException(409, str(exc)) from exc
    return _json({**result, "meta": meta})


@router.get(
    "/verify/windows",
    response_model=list[VerifyWindow],
    summary="Periods the snapshot can verify (empty in live mode: any period is allowed)",
)
def verify_windows(request: Request) -> list[dict[str, Any]]:
    return _service(request).demo_windows()


@router.get(
    "/verify/range",
    response_model=VerifyRange,
    summary="First and last day with cycles: the dates a verification can ask about",
    description=(
        "Read-only and cheap (answered from the cached KPIs). Lets the app propose a sensible "
        "'before' and 'after' period and tell when the 'after' data does not exist yet."
    ),
)
def verify_range(request: Request) -> dict[str, Any]:
    try:
        return _service(request).verify_range()
    except SourceUnavailableError as exc:
        raise _unavailable(exc) from exc
