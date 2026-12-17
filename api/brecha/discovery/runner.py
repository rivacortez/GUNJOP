"""Background runner: persistent runs, an in-process scheduler and worker tasks.

Closing the browser never stops a run: runs live in SQLite and are executed by asyncio tasks of
the API process. A worker that died leaves a run in `running`; on startup it is marked `failed`
and the next scheduled tick queues a fresh one.
"""

import asyncio
import contextlib
import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from ..analytics.common import Row
from ..config import Settings
from .agent import AgentLLM
from .data import AnalysisData, build_data
from .pipeline import Pipeline
from .store import Store, now_iso

log = logging.getLogger("brecha.discovery.runner")

Inputs = Callable[[], tuple[list[Row], list[Row], dict[Any, Row]]]
SNAPSHOT_MESSAGE = (
    "El agente de descubrimiento necesita la fuente en vivo (SOURCE_MODE=live): en modo "
    "snapshot no puede ejecutarse."
)
DISABLED_MESSAGE = "El agente de descubrimiento está desactivado (DISCOVERY_AGENT_ENABLED=false)."
POLL_S = 1.0


class AgentDisabledError(RuntimeError):
    """Raised when a run is requested but the agent is not active."""


class AgentRunner:
    def __init__(
        self,
        settings: Settings,
        store: Store,
        inputs: Inputs | None,
        llm: AgentLLM | None,
    ) -> None:
        self.settings = settings
        self.store = store
        self.inputs = inputs
        self.llm = llm if llm is not None and llm.enabled else None
        self.pipeline = Pipeline(settings, store, self.llm)
        self.next_run: datetime | None = None
        self._tasks: list[asyncio.Task[None]] = []
        self._wake: asyncio.Event | None = None
        self._loop: asyncio.AbstractEventLoop | None = None

    @property
    def active(self) -> bool:
        return self.settings.agent_active and self.store.available and self.inputs is not None

    # ---- data ----------------------------------------------------------------------------
    def build(self, period: tuple[str, str] | None = None) -> AnalysisData | None:
        if self.inputs is None:
            raise AgentDisabledError("no source")
        cycles, quality, features = self.inputs()
        return build_data(cycles, quality, features, period)

    # ---- enqueue ---------------------------------------------------------------------------
    def enqueue_manual(self, period: tuple[str, str] | None, force: bool) -> tuple[str, bool]:
        """Returns (run_id, skipped). Idempotent per data version unless forced."""
        if not self.active:
            raise AgentDisabledError(DISABLED_MESSAGE)
        data = self.build(period)
        if data is None:
            raise ValueError("No hay ciclos en ese periodo.")
        done = self.store.analyzed_run(data.version)
        if done and not force:
            return done, True
        rid = self.store.create_run(
            "manual",
            {"period": list(period) if period else None, "force": force},
            data_version=data.version,
        )
        self._notify()
        return rid, False

    def enqueue_followup(self, discovery_id: str, note: dict[str, Any]) -> str:
        if not self.active:
            raise AgentDisabledError(DISABLED_MESSAGE)
        rid = self.store.create_run("followup", {}, target=discovery_id, note=note)
        self._notify()
        return rid

    def _notify(self) -> None:
        if self._loop is not None and self._wake is not None:
            self._loop.call_soon_threadsafe(self._wake.set)

    # ---- lifecycle -------------------------------------------------------------------------
    async def start(self) -> None:
        if not self.active:
            return
        self._loop = asyncio.get_running_loop()
        self._wake = asyncio.Event()
        recovered = self.store.recover_running()
        if recovered:
            log.warning("recovered %d interrupted run(s) as failed", recovered)
        for i in range(self.settings.discovery_max_concurrent_runs):
            self._tasks.append(asyncio.create_task(self._worker(i), name=f"discovery-worker-{i}"))
        self._tasks.append(asyncio.create_task(self._scheduler(), name="discovery-scheduler"))

    async def stop(self) -> None:
        for t in self._tasks:
            t.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()

    async def _scheduler(self) -> None:
        interval = self.settings.discovery_interval_minutes * 60
        while True:
            try:
                await asyncio.to_thread(self._tick)
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("scheduler tick failed")
            self.next_run = datetime.now(UTC) + timedelta(seconds=interval)
            await asyncio.sleep(interval)

    def _tick(self) -> None:
        data = self.build(None)
        if data is None or self.store.active_run():
            return
        if self.store.analyzed_run(data.version):
            log.info("data version %s already analyzed; skipping", data.version)
            return
        self.store.create_run("schedule", {}, data_version=data.version)
        self._notify()

    async def _worker(self, idx: int) -> None:
        assert self._wake is not None  # noqa: S101
        while True:
            run = await asyncio.to_thread(self.store.claim_pending)
            if run is None:
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(self._wake.wait(), timeout=POLL_S)
                self._wake.clear()
                continue
            await self.execute(run)

    async def execute(self, run: dict[str, Any]) -> None:
        """Run one claimed run to a terminal state (never raises except on cancellation)."""
        rid = run["id"]
        try:
            period = (run.get("params") or {}).get("period")
            data = await asyncio.to_thread(self.build, tuple(period) if period else None)
            if data is None:
                self.store.update_run(
                    rid,
                    state="failed",
                    finished_at=now_iso(),
                    message="No hay datos para analizar.",
                )
                return
            self.store.update_run(
                rid,
                data_version=data.version,
                period_from=data.period_from,
                period_to=data.period_to,
            )
            out = await self.pipeline.execute(run, data)
            self.store.update_run(
                rid,
                state=out["state"],
                message=out["message"],
                stats=out["stats"],
                finished_at=now_iso(),
            )
        except asyncio.CancelledError:
            self.store.update_run(
                rid,
                state="failed",
                finished_at=now_iso(),
                message="Interrumpida al detener el servicio.",
            )
            raise
        except Exception as exc:
            log.exception("run %s failed", rid)
            self.store.update_run(
                rid,
                state="failed",
                finished_at=now_iso(),
                message=f"Falló el análisis ({type(exc).__name__}).",
            )

    # ---- status ----------------------------------------------------------------------------
    def status(self) -> dict[str, Any]:
        s = self.settings
        last = self.store.last_finished_run()
        latest = self.store.latest_run()
        llm_on = self.llm is not None or bool(s.openai_api_key.get_secret_value())
        state: str
        message: str | None
        if not s.is_live:
            state, message = "disabled", SNAPSHOT_MESSAGE
        elif not s.discovery_agent_enabled:
            state, message = "disabled", DISABLED_MESSAGE
        elif latest is None:
            state, message = "idle", None
        else:
            state, message = latest["state"], latest["message"]
        scanned = ((last or {}).get("stats") or {}).get("candidates_scanned", 0)
        return {
            "state": state,
            "last_run": (last or {}).get("finished_at"),
            "next_run": self.next_run.isoformat(timespec="seconds")
            if self.next_run and self.active
            else None,
            "model": s.effective_model if llm_on else None,
            "llm": "on" if llm_on else "off",
            "candidates_scanned": int(scanned or 0),
            "message": message,
            "run_id": (latest or {}).get("id"),
            "agent_enabled": s.agent_active,
        }
