"""Data service: one computation path behind two sources, with a TTL cache.

  live      cycles + telemetry aggregates are read from the source DB (4 read-only queries),
            then the pure functions in brecha.analytics produce the payloads.
  snapshot  the stored JSON files are served as they are.

Everything is computed once, cached for CACHE_TTL_S, and `refresh` is honoured at most
once per REFRESH_MIN_INTERVAL_S.
"""

import json
import logging
import math
import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

from .analytics import verifier
from .analytics.appdata import build_app_data
from .analytics.common import Row
from .config import Settings
from .source import SourceDB

log = logging.getLogger("brecha.service")

APP_FILE = "app-data.json"
KPIS_FILE = "kpis_baseline.json"
DEMO_FILE = "demo_loop.json"

DEMO_NOTE = (
    "Comprobación retrospectiva con datos históricos. Los hallazgos se descubrieron usando "
    "todo el mes, por lo que esta separación no es una validación independiente; sirve para "
    "demostrar cómo funciona el verificador. No hubo intervención documentada; si aparece una "
    "diferencia, puede deberse a disponibilidad de equipos, tráfico, rutas o material."
)

VERIFY_KPIS = tuple(verifier.METRICS)
MAX_VERIFY_CACHE = 64


class SnapshotUnavailableError(RuntimeError):
    """The period asked for cannot be answered from the stored snapshot."""


