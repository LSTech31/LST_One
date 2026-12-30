from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, TimestampMixin, new_uuid, to_money, utcnow
from app.core.database import get_db
from app.core.errors import BusinessRuleError, NotFoundError
from app.core.validators import validate_currency_value
from app.modules.finance import create_and_post_system_journal
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class Asset(Base, TimestampMixin):
    __tablename__ = "assets"
    __table_args__ = (UniqueConstraint("organization_id", "asset_tag", name="uq_asset_org_tag"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    asset_tag: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    serial_number: Mapped[str | None] = mapped_column(String(120), nullable=True)
    vendor_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("vendors.id", ondelete="SET NULL"), nullable=True
    )
    purchase_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    purchase_cost: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    salvage_value: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    useful_life_months: Mapped[int] = mapped_column(Integer, default=36, nullable=False)
    accumulated_depreciation: Mapped[Decimal] = mapped_column(
        MoneyType, default=Decimal("0.0000"), nullable=False
    )
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    location: Mapped[str | None] = mapped_column(String(200), nullable=True)
    custodian_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)


class AssetAssignment(Base, TimestampMixin):
    __tablename__ = "asset_assignments"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    asset_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    custodian_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    location: Mapped[str | None] = mapped_column(String(200), nullable=True)
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class AssetMaintenance(Base, TimestampMixin):
    __tablename__ = "asset_maintenance"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    asset_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("assets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    maintenance_date: Mapped[date] = mapped_column(Date, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    cost: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="completed", nullable=False)


class AssetCreate(BaseModel):
    asset_tag: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=200)
    category: str = Field(min_length=1, max_length=80)
    serial_number: str | None = None
    vendor_id: uuid.UUID | None = None
    purchase_date: date | None = None
    purchase_cost: Decimal = Field(default=Decimal("0"), ge=0)
    salvage_value: Decimal = Field(default=Decimal("0"), ge=0)
    useful_life_months: int = Field(default=36, gt=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    location: str | None = None

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class AssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    asset_tag: str
    name: str
    category: str
    serial_number: str | None
    vendor_id: uuid.UUID | None
    purchase_date: date | None
    purchase_cost: Decimal
    salvage_value: Decimal
    useful_life_months: int
    accumulated_depreciation: Decimal
    currency: str
    location: str | None
    custodian_id: uuid.UUID | None
    status: str


class AssetAssignIn(BaseModel):
    custodian_id: uuid.UUID
    location: str | None = None
    notes: str | None = None


class MaintenanceCreate(BaseModel):
    maintenance_date: date
    description: str = Field(min_length=1)
    cost: Decimal = Field(default=Decimal("0"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)


router = APIRouter(prefix="/api/v1/assets", tags=["Asset Management"])


@router.get("", response_model=list[AssetOut])
def list_assets(
    ctx: AuthContext = Depends(require_permissions("assets.read")),
    db: Session = Depends(get_db),
) -> list[Asset]:
    return list(
        db.scalars(
            select(Asset)
            .where(Asset.organization_id == ctx.organization.id)
            .order_by(Asset.asset_tag)
        ).all()
    )


@router.post("", response_model=AssetOut, status_code=status.HTTP_201_CREATED)
def create_asset(
    payload: AssetCreate,
    ctx: AuthContext = Depends(require_permissions("assets.write")),
    db: Session = Depends(get_db),
) -> Asset:
    data = payload.model_dump()
    data["purchase_cost"] = to_money(data["purchase_cost"])
    data["salvage_value"] = to_money(data["salvage_value"])
    data["currency"] = data["currency"].upper()
    asset = Asset(organization_id=ctx.organization.id, **data)
    db.add(asset)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="asset.create",
        resource_type="asset",
        resource_id=asset.id,
    )
    db.commit()
    db.refresh(asset)
    return asset


@router.post("/{asset_id}/assign", response_model=AssetOut)
def assign_asset(
    asset_id: uuid.UUID,
    payload: AssetAssignIn,
    ctx: AuthContext = Depends(require_permissions("assets.write")),
    db: Session = Depends(get_db),
) -> Asset:
    asset = db.scalar(
        select(Asset).where(Asset.id == asset_id, Asset.organization_id == ctx.organization.id)
    )
    if not asset:
        raise NotFoundError("Asset", asset_id)
    open_assignments = db.scalars(
        select(AssetAssignment).where(
            AssetAssignment.asset_id == asset.id, AssetAssignment.returned_at.is_(None)
        )
    ).all()
    for oa in open_assignments:
        oa.returned_at = utcnow()
    db.add(
        AssetAssignment(
            asset_id=asset.id,
            custodian_id=payload.custodian_id,
            location=payload.location,
            notes=payload.notes,
        )
    )
    asset.custodian_id = payload.custodian_id
    if payload.location:
        asset.location = payload.location
    asset.status = "assigned"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="asset.assign",
        resource_type="asset",
        resource_id=asset.id,
    )
    db.commit()
    db.refresh(asset)
    return asset


@router.post("/{asset_id}/maintenance", status_code=status.HTTP_201_CREATED)
def log_maintenance(
    asset_id: uuid.UUID,
    payload: MaintenanceCreate,
    ctx: AuthContext = Depends(require_permissions("assets.write")),
    db: Session = Depends(get_db),
) -> dict:
    asset = db.scalar(
        select(Asset).where(Asset.id == asset_id, Asset.organization_id == ctx.organization.id)
    )
    if not asset:
        raise NotFoundError("Asset", asset_id)
    m = AssetMaintenance(
        asset_id=asset.id,
        maintenance_date=payload.maintenance_date,
        description=payload.description,
        cost=to_money(payload.cost),
        currency=payload.currency.upper(),
    )
    db.add(m)
    db.commit()
    return {"id": str(m.id), "asset_id": str(asset.id), "cost": str(m.cost), "status": m.status}


@router.post("/{asset_id}/depreciate", response_model=AssetOut)
def run_monthly_depreciation(
    asset_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("assets.write")),
    db: Session = Depends(get_db),
) -> Asset:
    asset = db.scalar(
        select(Asset).where(Asset.id == asset_id, Asset.organization_id == ctx.organization.id)
    )
    if not asset:
        raise NotFoundError("Asset", asset_id)
    depreciable = to_money(asset.purchase_cost - asset.salvage_value)
    remaining = to_money(depreciable - asset.accumulated_depreciation)
    if remaining <= 0:
        raise BusinessRuleError("Asset is already fully depreciated.")
    monthly = to_money(depreciable / Decimal(asset.useful_life_months))
    charge = min(monthly, remaining)

    create_and_post_system_journal(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        entry_date=date.today(),
        description=f"Monthly depreciation: {asset.asset_tag} - {asset.name}",
        currency=asset.currency,
        reference_type="asset_depreciation",
        reference_id=asset.id,
        line_specs=[
            ("6100", charge, Decimal("0"), f"Depreciation expense {asset.asset_tag}"),
            ("1590", Decimal("0"), charge, f"Accumulated depreciation {asset.asset_tag}"),
        ],
    )
    asset.accumulated_depreciation = to_money(asset.accumulated_depreciation + charge)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="asset.depreciate",
        resource_type="asset",
        resource_id=asset.id,
        metadata={"charge": str(charge)},
    )
    db.commit()
    db.refresh(asset)
    return asset
