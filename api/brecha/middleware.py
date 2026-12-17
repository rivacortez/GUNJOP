"""Pure ASGI middlewares: security headers, body size limit, write rate limit, error guard."""

import json
import logging
import time
from collections import deque
from typing import Any

from starlette.types import ASGIApp, Message, Receive, Scope, Send

log = logging.getLogger("brecha")

WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
DOC_PATHS = ("/docs", "/redoc", "/openapi.json")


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
        {
            "type": "http.response.start",
            "status": status,
            "headers": headers + (extra or []),
        }
    )
    await send({"type": "http.response.body", "body": payload})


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


class BodyTooLargeError(Exception):
    pass


class BodyLimitMiddleware:
    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        for name, value in scope["headers"]:
            if name == b"content-length":
                try:
                    too_big = int(value) > self.max_bytes
                except ValueError:
                    too_big = True
                if too_big:
                    await _send_json(send, 413, {"detail": "Request body too large"})
                    return
        received = 0
        exceeded = False
        responded = False

        async def counting_receive() -> Message:
            nonlocal received, exceeded
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_bytes:
                    exceeded = True
                    # Frameworks may wrap this error (e.g. into a 400); the
                    # response is replaced with a 413 in guarded_send below.
                    raise BodyTooLargeError
            return message

        async def guarded_send(message: Message) -> None:
            nonlocal responded
            if exceeded:
                if not responded:
                    responded = True
                    await _send_json(send, 413, {"detail": "Request body too large"})
                return
            await send(message)

        try:
            await self.app(scope, counting_receive, guarded_send)
        except BodyTooLargeError:
            if not responded:
                await _send_json(send, 413, {"detail": "Request body too large"})


def client_ip(scope: Scope, trusted_hops: int) -> str:
    """Client address. Behind `trusted_hops` proxies, take the entry that the
    nearest trusted proxy appended to X-Forwarded-For (anything left of it is
    client-controlled and ignored)."""
    if trusted_hops > 0:
        for name, value in scope["headers"]:
            if name == b"x-forwarded-for":
                parts = [p.strip() for p in value.decode("latin-1").split(",") if p.strip()]
                if len(parts) >= trusted_hops:
                    return str(parts[-trusted_hops])
    client = scope.get("client")
    return str(client[0]) if client else "unknown"


class RateLimitMiddleware:
    """Sliding-window limiter per IP for write methods. In-memory and per process:
    adequate for a single free instance, not for a scaled-out deployment."""

    def __init__(self, app: ASGIApp, limit: int, window: int, trusted_hops: int) -> None:
        self.app = app
        self.limit = limit
        self.window = window
        self.trusted_hops = trusted_hops
        self.hits: dict[str, deque[float]] = {}

    def _allow(self, ip: str) -> int:
        """Return 0 if allowed, else seconds to wait."""
        now = time.monotonic()
        if len(self.hits) > 10_000:
            self.hits = {k: v for k, v in self.hits.items() if v and now - v[-1] < self.window}
        q = self.hits.setdefault(ip, deque())
        while q and now - q[0] >= self.window:
            q.popleft()
        if len(q) >= self.limit:
            return max(1, int(self.window - (now - q[0])) + 1)
        q.append(now)
        return 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] not in WRITE_METHODS:
            await self.app(scope, receive, send)
            return
        wait = self._allow(client_ip(scope, self.trusted_hops))
        if wait:
            await _send_json(
                send,
                429,
                {"detail": "Too many requests"},
                [(b"retry-after", str(wait).encode())],
            )
            return
        await self.app(scope, receive, send)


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
        except BodyTooLargeError:
            raise
        except Exception:
            log.exception("unhandled error on %s %s", scope["method"], scope["path"])
            if not started:
                await _send_json(send, 500, {"detail": "Internal server error"})
