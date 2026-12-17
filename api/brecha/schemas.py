"""Pydantic v2 request/response schemas. Requests are strict and forbid unknown fields."""

from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from .enums import (
    ActionOrigin,
    ActionState,
    CaseId,
    Certainty,
    DecisionStatus,
    KpiId,
    LearningOutcome,
    Role,
    Stage,
    Verdict,
)

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)]
LongText = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]
NonEmptyLong = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
]
NonEmptyShort = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
]


class StrictIn(BaseModel):
    """Base for request bodies: unknown fields are rejected, not ignored."""

    model_config = ConfigDict(extra="forbid", strict=False, str_max_length=2000)


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- cases (read-only) -------------------------------------------------------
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


# ---- decisions ---------------------------------------------------------------
class DecisionIn(StrictIn):
    status: DecisionStatus
    justification: LongText = ""
    author_role: Role

    @model_validator(mode="after")
    def _justification_required(self) -> "DecisionIn":
        if self.status != DecisionStatus.PENDIENTE and not self.justification:
            raise ValueError("justification is required when status is not 'pendiente'")
        return self


class DecisionOut(Out):
    case_id: CaseId
    status: DecisionStatus
    justification: str
    author_role: Role | None
    created_at: datetime
    updated_at: datetime


# ---- decision log (append-only) ----------------------------------------------
class LogEntryIn(StrictIn):
    case_id: CaseId
    stage: Stage
    actor_role: Role
    what: NonEmptyShort
    why: LongText = ""


class LogEntryOut(Out):
    id: int
    case_id: CaseId
    stage: Stage
    actor_role: Role | None
    what: str
    why: str
    created_at: datetime


# ---- actions -----------------------------------------------------------------
class ActionIn(StrictIn):
    case_id: CaseId
    title: NonEmptyShort
    owner_role: Role
    state: ActionState = ActionState.PENDIENTE
    due_date: date | None = None
    notes: LongText = ""
    kpi_id: KpiId | None = None
    origin: ActionOrigin = ActionOrigin.MANUAL


class ActionPatch(StrictIn):
    """Partial update. `case_id` and `origin` are immutable."""

    title: NonEmptyShort | None = None
    owner_role: Role | None = None
    state: ActionState | None = None
    due_date: date | None = None
    notes: LongText | None = None
    kpi_id: KpiId | None = None


class ActionOut(Out):
    id: str
    case_id: CaseId
    title: str
    owner_role: Role
    state: ActionState
    due_date: date | None
    notes: str
    kpi_id: KpiId | None
    origin: ActionOrigin
    created_at: datetime
    updated_at: datetime


# ---- interventions -----------------------------------------------------------
class InterventionIn(StrictIn):
    case_id: CaseId
    owner_role: Role
    reduction_pct: Annotated[float, Field(ge=0, le=100)] | None = None
    target: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""
    pilot_conditions: LongText = ""
    free_text: LongText = ""
    window_start: date | None = None
    window_end: date | None = None

    @model_validator(mode="after")
    def _window_order(self) -> "InterventionIn":
        if self.window_start and self.window_end and self.window_end < self.window_start:
            raise ValueError("window_end must not be before window_start")
        return self


class InterventionOut(Out):
    id: str
    case_id: CaseId
    owner_role: Role
    reduction_pct: float | None
    target: str
    pilot_conditions: str
    free_text: str
    window_start: date | None
    window_end: date | None
    created_at: datetime
    updated_at: datetime


# ---- verifications (verdict SUMMARIES only) ------------------------------------
Count = Annotated[int, Field(ge=0, le=100_000_000)]
Finite = Annotated[float, Field(allow_inf_nan=False, ge=-1e12, le=1e12)]


class Period(StrictIn):
    start: date
    end: date

    @model_validator(mode="after")
    def _order(self) -> "Period":
        if self.end < self.start:
            raise ValueError("end must not be before start")
        return self


class PeriodStats(StrictIn):
    period: Period
    n: Count
    clusters: Count


class ComparabilityCheck(StrictIn):
    id: Annotated[str, StringConstraints(max_length=60, pattern=r"^[a-z0-9_.-]+$")]
    label: Annotated[str, StringConstraints(max_length=200)]
    passed: bool
    detail: Annotated[str, StringConstraints(max_length=300)] = ""


class VerificationIn(StrictIn):
    """Summary of one comparison. Row-level fields are rejected by `extra=forbid`,
    string lengths are capped, and the request body is size-limited."""

    case_id: CaseId
    kpi_id: KpiId
    author_role: Role
    baseline: PeriodStats
    new: PeriodStats
    effect: Finite | None = None
    ci_low: Finite | None = None
    ci_high: Finite | None = None
    unit: Annotated[str, StringConstraints(max_length=24)] = ""
    verdict: Verdict
    checks: Annotated[list[ComparabilityCheck], Field(max_length=20)] = []
    notes: Annotated[str, StringConstraints(max_length=1000)] = ""

    @model_validator(mode="after")
    def _ci_order(self) -> "VerificationIn":
        if self.ci_low is not None and self.ci_high is not None and self.ci_low > self.ci_high:
            raise ValueError("ci_low must not exceed ci_high")
        return self


class VerificationOut(Out):
    id: str
    case_id: CaseId
    kpi_id: KpiId
    author_role: Role
    baseline: PeriodStats
    new: PeriodStats
    effect: float | None
    ci_low: float | None
    ci_high: float | None
    unit: str
    verdict: Verdict
    checks: list[ComparabilityCheck]
    notes: str
    created_at: datetime


# ---- learning ----------------------------------------------------------------
class LearningIn(StrictIn):
    outcome: LearningOutcome
    rationale: NonEmptyLong
    author_role: Role


class LearningOut(Out):
    case_id: CaseId
    outcome: LearningOutcome
    rationale: str
    author_role: Role
    created_at: datetime
    updated_at: datetime


# ---- misc ----------------------------------------------------------------------
class HealthOut(BaseModel):
    status: str
    db: str
    version: str
    time: datetime


class DatasetInfo(BaseModel):
    name: str
    size_bytes: int


class ResetOut(BaseModel):
    status: str
    seeded_actions: int
