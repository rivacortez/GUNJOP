"""Read-only access to the challenge's source Postgres.

Guarantees, enforced on every connection:
  * default_transaction_read_only=on (server side) and a read-only psycopg session;
  * statement_timeout (configurable);
  * application_name=brecha-readonly, so the DBA can tell this client apart in the logs;
  * a pool of at most 2 connections;
  * the DSN holds NO password: libpq reads it from the user's pgpass file.

Four queries per load (cycles, per-cycle telemetry features, long gaps, per-truck
telemetry quality). Raw telemetry rows are never pulled: all aggregation is server side.
The operator column is reduced to a boolean in SQL and never leaves the database.
"""

import logging
import time
from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool, PoolTimeout

from .analytics.common import Row

log = logging.getLogger("brecha.source")

APPLICATION_NAME = "brecha-readonly"

CYCLES_SQL = """
select ciclo_id, camion, turno, pala, carguio, frente, descarga, toneladas, toneladas_reales,
       llega_carguio, sale_cargado, llega_descarga, sale_vacio, fin,
       (coalesce(btrim(operador), '') <> '') as has_operador
from ciclos
order by ciclo_id
"""

# Adapted from sql/01_cycle_telemetry_features.sql: same legs and fuel/distance/idle rules,
# without the columns no aggregate needs. Truck ids differ between tables: CA01 -> CA-01.
FEATURES_SQL = """
with c as (
  select ciclo_id, 'CA-' || substr(camion, 3) as cam, llega_carguio, sale_cargado,
         llega_descarga, sale_vacio, fin
  from ciclos
)
select c.ciclo_id,
       l.n as n_lleno, l.fuel as fuel_lleno, l.dz as dz_lleno,
       l.dist as dist_lleno, l.vmax as vmax_lleno,
       v.n as n_vacio, v.fuel as fuel_vacio, v.dz as dz_vacio,
       v.dist as dist_vacio, v.vmax as vmax_vacio
from c
cross join lateral (
  select count(*) n,
         sum(case when d between 0 and 10 then d end) fuel,
         (array_agg(cota order by fecha_hora desc))[1] - (array_agg(cota order by fecha_hora))[1] dz,
         sum(least(dt, 120) * greatest(velocidad, 0)) / 3600 dist,
         max(velocidad) vmax
  from (
    select fecha_hora, cota, velocidad,
           combustible - lag(combustible) over w d,
           extract(epoch from fecha_hora - lag(fecha_hora) over w) dt
    from telemetria t
    where t.camion = c.cam and t.fecha_hora between c.sale_cargado and c.llega_descarga
    window w as (order by fecha_hora)
  ) s
) l
cross join lateral (
  select count(*) n,
         sum(case when d between 0 and 10 then d end) fuel,
         (array_agg(cota order by fecha_hora desc))[1] - (array_agg(cota order by fecha_hora))[1] dz,
         sum(least(dt, 120) * greatest(velocidad, 0)) / 3600 dist,
         max(velocidad) vmax
  from (
    select fecha_hora, cota, velocidad,
           combustible - lag(combustible) over w d,
           extract(epoch from fecha_hora - lag(fecha_hora) over w) dt
    from telemetria t
    where t.camion = c.cam and t.fecha_hora between c.sale_vacio and c.fin
    window w as (order by fecha_hora)
  ) s
) v
order by c.ciclo_id
"""

# Adapted from sql/02_gap_engine_state.sql: gaps over 10 minutes between consecutive cycles
# of a truck, with the engine state inferred from the telemetry inside the gap.
GAPS_SQL = """
with c as (
  select camion, 'CA-' || substr(camion, 3) as cam, fin,
         lead(llega_carguio) over (partition by camion order by llega_carguio) as next_start
  from ciclos
),
g as (
  select * from c where next_start is not null and next_start - fin > interval '10 minutes'
)
select g.fin as gap_start,
       extract(epoch from g.next_start - g.fin) / 60 as gap_min,
       s.sec_idle_on, s.fuel
from g
cross join lateral (
  select sum(case when velocidad < 1 and caudal > 2 then least(dt, 120) else 0 end) sec_idle_on,
         sum(case when d between 0 and 10 then d end) fuel
  from (
    select velocidad, caudal,
           combustible - lag(combustible) over w d,
           extract(epoch from fecha_hora - lag(fecha_hora) over w) dt
    from telemetria t
    where t.camion = g.cam and t.fecha_hora between g.fin and g.next_start
    window w as (order by fecha_hora)
  ) x
) s
order by g.camion, g.fin
"""

