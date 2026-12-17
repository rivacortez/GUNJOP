"""Configuration, read only from environment variables. No secrets are stored here."""

import re
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

API_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ALLOWED_DATASETS = "app-data.json,kpis_baseline.json,demo_loop.json"
# Localhost dev (Vite) and preview origins. Never "*".
DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
)

# Verified in the OpenAI docs (models page: "Latest", price-performance balance, Responses API).
DEFAULT_OPENAI_MODEL = "gpt-6.2-sol"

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

    # ---- discovery agent (see brecha/discovery). Off by default; live mode only. ----
    openai_api_key: SecretStr = Field(default=SecretStr(""), repr=False)
    openai_model: str = DEFAULT_OPENAI_MODEL
    discovery_agent_enabled: bool = False
    discovery_interval_minutes: int = Field(default=60, ge=1, le=1440)
    discovery_max_tool_calls: int = Field(default=20, ge=1, le=100)
    discovery_max_insights: int = Field(default=5, ge=1, le=20)
    discovery_max_concurrent_runs: int = Field(default=1, ge=1, le=3)
    discovery_auto_publish: bool = False
    human_approval_required: bool = True
    brecha_local_token: SecretStr = Field(default=SecretStr(""), repr=False)
    discovery_var_dir: Path = API_ROOT / "var"

    # ---- "Pregúntale al agente" (brecha/discovery/ask.py). Active only with the agent. ----
    ask_enabled: bool = True
    ask_max_tool_calls: int = Field(default=6, ge=1, le=12)
    ask_max_output_tokens: int = Field(default=1500, ge=200, le=4000)
    ask_timeout_s: int = Field(default=60, ge=5, le=300)
    ask_rate_per_min: int = Field(default=6, ge=1, le=60)
    ask_rate_per_day: int = Field(default=60, ge=1, le=1000)
    ask_max_turns: int = Field(default=10, ge=1, le=50)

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
    def agent_active(self) -> bool:
        """The agent exists only when enabled AND reading the live source."""
        return self.is_live and self.discovery_agent_enabled

    @property
    def ask_active(self) -> bool:
        """Questions to the agent exist only while the agent itself is active."""
        return self.agent_active and self.ask_enabled

    @property
    def effective_model(self) -> str:
        return self.openai_model.strip() or DEFAULT_OPENAI_MODEL

    @property
    def db_path(self) -> Path:
        d = self.discovery_var_dir
        return (d if d.is_absolute() else API_ROOT / d).resolve() / "brecha-agent.db"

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
