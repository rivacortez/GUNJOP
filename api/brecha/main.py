"""Application factory. The API is read-only: GET, HEAD and OPTIONS only."""

import logging
import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import __version__
from .cases import load_cases
from .config import Settings, get_settings
from .discovery.agent import AgentLLM
from .discovery.runner import AgentRunner
from .discovery.store import Store
from .middleware import (
    ErrorGuardMiddleware,
    LoopbackOnlyMiddleware,
    ReadOnlyMiddleware,
    SecurityHeadersMiddleware,
)
from .routers import cases, data, datasets, discoveries, health
from .service import DataService
from .source import SourceDB

API_PREFIX = "/api/v1"
# The ONLY non-GET routes of the API (live mode): agent runs, feedback and questions.
WRITE_ROUTES = re.compile(rf"{re.escape(API_PREFIX)}/discoveries/(runs|ask|[A-Za-z0-9-]+/feedback)")


def create_app(
    settings: Settings | None = None,
    service: DataService | None = None,
    agent_llm: AgentLLM | None = None,
    ask_llm: AgentLLM | None = None,
) -> FastAPI:
    settings = settings or get_settings()
    settings.validate_runtime()
    logging.basicConfig(level=settings.log_level)
    origins = settings.cors_origin_list  # validates the allow-list early
    if service is None:
        db = (
            SourceDB(settings.source_dsn, settings.statement_timeout_s, settings.pool_max_size)
            if settings.is_live
            else None
        )
        service = DataService(settings, db)
    svc = service
    agent_store = Store(settings.db_path, create=settings.agent_active)
    key = settings.openai_api_key.get_secret_value()
    llm = agent_llm or (AgentLLM(key, settings.effective_model) if key else None)
    runner = AgentRunner(
        settings, agent_store, svc.discovery_inputs if settings.is_live else None, llm
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        await runner.start()
        yield
        await runner.stop()
        agent_store.close()
        svc.close()

    app = FastAPI(
        title="Brecha API",
        version=__version__,
        description=(
            "Read-only backend for Brecha. It serves aggregates computed live from the "
            "challenge's source database (SOURCE_MODE=live) or from a stored snapshot "
            "(SOURCE_MODE=snapshot, the default). Operator names, GPS coordinates and "
            "row-level records are never returned."
        ),
        lifespan=lifespan,
        docs_url="/docs" if settings.enable_docs else None,
        redoc_url=None,
        openapi_url="/openapi.json" if settings.enable_docs else None,
    )
    app.state.settings = settings
    app.state.service = svc
    app.state.cases = load_cases(settings.cases_file)
    app.state.agent_store = agent_store
    app.state.runner = runner
    # The model that answers questions. None = the same one the runs use (the normal case); only
    # scripts that build the app themselves (the synthetic E2E) ever pass another.
    app.state.ask_llm = ask_llm
    app.state.ask_cache = {}  # analysis data reused between questions (see discovery/ask.py)

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Do not echo `input` back.
        errors: list[dict[str, Any]] = [
            {"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": jsonable_encoder(errors)})

    for r in (health.router, data.router, datasets.router, cases.router, discoveries.router):
        app.include_router(r, prefix=API_PREFIX)

    # Added innermost-first: the LAST one added is the outermost layer. CORS sits outside
    # the guards so their answers (405, 403) still carry CORS headers.
    app.add_middleware(ErrorGuardMiddleware)
    app.add_middleware(ReadOnlyMiddleware, write_pattern=WRITE_ROUTES if settings.is_live else None)
    if settings.is_live:
        app.add_middleware(LoopbackOnlyMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "HEAD", "OPTIONS", "POST"]
        if settings.is_live
        else ["GET", "HEAD", "OPTIONS"],
        allow_headers=["Content-Type", "X-Brecha-Token"] if settings.is_live else ["Content-Type"],
        allow_credentials=False,
        max_age=600,
    )
    app.add_middleware(SecurityHeadersMiddleware)
    return app


def app_factory() -> FastAPI:
    """Entry point for `uvicorn brecha.main:app_factory --factory`."""
    return create_app()
