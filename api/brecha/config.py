"""Configuration, read only from environment variables."""

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

API_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ALLOWED_DATASETS = "app-data.json,kpis_baseline.json,demo_loop.json"


def normalize_database_url(url: str) -> str:
    """Force the psycopg 3 driver for Postgres URLs.

    Render hands out `postgresql://...` (or the legacy `postgres://...`), which
    SQLAlchemy would map to psycopg2. Only psycopg 3 is installed.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix) :]
    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore", case_sensitive=False)

    # SQLite is for local dev and tests only; production uses Postgres.
    database_url: str = "sqlite:///./brecha.db"
    cors_origins: str = ""  # comma separated allow-list, e.g. https://x.vercel.app
    admin_token: str | None = None  # unset -> admin endpoint disabled
    data_dir: Path = Field(default=API_ROOT.parent / "app" / "src" / "data")
    dataset_allowlist: str = DEFAULT_ALLOWED_DATASETS
    cases_file: Path = API_ROOT / "data" / "cases.json"

    max_body_bytes: int = 64 * 1024
    rate_limit_writes: int = 60  # write requests allowed per window and per IP
    rate_limit_window_seconds: int = 60
    trust_proxy_hops: int = 0  # number of reverse proxies in front of the app
    enable_docs: bool = True
    auto_migrate: bool = True  # run `alembic upgrade head` on start
    log_level: str = "INFO"

    @field_validator("database_url")
    @classmethod
    def _normalize_url(cls, v: str) -> str:
        return normalize_database_url(v.strip())

    @field_validator("admin_token")
    @classmethod
    def _empty_token_is_unset(cls, v: str | None) -> str | None:
        return v or None

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        if "*" in origins:
            raise ValueError("CORS_ORIGINS must be an explicit allow-list; '*' is not accepted")
        return origins

    @property
    def dataset_names(self) -> frozenset[str]:
        return frozenset(n.strip() for n in self.dataset_allowlist.split(",") if n.strip())

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
