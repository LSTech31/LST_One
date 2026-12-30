from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import ForeignKey, Integer, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, TimestampMixin, new_uuid
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.core.validators import validate_currency_value, validate_email_value
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class Vendor(Base, TimestampMixin):
    __tablename__ = "vendors"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_vendor_org_code"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tax_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    payment_terms_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)


class VendorCreate(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=200)
    email: str | None = None
    phone: str | None = None
    tax_id: str | None = None
    currency: str = Field(default="USD", min_length=3, max_length=3)
    payment_terms_days: int = Field(default=30, ge=0, le=365)
    address: str | None = None

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str | None) -> str | None:
        return validate_email_value(v, required=False)

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class VendorUpdate(BaseModel):
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    tax_id: str | None = None
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    payment_terms_days: int | None = Field(default=None, ge=0, le=365)
    address: str | None = None
    status: str | None = None

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str | None) -> str | None:
        return validate_email_value(v, required=False)

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str | None) -> str | None:
        return validate_currency_value(v, required=False)


class VendorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    email: str | None
    phone: str | None
    tax_id: str | None
    currency: str
    payment_terms_days: int
    address: str | None
    status: str


router = APIRouter(prefix="/api/v1/vendors", tags=["Vendors"])


@router.get("", response_model=list[VendorOut])
def list_vendors(
    q: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: AuthContext = Depends(require_permissions("vendors.read")),
    db: Session = Depends(get_db),
) -> list[Vendor]:
    stmt = select(Vendor).where(Vendor.organization_id == ctx.organization.id)
    if q:
        stmt = stmt.where(Vendor.name.ilike(f"%{q}%"))
    if status_filter:
        stmt = stmt.where(Vendor.status == status_filter)
    return list(db.scalars(stmt.order_by(Vendor.name)).all())


@router.post("", response_model=VendorOut, status_code=status.HTTP_201_CREATED)
def create_vendor(
    payload: VendorCreate,
    ctx: AuthContext = Depends(require_permissions("vendors.write")),
    db: Session = Depends(get_db),
) -> Vendor:
    data = payload.model_dump()
    data["currency"] = data["currency"].upper()
    vendor = Vendor(organization_id=ctx.organization.id, **data)
    db.add(vendor)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="vendor.create",
        resource_type="vendor",
        resource_id=vendor.id,
        metadata={"code": vendor.code, "name": vendor.name},
    )
    db.commit()
    db.refresh(vendor)
    return vendor


@router.patch("/{vendor_id}", response_model=VendorOut)
def update_vendor(
    vendor_id: uuid.UUID,
    payload: VendorUpdate,
    ctx: AuthContext = Depends(require_permissions("vendors.write")),
    db: Session = Depends(get_db),
) -> Vendor:
    vendor = db.scalar(
        select(Vendor).where(Vendor.id == vendor_id, Vendor.organization_id == ctx.organization.id)
    )
    if not vendor:
        raise NotFoundError("Vendor", vendor_id)
    for k, v in payload.model_dump(exclude_unset=True).items():
        if k == "currency" and v:
            v = v.upper()
        setattr(vendor, k, v)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="vendor.update",
        resource_type="vendor",
        resource_id=vendor.id,
    )
    db.commit()
    db.refresh(vendor)
    return vendor
