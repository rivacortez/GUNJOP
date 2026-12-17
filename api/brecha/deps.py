"""Shared FastAPI dependencies and helpers."""

from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from .config import Settings
from .db import get_db
from .enums import CaseId, Role, Stage
from .models import DecisionLogEntry

DbSession = Annotated[Session, Depends(get_db)]

MAX_PAGE = 500


def add_log(
    db: Session, case_id: CaseId | str, stage: Stage, role: Role | None, what: str, why: str = ""
) -> None:
    """Append one audit entry. The caller commits, so data and log change atomically."""
    db.add(
        DecisionLogEntry(
            case_id=str(case_id),
            stage=stage.value,
            actor_role=role.value if role else None,
            what=what[:300],
            why=why,
        )
    )


def settings_of(request_app_state: object) -> Settings:
    return request_app_state.settings  # type: ignore[attr-defined, no-any-return]
