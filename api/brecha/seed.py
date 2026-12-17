"""Case metadata (read-only, from JSON) and demo-state seeding/reset."""

import json
from pathlib import Path

from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from .config import Settings
from .models import (
    Action,
    Decision,
    DecisionLogEntry,
    Intervention,
    Learning,
    Meta,
    Verification,
)
from .schemas import CaseOut


def load_cases(path: Path) -> list[CaseOut]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [CaseOut.model_validate(c) for c in raw["cases"]]


def _seed(db: Session, cases: list[CaseOut]) -> int:
    for c in cases:
        db.add(Decision(case_id=c.id.value, status="pendiente", justification=""))
    count = 0
    for c in cases:
        for a in c.suggested_actions:
            db.add(
                Action(
                    case_id=c.id.value,
                    title=a.title,
                    owner_role=a.owner_role.value,
                    kpi_id=a.kpi_id.value if a.kpi_id else None,
                    origin="sugerida",
                )
            )
            count += 1
    db.add(Meta(key="seeded", value="1"))
    return count


def seed_if_needed(db: Session, settings: Settings) -> None:
    """Seed once. A `meta` marker prevents re-seeding items the user deleted."""
    if db.get(Meta, "seeded") is not None:
        return
    # Cases may already have decision rows if an old run was interrupted.
    if db.scalars(select(Decision).limit(1)).first() is not None:
        db.add(Meta(key="seeded", value="1"))
        db.commit()
        return
    _seed(db, load_cases(settings.cases_file))
    db.commit()


def reset_demo(db: Session, settings: Settings) -> int:
    """Wipe all mutable state and re-seed. This is the ONLY sanctioned way to
    clear the audit log (admin-only). On Postgres it uses TRUNCATE, which the
    append-only row trigger does not intercept; the ORM guard is bypassed by
    Core statements."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(
            text(
                "TRUNCATE decision_log, decisions, actions, interventions, "
                "verifications, learning, meta RESTART IDENTITY"
            )
        )
    else:
        for model in (
            DecisionLogEntry,
            Decision,
            Action,
            Intervention,
            Verification,
            Learning,
            Meta,
        ):
            db.execute(delete(model))
    seeded = _seed(db, load_cases(settings.cases_file))
    db.add(
        DecisionLogEntry(
            case_id="registro",
            stage="descubrimiento",
            actor_role=None,
            what="Demo state reset by an administrator",
            why="",
        )
    )
    db.commit()
    return seeded