def sanitize(obj: Any) -> Any:
    """Make a payload strict-JSON safe: NaN / inf become null."""
    if isinstance(obj, float):
        return obj if math.isfinite(obj) else None
    if isinstance(obj, dict):
        return {k: sanitize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [sanitize(v) for v in obj]
    return obj


@dataclass
class Meta:
    source: str
    generated_at: str
    query_ms: int
    cache_ttl_s: int
    refresh_throttled: bool = False

    def as_dict(self) -> dict[str, Any]:
        d: dict[str, Any] = {
            "source": self.source,
            "generated_at": self.generated_at,
            "query_ms": self.query_ms,
            "cache_ttl_s": self.cache_ttl_s,
        }
        if self.refresh_throttled:
            d["refresh_throttled"] = True
        return d


@dataclass
class Bundle:
    app: dict[str, Any]
    kpis: dict[str, Any]
    demo_loop: dict[str, Any] | None
    rows: list[Row] | None  # prepared cycles (live only); never serialised
    generated_at: str
    query_ms: int
    verify_cache: dict[tuple[str, str, str, str, str], dict[str, Any]] = field(default_factory=dict)
    # Live inputs kept for the discovery agent (aggregated downstream; never serialised).
    raw_cycles: list[Row] | None = None
    raw_quality: list[Row] | None = None
    raw_features: dict[Any, Row] | None = None


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _fmt_day(iso: str) -> str:
    d = date.fromisoformat(iso)
    months = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"]
    return f"{d.day} {months[d.month - 1]}"


class DataService:
    def __init__(self, settings: Settings, db: SourceDB | None = None) -> None:
        self.settings = settings
        self.db = db
        self._lock = threading.Lock()
        self._verify_lock = threading.Lock()
        self._bundle: Bundle | None = None
        self._loaded_at = 0.0  # monotonic time of the last (re)computation
        self._ping_at = 0.0
        self._ping_ok = False

    # ---- loading ---------------------------------------------------------------
    @property
    def mode(self) -> str:
        return self.settings.source_mode

    def _load_snapshot(self) -> Bundle:
        t0 = time.perf_counter()
        d = self.settings.resolved_data_dir
        app: dict[str, Any] = _read_json(d / APP_FILE)
        kpis: dict[str, Any] = _read_json(d / KPIS_FILE)
        demo_path = d / DEMO_FILE
        demo = _read_json(demo_path) if demo_path.is_file() else None
        ms = round((time.perf_counter() - t0) * 1000)
        return Bundle(app, kpis, demo, None, _now(), ms)

    def _load_live(self) -> Bundle:
        if self.db is None:
            raise RuntimeError("live mode without a source")
        src = self.db.load()
        t0 = time.perf_counter()
        app = build_app_data(src.cycles, src.features, src.gaps, src.quality)
        rows = verifier.prepare(src.cycles)
        if not rows:
            raise RuntimeError("the source returned no cycles")
        tel = verifier.telemetry_kpis(src.quality)
        first = min(r["start"] for r in rows).date().isoformat()
        last = max(r["start"] for r in rows).date().isoformat()
        kpis = verifier.build_kpis_payload(
            rows, tel, f"Datos en vivo · {first} – {last}", source="db"
        )
        log.info("computed live payloads in %d ms", round((time.perf_counter() - t0) * 1000))
        return Bundle(
            sanitize(app),
            sanitize(kpis),
            None,
            rows,
            _now(),
            src.query_ms,
            raw_cycles=src.cycles,
            raw_quality=src.quality,
            raw_features=src.features,
        )

    def _fresh(self, refresh: bool) -> tuple[Bundle, bool]:
        """Return the cached bundle, recomputing when expired or refreshed. Single flight."""
        s = self.settings
        with self._lock:
            now = time.monotonic()
            throttled = False
            stale = self._bundle is None or (now - self._loaded_at) >= s.cache_ttl_s
            if refresh and self._bundle is not None and not stale:
                if now - self._loaded_at >= s.refresh_min_interval_s:
                    stale = True
                else:
                    throttled = True
            if stale:
                self._bundle = self._load_live() if s.is_live else self._load_snapshot()
                self._loaded_at = time.monotonic()
            assert self._bundle is not None  # noqa: S101
            return self._bundle, throttled

    def _meta(self, b: Bundle, throttled: bool) -> dict[str, Any]:
        return Meta(
            source=self.mode,
            generated_at=b.generated_at,
            query_ms=b.query_ms,
            cache_ttl_s=self.settings.cache_ttl_s,
            refresh_throttled=throttled,
        ).as_dict()

    # ---- payloads ---------------------------------------------------------------
    def app_data(self, refresh: bool = False) -> dict[str, Any]:
        b, th = self._fresh(refresh)
        return {**b.app, "meta": self._meta(b, th)}

    def kpis(self, refresh: bool = False) -> dict[str, Any]:
        b, th = self._fresh(refresh)
        return {**b.kpis, "meta": self._meta(b, th)}

    def demo_loop(self, refresh: bool = False) -> dict[str, Any]:
        b, th = self._fresh(refresh)
        if b.demo_loop is None:
            if b.rows is None:
                raise SnapshotUnavailableError("demo-loop is not available")
            with self._verify_lock:
                if b.demo_loop is None:
                    b.demo_loop = self._compute_demo(b.rows)
        return {**b.demo_loop, "meta": self._meta(b, th)}

    def _compute_demo(self, rows: list[Row]) -> dict[str, Any]:
        cutoff = self.settings.demo_cutoff
        before, after = verifier.split_at(rows, cutoff)
        results = {
            case: verifier.compare(before, after, metric)
            for case, metric in verifier.CASE_METRIC.items()
        }
        any_r = next(iter(results.values()))
        demo: dict[str, Any] = sanitize(
            {
                "schema": "brecha.demo.v1",
                "cutoff": cutoff,
                "baselineLabel": f"{_fmt_day(any_r['base']['from'])} – "
                f"{_fmt_day(any_r['base']['to'])}",
                "nextLabel": f"{_fmt_day(any_r['next']['from'])} – {_fmt_day(any_r['next']['to'])}",
                "note": DEMO_NOTE,
                "results": results,
            }
        )
        return demo

    def verify(
        self, kpi: str, base: tuple[str, str], new: tuple[str, str]
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        """Before/after verdict. Returns (result, meta). `kpi` must be allow-listed."""
        if kpi not in verifier.METRICS:
            raise KeyError(kpi)
        b, _ = self._fresh(False)
        t0 = time.perf_counter()
        if b.rows is None:  # snapshot: only the stored retrospective windows
            result = self._verify_from_snapshot(b, kpi, base, new)
        else:
            key = (kpi, *base, *new)
            with self._verify_lock:
                cached = b.verify_cache.get(key)
                if cached is None:
                    cached = sanitize(
                        verifier.compare(
                            verifier.in_period(b.rows, *base),
                            verifier.in_period(b.rows, *new),
                            kpi,
                        )
                    )
                    if len(b.verify_cache) >= MAX_VERIFY_CACHE:
                        b.verify_cache.clear()
                    b.verify_cache[key] = cached
            result = cached
        meta = self._meta(b, False)
        meta["compute_ms"] = round((time.perf_counter() - t0) * 1000)
        return result, meta

    @staticmethod
    def _verify_from_snapshot(
        b: Bundle, kpi: str, base: tuple[str, str], new: tuple[str, str]
    ) -> dict[str, Any]:
        for r in (b.demo_loop or {}).get("results", {}).values():
            if (
                r.get("metric") == kpi
                and (r["base"]["from"], r["base"]["to"]) == base
                and (r["next"]["from"], r["next"]["to"]) == new
            ):
                return dict(r)
        raise SnapshotUnavailableError(
            "snapshot mode only serves the stored retrospective windows; "
            "run the API with SOURCE_MODE=live for other periods"
        )

    def demo_windows(self) -> list[dict[str, Any]]:
        """The (kpi, base, new) windows the snapshot can answer."""
        b, _ = self._fresh(False)
        out = []
        for r in (b.demo_loop or {}).get("results", {}).values():
            out.append(
                {
                    "kpi": r["metric"],
                    "base_start": r["base"]["from"],
                    "base_end": r["base"]["to"],
                    "new_start": r["next"]["from"],
                    "new_end": r["next"]["to"],
                }
            )
        return out

    def verify_range(self) -> dict[str, Any]:
        """First and last day with cycles, and how many cycles there are (from the cached KPIs)."""
        b, _ = self._fresh(False)
        period = b.kpis.get("period") or {}
        n = (b.kpis.get("overall") or {}).get("n_cycles") or 0
        return {
            "first": str(period.get("from", "")),
            "last": str(period.get("to", "")),
            "n_cycles": int(n),
            "source": self.mode,
        }

    def discovery_inputs(self) -> tuple[list[Row], list[Row], dict[Any, Row]]:
        """Cycles, per-truck telemetry quality and cycle features (live only, cached)."""
        b, _ = self._fresh(False)
        if b.raw_cycles is None or b.raw_quality is None:
            raise SnapshotUnavailableError("the discovery agent needs the live source")
        return b.raw_cycles, b.raw_quality, b.raw_features or {}

    # ---- health ---------------------------------------------------------------
    def source_reachable(self) -> bool | None:
        """None in snapshot mode. In live mode a `select 1`, cached for 10 s."""
        if not self.settings.is_live or self.db is None:
            return None
        now = time.monotonic()
        if now - self._ping_at > 10 or self._ping_at == 0.0:
            self._ping_ok = self.db.ping()
            self._ping_at = time.monotonic()
        return self._ping_ok

    def close(self) -> None:
        if self.db is not None:
            self.db.close()


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")
