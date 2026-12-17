"""Application factory."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import __version__
from .config import Settings, get_settings
from .db import make_engine, make_session_factory
from .middleware import (
    BodyLimitMiddleware,
    ErrorGuardMiddleware,
    RateLimitMiddleware,
    SecurityHeadersMiddleware,
)
from .migrate import run_migrations
from .models import AppendOnlyViolation
from .routers import (
    actions,
    admin,
    cases,
    datasets,
    decision_log,
    decisions,
    health,
    interventions,
    learning,
    verifications,
)
from .seed import load_cases, seed_if_needed

API_PREFIX = "/api/v1"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    logging.basicConfig(level=settings.log_level)
    origins = settings.cors_origin_list  # validates the allow-list early

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = make_engine(settings)
        app.state.engine = engine
        app.state.session_factory = make_session_factory(engine)
        if settings.auto_migrate:
            run_migrations(engine)
        with app.state.session_factory() as db:
            seed_if_needed(db, settings)
        yield
        engine.dispose()

    app = FastAPI(
        title="Brecha API",
        version=__version__,
        description=(
            "Backend for Brecha: decisions, actions, interventions, verification "
            "summaries and learning per case. Raw cycle rows are never accepted."
        ),
        lifespan=lifespan,
        docs_url="/docs" if settings.enable_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.enable_docs else None,
    )
    app.state.settings = settings
    app.state.cases = load_cases(settings.cases_file)

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Do not echo `input` back: it may contain the offending payload.
        errors: list[dict[str, Any]] = [
            {"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})

    @app.exception_handler(AppendOnlyViolation)
    async def append_only_handler(_: Request, __: AppendOnlyViolation) -> JSONResponse:
        return JSONResponse(status_code=405, content={"detail": "decision-log is append-only"})

    for r in (
        health.router,
        cases.router,
        decisions.router,
        decision_log.router,
        actions.router,
        interventions.router,
        verifications.router,
        learning.router,
        datasets.router,
        admin.router,
    ):
        app.include_router(r, prefix=API_PREFIX)

    # Added innermost-first: the LAST one added is the outermost layer. CORS sits
    # outside the limiters so 413/429 answers still carry CORS headers.
    app.add_middleware(ErrorGuardMiddleware)
    app.add_middleware(BodyLimitMiddleware, max_bytes=settings.max_body_bytes)
    app.add_middleware(
        RateLimitMiddleware,
        limit=settings.rate_limit_writes,
        window=settings.rate_limit_window_seconds,
        trusted_hops=settings.trust_proxy_hops,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Admin-Token"],
        allow_credentials=False,
        max_age=600,
    )
    app.add_middleware(SecurityHeadersMiddleware)
    return app


def app_factory() -> FastAPI:
    """Entry point for `uvicorn brecha.main:app_factory --factory`."""
    return create_app()
