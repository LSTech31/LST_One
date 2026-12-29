from __future__ import annotations

from contextvars import ContextVar
from dataclasses import dataclass

from app.core.config import get_settings


@dataclass(frozen=True)
class TenantContext:
    tenant_id: str
    slug: str
    hostname: str
    database_key: str
    is_saas: bool


DEFAULT_SELF_HOSTED_TENANT = TenantContext(
    tenant_id="self-hosted",
    slug="default",
    hostname="localhost",
    database_key="default",
    is_saas=False,
)

_tenant_ctx: ContextVar[TenantContext] = ContextVar(
    "tenant_ctx", default=DEFAULT_SELF_HOSTED_TENANT
)


def normalize_hostname(raw_host: str | None) -> str:
    if not raw_host:
        return "localhost"
    host = raw_host.split(",")[0].strip().lower()
    if ":" in host:
        host = host.split(":", 1)[0]
    return host or "localhost"


def get_tenant_context() -> TenantContext:
    return _tenant_ctx.get()


def set_tenant_context(ctx: TenantContext):
    return _tenant_ctx.set(ctx)


def reset_tenant_context(token) -> None:
    _tenant_ctx.reset(token)


def is_host_allowed(hostname: str) -> bool:
    settings = get_settings()
    allowed = settings.allowed_host_list
    if "*" in allowed:
        return True
    return hostname in allowed
