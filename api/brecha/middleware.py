"""Pure ASGI middlewares: read-only guard, loopback guard, security headers, error guard."""

import json
import logging
import re
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

log = logging.getLogger("brecha")

READ_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
DOC_PATHS = ("/docs", "/redoc", "/openapi.json")
LOOPBACK = frozenset({"127.0.0.1", "::1", "::ffff:127.0.0.1", "localhost", "testclient"})


async def _send_json(
    send: Send,
    status: int,
    body: dict[str, Any],
    extra: list[tuple[bytes, bytes]] | None = None,
) -> None:
    payload = json.dumps(body).encode()
    headers = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(payload)).encode()),
    ]
    await send(
        {"type": "http.response.start", "status": status, "headers": headers + (extra or [])}
    )
    await send({"type": "http.response.body", "body": payload})


class ReadOnlyMiddleware:
    """Any method other than GET, HEAD or OPTIONS is answered 405, before routing.

    The only exception: POST on `write_pattern` (the discovery agent's own routes, live mode
    only). They write the local agent memory, never the source database.
    """

    def __init__(self, app: ASGIApp, write_pattern: re.Pattern[str] | None = None) -> None:
        self.app = app
        self.write_pattern = write_pattern

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] == "http"
            and scope["method"] == "POST"
            and self.write_pattern is not None
            and self.write_pattern.fullmatch(scope["path"])
        ):
            await self.app(scope, receive, send)
            return
        if scope["type"] == "http" and scope["method"] not in READ_METHODS:
            await _send_json(
                send,
                405,
                {"detail": "This API is read-only: only GET, HEAD and OPTIONS are accepted"},
                [(b"allow", b"GET, HEAD, OPTIONS")],
            )
            return
        await self.app(scope, receive, send)


class LoopbackOnlyMiddleware:
    """Live mode: refuse any client that is not on this machine (defence in depth next to
    binding uvicorn to 127.0.0.1)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            client = scope.get("client")
            host = client[0] if client else ""
            if host not in LOOPBACK:
                await _send_json(send, 403, {"detail": "Live mode only answers local clients"})
                return
        await self.app(scope, receive, send)


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path: str = scope["path"]
        is_doc = path.startswith(DOC_PATHS)

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers: list[tuple[bytes, bytes]] = message.setdefault("headers", [])
                present = {k.lower() for k, _ in headers}
                add = {
                    b"x-content-type-options": b"nosniff",
                    b"x-frame-options": b"DENY",
                    b"referrer-policy": b"no-referrer",
                    b"permissions-policy": b"camera=(), microphone=(), geolocation=()",
                    b"cross-origin-resource-policy": b"cross-origin",
                    b"strict-transport-security": b"max-age=31536000; includeSubDomains",
                }
                if not is_doc:
                    add[b"content-security-policy"] = b"default-src 'none'; frame-ancestors 'none'"
                if b"cache-control" not in present and not path.startswith("/api/v1/datasets"):
                    add[b"cache-control"] = b"no-store"
                headers.extend((k, v) for k, v in add.items() if k not in present)
            await send(message)

        await self.app(scope, receive, send_wrapper)


class ErrorGuardMiddleware:
    """Last line of defense: log server-side, answer with a generic body (no traceback)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def tracking_send(message: Message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, tracking_send)
        except Exception:
            log.exception("unhandled error on %s %s", scope["method"], scope["path"])
            if not started:
                await _send_json(send, 500, {"detail": "Internal server error"})
