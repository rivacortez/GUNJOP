"""SQLAlchemy models. Enum-like columns are plain strings validated at the API edge."""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    Float,
    Index,
    Integer,
    String,
    Text,
    event,
)
from sqlalchemy.engine import Connection
from sqlalchemy.orm import Mapped, Mapper, mapped_column

from .db import Base, UTCDateTime, utcnow


def new_id() -> str:
    return str(uuid.uuid4())


class Decision(Base):
    """The one current decision per case. History lives in `decision_log`."""

    __tablename__ = "decisions"

    case_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    status: Mapped[str] = mapped_column(String(16), default="pendiente")
    justification: Mapped[str] = mapped_column(Text, default="")
    author_role: Mapped[str | None] = mapped_column(String(32), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class DecisionLogEntry(Base):
    """Append-only audit trail. Never updated, never deleted (see guards below)."""

    __tablename__ = "decision_log"
    __table_args__ = (Index("ix_decision_log_case_id", "case_id", "id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    case_id: Mapped[str] = mapped_column(String(32))
    stage: Mapped[str] = mapped_column(String(24))
    actor_role: Mapped[str | None] = mapped_column(String(32), nullable=True)  # null = system
    what: Mapped[str] = mapped_column(String(300))
    why: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class AppendOnlyViolation(RuntimeError):
    pass


@event.listens_for(DecisionLogEntry, "before_update")
@event.listens_for(DecisionLogEntry, "before_delete")
def _forbid_log_mutation(mapper: Mapper[Any], connection: Connection, target: Any) -> None:
    raise AppendOnlyViolation("decision_log is append-only")


class Action(Base):
    __tablename__ = "actions"
    __table_args__ = (Index("ix_actions_case_id", "case_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(String(32))
    title: Mapped[str] = mapped_column(String(300))
    owner_role: Mapped[str] = mapped_column(String(32))
    state: Mapped[str] = mapped_column(String(16), default="pendiente")
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    kpi_id: Mapped[str | None] = mapped_column(String(48), nullable=True)
    origin: Mapped[str] = mapped_column(String(16), default="manual")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class Intervention(Base):
    __tablename__ = "interventions"
    __table_args__ = (Index("ix_interventions_case_id", "case_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(String(32))
    owner_role: Mapped[str] = mapped_column(String(32))
    reduction_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    target: Mapped[str] = mapped_column(String(200), default="")
    pilot_conditions: Mapped[str] = mapped_column(Text, default="")
    free_text: Mapped[str] = mapped_column(Text, default="")
    window_start: Mapped[date | None] = mapped_column(Date, nullable=True)
    window_end: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class Verification(Base):
    """A saved verdict SUMMARY. Row-level data is never stored here."""

    __tablename__ = "verifications"
    __table_args__ = (Index("ix_verifications_case_id", "case_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(String(32))
    kpi_id: Mapped[str] = mapped_column(String(48))
    author_role: Mapped[str] = mapped_column(String(32))
    baseline_from: Mapped[date] = mapped_column(Date)
    baseline_to: Mapped[date] = mapped_column(Date)
    new_from: Mapped[date] = mapped_column(Date)
    new_to: Mapped[date] = mapped_column(Date)
    baseline_n: Mapped[int] = mapped_column(Integer)
    new_n: Mapped[int] = mapped_column(Integer)
    baseline_clusters: Mapped[int] = mapped_column(Integer)
    new_clusters: Mapped[int] = mapped_column(Integer)
    effect: Mapped[float | None] = mapped_column(Float, nullable=True)
    ci_low: Mapped[float | None] = mapped_column(Float, nullable=True)
    ci_high: Mapped[float | None] = mapped_column(Float, nullable=True)
    unit: Mapped[str] = mapped_column(String(24), default="")
    verdict: Mapped[str] = mapped_column(String(40))
    checks: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Learning(Base):
    """One learning outcome per case."""

    __tablename__ = "learning"

    case_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    outcome: Mapped[str] = mapped_column(String(16))
    rationale: Mapped[str] = mapped_column(Text)
    author_role: Mapped[str] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class Meta(Base):
    """Key/value bookkeeping (e.g. whether the demo state was seeded)."""

    __tablename__ = "meta"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(String(200))
    flag: Mapped[bool] = mapped_column(Boolean, default=True)
