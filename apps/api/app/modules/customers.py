from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import ForeignKey, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, TimestampMixin, new_uuid
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.core.validators import validate_currency_value, validate_email_value
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class Customer(Base, TimestampMixin):
    __tablename__ = "customers"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_customer_org_code"),)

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
    billing_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)


class CustomerCreate(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=200)
    email: str | None = None
    phone: str | None = None
    tax_id: str | None = None
    currency: str = Field(default="USD", min_length=3, max_length=3)
    billing_address: str | None = None
    notes: str | None = None

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str | None) -> str | None:
        return validate_email_value(v, required=False)

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class CustomerUpdate(BaseModel):
    name: str | None = None
    email: str | None = None
    phone: str | None = None
    tax_id: str | None = None
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    billing_address: str | None = None
    status: str | None = None
    notes: str | None = None

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str | None) -> str | None:
        return validate_email_value(v, required=False)

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str | None) -> str | None:
        return validate_currency_value(v, required=False)


class CustomerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    email: str | None
    phone: str | None
    tax_id: str | None
    currency: str
    billing_address: str | None
    status: str
    notes: str | None


router = APIRouter(prefix="/api/v1/customers", tags=["Customers"])


@router.get("", response_model=list[CustomerOut])
def list_customers(
    q: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: AuthContext = Depends(require_permissions("customers.read")),
    db: Session = Depends(get_db),
) -> list[Customer]:
    stmt = select(Customer).where(Customer.organization_id == ctx.organization.id)
    if q:
        stmt = stmt.where(Customer.name.ilike(f"%{q}%"))
    if status_filter:
        stmt = stmt.where(Customer.status == status_filter)
    return list(db.scalars(stmt.order_by(Customer.name)).all())


@router.post("", response_model=CustomerOut, status_code=status.HTTP_201_CREATED)
def create_customer(
    payload: CustomerCreate,
    ctx: AuthContext = Depends(require_permissions("customers.write")),
    db: Session = Depends(get_db),
) -> Customer:
    data = payload.model_dump()
    data["currency"] = data["currency"].upper()
    customer = Customer(organization_id=ctx.organization.id, **data)
    db.add(customer)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="customer.create",
        resource_type="customer",
        resource_id=customer.id,
        metadata={"code": customer.code, "name": customer.name},
    )
    db.commit()
    db.refresh(customer)
    return customer


@router.get("/{customer_id}", response_model=CustomerOut)
def get_customer(
    customer_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("customers.read")),
    db: Session = Depends(get_db),
) -> Customer:
    customer = db.scalar(
        select(Customer).where(
            Customer.id == customer_id, Customer.organization_id == ctx.organization.id
        )
    )
    if not customer:
        raise NotFoundError("Customer", customer_id)
    return customer


@router.patch("/{customer_id}", response_model=CustomerOut)
def update_customer(
    customer_id: uuid.UUID,
    payload: CustomerUpdate,
    ctx: AuthContext = Depends(require_permissions("customers.write")),
    db: Session = Depends(get_db),
) -> Customer:
    customer = db.scalar(
        select(Customer).where(
            Customer.id == customer_id, Customer.organization_id == ctx.organization.id
        )
    )
    if not customer:
        raise NotFoundError("Customer", customer_id)
    for k, v in payload.model_dump(exclude_unset=True).items():
        if k == "currency" and v:
            v = v.upper()
        setattr(customer, k, v)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="customer.update",
        resource_type="customer",
        resource_id=customer.id,
    )
    db.commit()
    db.refresh(customer)
    return customer


@router.post("/{customer_id}/archive", response_model=CustomerOut)
def archive_customer(
    customer_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("customers.write")),
    db: Session = Depends(get_db),
) -> Customer:
    customer = db.scalar(
        select(Customer).where(
            Customer.id == customer_id, Customer.organization_id == ctx.organization.id
        )
    )
    if not customer:
        raise NotFoundError("Customer", customer_id)
    customer.status = "archived"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="customer.archive",
        resource_type="customer",
        resource_id=customer.id,
    )
    db.commit()
    db.refresh(customer)
    return customer
