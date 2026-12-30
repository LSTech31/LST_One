from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import BusinessRuleError, NotFoundError
from app.core.security import hash_token
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions
from app.platform.models import ApiKey, Branch
from app.platform.permissions import PERMISSION_CATALOG

DIVISION_PRESETS: dict[str, dict] = {
    "keuangan": {
        "label": "Divisi Keuangan",
        "description": "Akses penuh keuangan, faktur, pengeluaran, dan laporan keuangan saja.",
        "permissions": [
            "org.read",
            "customers.read",
            "vendors.read",
            "finance.read",
            "finance.write",
            "finance.post",
            "invoices.read",
            "invoices.write",
            "expenses.read",
            "expenses.write",
            "expenses.approve",
            "analytics.read",
            "analytics.export",
        ],
    },
    "operasional": {
        "label": "Divisi Operasional & Proyek",
        "description": "Akses proyek, tugas, timesheet, pelanggan, dan pengajuan biaya.",
        "permissions": [
            "org.read",
            "customers.read",
            "projects.read",
            "projects.write",
            "timesheets.write",
            "timesheets.approve",
            "kanban.read",
            "kanban.create",
            "kanban.manage",
            "kanban.configure",
            "expenses.read",
            "expenses.write",
        ],
    },
    "logistik": {
        "label": "Divisi Logistik & Pengadaan",
        "description": "Akses pemasok, PR/PO/GRN, inventaris stok barang, dan aset.",
        "permissions": [
            "org.read",
            "vendors.read",
            "vendors.write",
            "procurement.read",
            "procurement.write",
            "procurement.approve",
            "inventory.read",
            "inventory.write",
            "assets.read",
            "assets.write",
        ],
    },
    "sdm": {
        "label": "Divisi SDM (HR)",
        "description": "Akses karyawan, absensi, cuti, dan ulasan kinerja.",
        "permissions": [
            "org.read",
            "hr.read",
            "hr.write",
            "hr.approve",
        ],
    },
    "crm": {
        "label": "Divisi CRM & Penjualan",
        "description": "Akses prospek, pelanggan, peluang, penawaran, dan tiket dukungan.",
        "permissions": [
            "org.read",
            "customers.read",
            "customers.write",
            "crm.read",
            "crm.write",
            "invoices.read",
        ],
    },
    "pengaturan": {
        "label": "Divisi Sistem & Pengaturan",
        "description": "Akses manajemen pengguna, peran, branding, webhook, dan audit log.",
        "permissions": [
            "org.read",
            "org.manage",
            "users.read",
            "users.manage",
            "roles.read",
            "roles.manage",
            "audit.read",
            "documents.read",
            "documents.write",
        ],
    },
}

VALID_PERMISSION_KEYS = {k for k, _, _ in PERMISSION_CATALOG}


class ApiKeyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    division: str = Field(default="custom", max_length=64)
    permissions: list[str] = Field(default_factory=list)
    branch_id: uuid.UUID | None = None
    expires_in_days: int | None = Field(default=90, ge=1, le=3650)


class ApiKeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    branch_id: uuid.UUID | None
    branch_name: str | None = None
    name: str
    key_prefix: str
    division: str
    permissions: list[str]
    expires_at: datetime | None
    last_used_at: datetime | None
    revoked_at: datetime | None
    status: str


class ApiKeyCreatedOut(ApiKeyOut):
    raw_key: str


router = APIRouter(prefix="/api/v1/api-keys", tags=["API Keys"])


def _serialize(db: Session, ak: ApiKey) -> ApiKeyOut:
    branch_name = None
    if ak.branch_id:
        b = db.get(Branch, ak.branch_id)
        branch_name = b.name if b else None
    return ApiKeyOut(
        id=ak.id,
        organization_id=ak.organization_id,
        branch_id=ak.branch_id,
        branch_name=branch_name,
        name=ak.name,
        key_prefix=ak.key_prefix,
        division=ak.division,
        permissions=list(ak.permissions or []),
        expires_at=ak.expires_at,
        last_used_at=ak.last_used_at,
        revoked_at=ak.revoked_at,
        status=ak.status,
    )


@router.get("/presets")
def get_presets() -> dict:
    return {
        "divisions": [
            {"key": key, **meta} for key, meta in DIVISION_PRESETS.items()
        ],
        "permissions": [
            {"key": k, "module": m, "description": d} for k, m, d in PERMISSION_CATALOG
        ],
    }


@router.get("", response_model=list[ApiKeyOut])
def list_api_keys(
    ctx: AuthContext = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db),
) -> list[ApiKeyOut]:
    rows = db.scalars(
        select(ApiKey)
        .where(ApiKey.organization_id == ctx.organization.id)
        .order_by(ApiKey.created_at.desc())
    ).all()
    return [_serialize(db, ak) for ak in rows]


@router.post("", response_model=ApiKeyCreatedOut, status_code=status.HTTP_201_CREATED)
def create_api_key(
    payload: ApiKeyCreate,
    ctx: AuthContext = Depends(require_permissions("users.manage")),
    db: Session = Depends(get_db),
) -> ApiKeyCreatedOut:
    div = payload.division.strip().lower()
    if payload.permissions:
        chosen = sorted({p for p in payload.permissions if p in VALID_PERMISSION_KEYS})
    elif div in DIVISION_PRESETS:
        chosen = list(DIVISION_PRESETS[div]["permissions"])
    else:
        chosen = []

    if not chosen:
        raise BusinessRuleError("Pilih minimal satu izin (permission) atau preset divisi yang valid.")

    raw_key = f"lst_{secrets.token_urlsafe(32)}"
    prefix = raw_key[:12] + "..."
    expires_at = (
        datetime.now(timezone.utc) + timedelta(days=payload.expires_in_days)
        if payload.expires_in_days
        else None
    )

    ak = ApiKey(
        organization_id=ctx.organization.id,
        branch_id=payload.branch_id,
        created_by=ctx.user.id,
        name=payload.name.strip(),
        key_prefix=prefix,
        key_hash=hash_token(raw_key),
        division=div,
        permissions=chosen,
        expires_at=expires_at,
        status="active",
    )
    db.add(ak)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="api_key.create",
        resource_type="api_key",
        resource_id=ak.id,
        metadata={"division": div, "permissions_count": len(chosen)},
    )
    db.commit()
    db.refresh(ak)

    base = _serialize(db, ak)
    return ApiKeyCreatedOut(**base.model_dump(), raw_key=raw_key)


@router.post("/{key_id}/revoke", response_model=ApiKeyOut)
def revoke_api_key(
    key_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("users.manage")),
    db: Session = Depends(get_db),
) -> ApiKeyOut:
    ak = db.scalar(
        select(ApiKey).where(
            ApiKey.id == key_id, ApiKey.organization_id == ctx.organization.id
        )
    )
    if not ak:
        raise NotFoundError("ApiKey", key_id)
    ak.status = "revoked"
    ak.revoked_at = datetime.now(timezone.utc)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="api_key.revoke",
        resource_type="api_key",
        resource_id=ak.id,
    )
    db.commit()
    db.refresh(ak)
    return _serialize(db, ak)
