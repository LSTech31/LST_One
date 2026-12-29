from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "LST Business Suite"
    app_env: str = "development"
    log_level: str = "INFO"
    deployment_mode: Literal["self_hosted", "saas"] = "self_hosted"

    secret_key: str = Field(default="dev-only-change-me-in-production-min-32-chars")
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 14
    jwt_algorithm: str = "HS256"

    tenant_database_url: str = (
        "postgresql+psycopg://lst_app:change-this-local-password@tenant-db:5432/lst_tenant_dev"
    )
    control_database_url: str | None = None

    cors_origins: str = "http://localhost:3000"
    allowed_hosts: str = "localhost,127.0.0.1,api,testserver"
    allow_public_registration: bool = True

    default_timezone: str = "UTC"
    default_currency: str = "USD"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def allowed_host_list(self) -> list[str]:
        return [h.strip().lower() for h in self.allowed_hosts.split(",") if h.strip()]

    @property
    def is_saas(self) -> bool:
        return self.deployment_mode == "saas"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
