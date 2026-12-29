from __future__ import annotations

import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import ControlBase, GUID, TimestampMixin, new_uuid, utcnow
from app.core.config import get_settings
from app.core.database import get_control_db
from app.core.errors import AppError, ConflictError, NotFoundError
from app.platform.deps import AuthContext, get_auth_context


class Tenant(ControlBase, TimestampMixin):
    __tablename__ = "tenants"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="provisioning", nullable=False)
    plan: Mapped[str] = mapped_column(String(64), default="standard", nullable=False)
    database_key: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)


class TenantDomain(ControlBase, TimestampMixin):
    __tablename__ = "tenant_domains"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True
    )
    hostname: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TenantDatabaseRegistry(ControlBase, TimestampMixin):
    __tablename__ = "tenant_database_registry"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("tenants.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    database_name: Mapped[str] = mapped_column(String(120), nullable=False)
    secret_reference: Mapped[str] = mapped_column(String(255), nullable=False)
    region: Mapped[str] = mapped_column(String(64), default="default", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)


class TenantProvisioningJob(ControlBase, TimestampMixin):
    __tablename__ = "tenant_provisioning_jobs"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    tenant_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True
    )
    state: Mapped[str] = mapped_column(String(32), default="queued", nullable=False)
    attempt_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TenantCreate(BaseModel):
    slug: str = Field(min_length=2, max_length=100, pattern="^[a-z0-9-]+$")
    name: str = Field(min_length=2, max_length=200)
    plan: str = "standard"
    primary_hostname: str = Field(min_length=3, max_length=255)
    region: str = "default"


class TenantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    slug: str
    name: str
    status: str
    plan: str
    database_key: str


class DomainCreate(BaseModel):
    hostname: str = Field(min_length=3, max_length=255)
    is_primary: bool = False


class DomainOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    tenant_id: uuid.UUID
    hostname: str
    is_primary: bool
    verified_at: datetime | None


router = APIRouter(prefix="/api/v1/control-plane", tags=["SaaS Control Plane"])


def _require_platform_admin(ctx: AuthContext = Depends(get_auth_context)) -> AuthContext:
    if not ctx.user.is_platform_admin and "org.manage" not in ctx.permissions:
        raise AppError("FORBIDDEN", "Platform admin access required.", status_code=403)
    return ctx


@router.get("/status")
def control_plane_status() -> dict:
    settings = get_settings()
    return {
        "deployment_mode": settings.deployment_mode,
        "control_plane_configured": bool(settings.control_database_url),
        "tenancy_strategy": "database_per_tenant" if settings.is_saas else "self_hosted_single_db",
    }


@router.get("/tenants", response_model=list[TenantOut])
def list_tenants(
    _ctx: AuthContext = Depends(_require_platform_admin),
    db: Session = Depends(get_control_db),
) -> list[Tenant]:
    return list(db.scalars(select(Tenant).order_by(Tenant.created_at.desc())).all())


@router.post("/tenants", response_model=TenantOut, status_code=status.HTTP_201_CREATED)
def provision_tenant(
    payload: TenantCreate,
    _ctx: AuthContext = Depends(_require_platform_admin),
    db: Session = Depends(get_control_db),
) -> Tenant:
    if db.scalar(select(Tenant).where(Tenant.slug == payload.slug)):
        raise ConflictError(f"Tenant slug '{payload.slug}' already exists.")
    hostname = payload.primary_hostname.strip().lower()
    if db.scalar(select(TenantDomain).where(TenantDomain.hostname == hostname)):
        raise ConflictError(f"Hostname '{hostname}' is already registered.")

    db_key = f"tenant_{payload.slug.replace('-', '_')}"
    tenant = Tenant(
        slug=payload.slug,
        name=payload.name.strip(),
        plan=payload.plan,
        status="provisioning",
        database_key=db_key,
    )
    db.add(tenant)
    db.flush()

    db.add(
        TenantDomain(
            tenant_id=tenant.id,
            hostname=hostname,
            is_primary=True,
            verified_at=utcnow(),
        )
    )
    db.add(
        TenantDatabaseRegistry(
            tenant_id=tenant.id,
            database_name=f"lst_{db_key}",
            secret_reference=f"env://TENANT_DB_{payload.slug.upper().replace('-', '_')}",
            region=payload.region,
            status="allocated",
        )
    )
    db.add(
        TenantProvisioningJob(
            tenant_id=tenant.id,
            state="queued",
            attempt_count=0,
        )
    )
    db.commit()
    db.refresh(tenant)
    return tenant


@router.post("/tenants/{tenant_id}/domains", response_model=DomainOut, status_code=status.HTTP_201_CREATED)
def add_tenant_domain(
    tenant_id: uuid.UUID,
    payload: DomainCreate,
    _ctx: AuthContext = Depends(_require_platform_admin),
    db: Session = Depends(get_control_db),
) -> TenantDomain:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise NotFoundError("Tenant", tenant_id)
    hostname = payload.hostname.strip().lower()
    if db.scalar(select(TenantDomain).where(TenantDomain.hostname == hostname)):
        raise ConflictError(f"Hostname '{hostname}' is already registered.")
    domain = TenantDomain(
        tenant_id=tenant.id,
        hostname=hostname,
        is_primary=payload.is_primary,
    )
    db.add(domain)
    db.commit()
    db.refresh(domain)
    return domain


@router.post("/tenants/{tenant_id}/suspend", response_model=TenantOut)
def suspend_tenant(
    tenant_id: uuid.UUID,
    _ctx: AuthContext = Depends(_require_platform_admin),
    db: Session = Depends(get_control_db),
) -> Tenant:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise NotFoundError("Tenant", tenant_id)
    tenant.status = "suspended"
    db.commit()
    db.refresh(tenant)
    return tenant


@router.post("/tenants/{tenant_id}/activate", response_model=TenantOut)
def activate_tenant(
    tenant_id: uuid.UUID,
    _ctx: AuthContext = Depends(_require_platform_admin),
    db: Session = Depends(get_control_db),
) -> Tenant:
    tenant = db.get(Tenant, tenant_id)
    if not tenant:
        raise NotFoundError("Tenant", tenant_id)
    tenant.status = "active"
    db.commit()
    db.refresh(tenant)
    return tenant
