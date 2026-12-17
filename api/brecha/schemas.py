"""Pydantic v2 response schemas. The API is read-only: there are no request bodies."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

from .enums import CaseId, Certainty, KpiId, Role


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- cases (static metadata) -------------------------------------------------
class SuggestedAction(Out):
    title: str
    owner_role: Role
    kpi_id: KpiId | None = None


class CaseOut(Out):
    id: CaseId
    number: str
    title: str
    decision_question: str
    recommended_decision: str
    recommendation_detail: str
    owner_roles: list[Role]
    certainty: Certainty
    certainty_note: str
    kpi_id: KpiId
    suggested_actions: list[SuggestedAction]


# ---- meta ----------------------------------------------------------------------
class MetaOut(BaseModel):
    """Added under the `meta` key of every /data and /verify payload."""

    source: Literal["live", "snapshot"]
    generated_at: str
    query_ms: int
    cache_ttl_s: int
    refresh_throttled: bool | None = None
    compute_ms: int | None = None


class SourceStatus(BaseModel):
    # None in snapshot mode (no source); True/False in live mode.
    reachable: bool | None


class HealthOut(BaseModel):
    status: Literal["ok", "degraded"]
    mode: Literal["live", "snapshot"]
    source: SourceStatus
    version: str
    time: datetime


class DatasetInfo(BaseModel):
    name: str
    size_bytes: int


class VerifyWindow(BaseModel):
    kpi: str
    base_start: str
    base_end: str
    new_start: str
    new_end: str


class VerifyRange(BaseModel):
    """Dates the source has cycles for: what a verification may ask about."""

    first: str
    last: str
    n_cycles: int
    source: str


# Free-form JSON documents (same shapes as app/src/data/*.json plus `meta`).
JsonDoc = dict[str, Any]