# sql/03_telemetry_quality.sql verbatim in substance (aggregates per truck only).
QUALITY_SQL = """
select camion, count(*) as n_rows, min(fecha_hora)::text as first_ts,
       max(fecha_hora)::text as last_ts,
       sum((dt > 300)::int) as gaps_over_5min,
       round((sum(case when dt > 300 then dt else 0 end) / 3600)::numeric, 1)
         as hours_in_gaps_over_5min,
       sum((d < 0)::int) as counter_decreases,
       sum((d > 10)::int) as counter_jumps_over_10,
       sum((caudal < 0)::int) as negative_flow,
       sum((cota is null)::int) as null_elevation,
       sum((cota < 0)::int) as negative_elevation,
       sum((velocidad > 70)::int) as speed_over_70
from (
  select camion, fecha_hora, caudal, cota, velocidad,
         combustible - lag(combustible) over w d,
         extract(epoch from fecha_hora - lag(fecha_hora) over w) dt
  from telemetria
  window w as (partition by camion order by fecha_hora)
) x
group by camion
order by camion
"""


class SourceUnavailableError(RuntimeError):
    """The source database could not be reached or answered (no connection details inside)."""


@dataclass
class SourceData:
    cycles: list[Row]
    features: dict[Any, Row]
    gaps: list[Row]
    quality: list[Row]
    query_ms: int
    timings_ms: dict[str, int] = field(default_factory=dict)


def _plain(v: Any) -> Any:
    return float(v) if isinstance(v, Decimal) else v


def _clean(row: Row) -> Row:
    return {k: _plain(v) for k, v in row.items()}


def _configure(conn: psycopg.Connection[Any]) -> None:
    conn.read_only = True  # BEGIN READ ONLY on every transaction


class SourceDB:
    """Small, lazily opened, read-only connection pool."""

    def __init__(
        self, dsn: str, statement_timeout_s: int, max_size: int = 2, connect_wait_s: float = 15
    ) -> None:
        self._dsn = dsn
        self._timeout_s = statement_timeout_s
        self._max_size = min(max_size, 2)
        self._connect_wait_s = connect_wait_s
        self._pool: ConnectionPool[psycopg.Connection[Row]] | None = None

    def _connect_kwargs(self) -> dict[str, Any]:
        return {
            "application_name": APPLICATION_NAME,
            "options": (
                f"-c default_transaction_read_only=on -c statement_timeout={self._timeout_s * 1000}"
            ),
            "row_factory": dict_row,
            "connect_timeout": 10,
        }

    def _ensure_pool(self) -> ConnectionPool[psycopg.Connection[Row]]:
        if self._pool is None:
            pool: ConnectionPool[psycopg.Connection[Row]] = ConnectionPool(
                self._dsn,
                min_size=1,
                max_size=self._max_size,
                kwargs=self._connect_kwargs(),
                configure=_configure,
                open=False,
                name="brecha-readonly",
                reconnect_timeout=self._connect_wait_s,
            )
            try:
                pool.open(wait=True, timeout=self._connect_wait_s)
            except PoolTimeout as exc:
                pool.close()
                raise SourceUnavailableError("source database not reachable") from exc
            self._pool = pool
        return self._pool

    def close(self) -> None:
        if self._pool is not None:
            self._pool.close()
            self._pool = None

    def ping(self) -> bool:
        try:
            pool = self._ensure_pool()
            with pool.connection(timeout=10) as conn:
                conn.execute("select 1")
        except (SourceUnavailableError, psycopg.Error, PoolTimeout):
            return False
        return True

    def _run(self, name: str, sql: str) -> tuple[list[Row], int]:
        pool = self._ensure_pool()
        t0 = time.perf_counter()
        try:
            with pool.connection(timeout=15) as conn:
                rows = [_clean(r) for r in conn.execute(sql).fetchall()]
        except psycopg.Error as exc:
            # Log the class only: server messages may name relations or hosts.
            log.error("query %s failed: %s", name, type(exc).__name__)
            raise SourceUnavailableError(f"source query failed ({type(exc).__name__})") from exc
        except PoolTimeout as exc:
            raise SourceUnavailableError("source database busy or unreachable") from exc
        ms = round((time.perf_counter() - t0) * 1000)
        log.info("query %s: %d rows in %d ms", name, len(rows), ms)
        return rows, ms

    def load(self) -> SourceData:
        """Run the four read-only queries and return plain rows."""
        cycles, t1 = self._run("cycles", CYCLES_SQL)
        feats, t2 = self._run("cycle_features", FEATURES_SQL)
        gaps, t3 = self._run("gaps", GAPS_SQL)
        quality, t4 = self._run("telemetry_quality", QUALITY_SQL)
        return SourceData(
            cycles=cycles,
            features={r["ciclo_id"]: r for r in feats},
            gaps=gaps,
            quality=quality,
            query_ms=t1 + t2 + t3 + t4,
            timings_ms={"cycles": t1, "cycle_features": t2, "gaps": t3, "telemetry_quality": t4},
        )
