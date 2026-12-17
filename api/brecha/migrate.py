"""Run Alembic migrations programmatically (used at startup)."""

from alembic import command
from alembic.config import Config
from sqlalchemy import Engine

from .config import API_ROOT


def run_migrations(engine: Engine) -> None:
    cfg = Config(str(API_ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(API_ROOT / "migrations"))
    with engine.begin() as connection:
        cfg.attributes["connection"] = connection
        command.upgrade(cfg, "head")
