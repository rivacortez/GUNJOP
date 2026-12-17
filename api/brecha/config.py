"""Configuration, read only from environment variables. No secrets are stored here."""

import re
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

API_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ALLOWED_DATASETS = "app-data.json,kpis_baseline.json,demo_loop.json"
# Localhost dev (Vite) and preview origins. Never "*".
DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
)

# A DSN may carry a password either as a libpq keyword or inside a URL (user:pass@host).
_PASSWORD_KEYWORD = re.compile(r"(^|\s)(password|passfile|sslpassword)\s*=", re.IGNORECASE)
_URL_PASSWORD = re.compile(r"^[a-z][a-z0-9+.-]*://[^/@]*:[^/@]*@", re.IGNORECASE)


def dsn_carries_password(dsn: str) -> bool:
    return bool(_PASSWORD_KEYWORD.search(dsn) or _URL_PASSWORD.match(dsn.strip()))


class ConfigError(ValueError):
    """Invalid configuration (the message never contains the DSN)."""


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=None, extra="ignore", case_sensitive=False, hide_input_in_errors=True
    )

    # snapshot (default): serve the stored JSON. live: compute from the source database.
    source_mode: Literal["live", "snapshot"] = "snapshot"
    # libpq DSN WITHOUT a password, e.g. "host=localhost port=5433 dbname=<db> user=<user>".
    # The password comes from the user's pgpass file.
    source_dsn: str = Field(default="", repr=False)
    statement_timeout_s: int = Field(default=60, ge=1, le=600)
    pool_max_size: int = Field(default=2, ge=1, le=2)

    cache_ttl_s: int = Field(default=15 * 60, ge=0)
    refresh_min_interval_s: int = Field(default=60, ge=0)
    demo_cutoff: str = "2026-08-31"  # first day of the "new" period of the retrospective demo

    cors_origins: str = DEFAULT_CORS_ORIGINS  # comma separated allow-list
    data_dir: Path = Field(default=API_ROOT / "data" / "datasets")
    dataset_allowlist: str = DEFAULT_ALLOWED_DATASETS
    cases_file: Path = API_ROOT / "data" / "cases.json"
    enable_docs: bool = True
    log_level: str = "INFO"

    def validate_runtime(self) -> None:
        """Checks that must never echo the DSN (pydantic validators would print the input)."""
        if self.source_mode == "live":
            if not self.source_dsn:
                raise ConfigError("SOURCE_MODE=live requires SOURCE_DSN")
            if dsn_carries_password(self.source_dsn):
                raise ConfigError(
                    "SOURCE_DSN must not contain a password; libpq reads it from your pgpass file"
                )

    @property
    def is_live(self) -> bool:
        return self.source_mode == "live"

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
    def resolved_data_dir(self) -> Path:
        d = self.data_dir
        return (d if d.is_absolute() else API_ROOT / d).resolve()


@lru_cache
def get_settings() -> Settings:
    return Settings()
