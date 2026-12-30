from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Date, ForeignKey, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, QuantityType, TimestampMixin, new_uuid, to_money
from app.core.database import get_db
from app.core.errors import BusinessRuleError, NotFoundError
from app.core.validators import validate_currency_value
from app.modules.finance import create_and_post_system_journal
from app.modules.inventory import record_stock_movement
from app.modules.webhooks import emit_event
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class PurchaseRequest(Base, TimestampMixin):
    __tablename__ = "purchase_requests"
    __table_args__ = (UniqueConstraint("organization_id", "number", name="uq_pr_org_number"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    requester_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    number: Mapped[str] = mapped_column(String(64), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    estimated_total: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)


class PurchaseOrder(Base, TimestampMixin):
    __tablename__ = "purchase_orders"
    __table_args__ = (UniqueConstraint("organization_id", "number", name="uq_po_org_number"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    vendor_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("vendors.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    purchase_request_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("purchase_requests.id", ondelete="SET NULL"), nullable=True
    )
    number: Mapped[str] = mapped_column(String(64), nullable=False)
    order_date: Mapped[date] = mapped_column(Date, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)


class PurchaseOrderLine(Base):
    __tablename__ = "purchase_order_lines"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    purchase_order_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("purchase_orders.id", ondelete="CASCADE"), nullable=False, index=True
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("products.id", ondelete="SET NULL"), nullable=True
    )
    description: Mapped[str] = mapped_column(String(250), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(QuantityType, nullable=False)
    unit_cost: Mapped[Decimal] = mapped_column(MoneyType, nullable=False)
    line_total: Mapped[Decimal] = mapped_column(MoneyType, nullable=False)


class GoodsReceipt(Base, TimestampMixin):
    __tablename__ = "goods_receipts"
    __table_args__ = (UniqueConstraint("organization_id", "number", name="uq_grn_org_number"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    purchase_order_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("purchase_orders.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    warehouse_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("warehouses.id", ondelete="RESTRICT"), nullable=False
    )
    number: Mapped[str] = mapped_column(String(64), nullable=False)
    received_date: Mapped[date] = mapped_column(Date, nullable=False)
    received_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    journal_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("journal_entries.id", ondelete="SET NULL"), nullable=True
    )


class PRCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    notes: str | None = None
    estimated_total: Decimal = Field(default=Decimal("0"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class PROut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    number: str
    title: str
    notes: str | None
    estimated_total: Decimal
    currency: str
    status: str


class POLineIn(BaseModel):
    product_id: uuid.UUID | None = None
    description: str = Field(min_length=1, max_length=250)
    quantity: Decimal = Field(gt=0)
    unit_cost: Decimal = Field(ge=0)


class POCreate(BaseModel):
    vendor_id: uuid.UUID
    purchase_request_id: uuid.UUID | None = None
    order_date: date
    currency: str = Field(default="USD", min_length=3, max_length=3)
    lines: list[POLineIn] = Field(min_length=1)

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class POLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    product_id: uuid.UUID | None
    description: str
    quantity: Decimal
    unit_cost: Decimal
    line_total: Decimal


class POOut(BaseModel):
    id: uuid.UUID
    vendor_id: uuid.UUID
    purchase_request_id: uuid.UUID | None
    number: str
    order_date: date
    currency: str
    total_amount: Decimal
    status: str
    lines: list[POLineOut]


class GRNCreate(BaseModel):
    purchase_order_id: uuid.UUID
    warehouse_id: uuid.UUID
    received_date: date


class GRNOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    purchase_order_id: uuid.UUID
    warehouse_id: uuid.UUID
    number: str
    received_date: date
    journal_entry_id: uuid.UUID | None


router = APIRouter(prefix="/api/v1/procurement", tags=["Procurement"])


def _serialize_po(db: Session, po: PurchaseOrder) -> POOut:
    lines = list(
        db.scalars(select(PurchaseOrderLine).where(PurchaseOrderLine.purchase_order_id == po.id)).all()
    )
    return POOut(
        id=po.id,
        vendor_id=po.vendor_id,
        purchase_request_id=po.purchase_request_id,
        number=po.number,
        order_date=po.order_date,
        currency=po.currency,
        total_amount=po.total_amount,
        status=po.status,
        lines=[POLineOut.model_validate(line) for line in lines],
    )


@router.get("/requests", response_model=list[PROut])
def list_prs(
    ctx: AuthContext = Depends(require_permissions("procurement.read")),
    db: Session = Depends(get_db),
) -> list[PurchaseRequest]:
    return list(
        db.scalars(
            select(PurchaseRequest)
            .where(PurchaseRequest.organization_id == ctx.organization.id)
            .order_by(PurchaseRequest.created_at.desc())
        ).all()
    )


@router.post("/requests", response_model=PROut, status_code=status.HTTP_201_CREATED)
def create_pr(
    payload: PRCreate,
    ctx: AuthContext = Depends(require_permissions("procurement.write")),
    db: Session = Depends(get_db),
) -> PurchaseRequest:
    count = len(
        db.scalars(
            select(PurchaseRequest.id).where(PurchaseRequest.organization_id == ctx.organization.id)
        ).all()
    )
    pr = PurchaseRequest(
        organization_id=ctx.organization.id,
        requester_id=ctx.user.id,
        number=f"PR-{date.today().year}-{count + 1:05d}",
        title=payload.title,
        notes=payload.notes,
        estimated_total=to_money(payload.estimated_total),
        currency=payload.currency.upper(),
        status="pending",
    )
    db.add(pr)
    db.commit()
    db.refresh(pr)
    return pr


@router.post("/requests/{pr_id}/approve", response_model=PROut)
def approve_pr(
    pr_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("procurement.approve")),
    db: Session = Depends(get_db),
) -> PurchaseRequest:
    pr = db.scalar(
        select(PurchaseRequest).where(
            PurchaseRequest.id == pr_id, PurchaseRequest.organization_id == ctx.organization.id
        )
    )
    if not pr:
        raise NotFoundError("PurchaseRequest", pr_id)
    pr.status = "approved"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="procurement.pr.approve",
        resource_type="purchase_request",
        resource_id=pr.id,
    )
    db.commit()
    db.refresh(pr)
    return pr


@router.get("/orders", response_model=list[POOut])
def list_pos(
    ctx: AuthContext = Depends(require_permissions("procurement.read")),
    db: Session = Depends(get_db),
) -> list[POOut]:
    orders = db.scalars(
        select(PurchaseOrder)
        .where(PurchaseOrder.organization_id == ctx.organization.id)
        .order_by(PurchaseOrder.order_date.desc())
    ).all()
    return [_serialize_po(db, po) for po in orders]


@router.post("/orders", response_model=POOut, status_code=status.HTTP_201_CREATED)
def create_po(
    payload: POCreate,
    ctx: AuthContext = Depends(require_permissions("procurement.write")),
    db: Session = Depends(get_db),
) -> POOut:
    count = len(
        db.scalars(
            select(PurchaseOrder.id).where(PurchaseOrder.organization_id == ctx.organization.id)
        ).all()
    )
    po = PurchaseOrder(
        organization_id=ctx.organization.id,
        vendor_id=payload.vendor_id,
        purchase_request_id=payload.purchase_request_id,
        number=f"PO-{date.today().year}-{count + 1:05d}",
        order_date=payload.order_date,
        currency=payload.currency.upper(),
        status="draft",
    )
    db.add(po)
    db.flush()
    total = Decimal("0.0000")
    for line in payload.lines:
        lt = to_money(line.quantity * line.unit_cost)
        total += lt
        db.add(
            PurchaseOrderLine(
                purchase_order_id=po.id,
                product_id=line.product_id,
                description=line.description,
                quantity=to_money(line.quantity),
                unit_cost=to_money(line.unit_cost),
                line_total=lt,
            )
        )
    po.total_amount = total
    db.commit()
    db.refresh(po)
    return _serialize_po(db, po)


@router.post("/orders/{po_id}/approve", response_model=POOut)
def approve_po(
    po_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("procurement.approve")),
    db: Session = Depends(get_db),
) -> POOut:
    po = db.scalar(
        select(PurchaseOrder).where(
            PurchaseOrder.id == po_id, PurchaseOrder.organization_id == ctx.organization.id
        )
    )
    if not po:
        raise NotFoundError("PurchaseOrder", po_id)
    po.status = "approved"
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="procurement.po.approved",
        title=f"PO Disetujui: {po.number}",
        message=f"Purchase Order senilai {po.currency} {po.total_amount} siap diterima di gudang.",
        category="procurement",
        data={"po_id": str(po.id), "number": po.number, "total": str(po.total_amount)},
    )
    db.commit()
    db.refresh(po)
    return _serialize_po(db, po)


@router.get("/receipts", response_model=list[GRNOut])
def list_grns(
    ctx: AuthContext = Depends(require_permissions("procurement.read")),
    db: Session = Depends(get_db),
) -> list[GoodsReceipt]:
    return list(
        db.scalars(
            select(GoodsReceipt)
            .where(GoodsReceipt.organization_id == ctx.organization.id)
            .order_by(GoodsReceipt.received_date.desc())
        ).all()
    )


@router.post("/receipts", response_model=GRNOut, status_code=status.HTTP_201_CREATED)
def receive_goods(
    payload: GRNCreate,
    ctx: AuthContext = Depends(require_permissions("procurement.write")),
    db: Session = Depends(get_db),
) -> GoodsReceipt:
    po = db.scalar(
        select(PurchaseOrder).where(
            PurchaseOrder.id == payload.purchase_order_id,
            PurchaseOrder.organization_id == ctx.organization.id,
        )
    )
    if not po:
        raise NotFoundError("PurchaseOrder", payload.purchase_order_id)
    if po.status not in ("approved", "issued"):
        raise BusinessRuleError("Only approved purchase orders can be received.")

    lines = list(
        db.scalars(select(PurchaseOrderLine).where(PurchaseOrderLine.purchase_order_id == po.id)).all()
    )
    count = len(
        db.scalars(
            select(GoodsReceipt.id).where(GoodsReceipt.organization_id == ctx.organization.id)
        ).all()
    )
    grn = GoodsReceipt(
        organization_id=ctx.organization.id,
        purchase_order_id=po.id,
        warehouse_id=payload.warehouse_id,
        number=f"GRN-{date.today().year}-{count + 1:05d}",
        received_date=payload.received_date,
        received_by=ctx.user.id,
    )
    db.add(grn)
    db.flush()

    for line in lines:
        if line.product_id:
            record_stock_movement(
                db,
                organization_id=ctx.organization.id,
                actor_id=ctx.user.id,
                product_id=line.product_id,
                warehouse_id=payload.warehouse_id,
                movement_type="in",
                quantity=line.quantity,
                unit_cost=line.unit_cost,
                reference_type="goods_receipt",
                reference_id=grn.id,
                reason=f"Received from {po.number}",
            )

    if po.total_amount > 0:
        je = create_and_post_system_journal(
            db,
            organization_id=ctx.organization.id,
            actor_id=ctx.user.id,
            entry_date=payload.received_date,
            description=f"Goods received: {grn.number} ({po.number})",
            currency=po.currency,
            reference_type="goods_receipt",
            reference_id=grn.id,
            line_specs=[
                ("1400", po.total_amount, Decimal("0"), f"Inventory receipt {grn.number}"),
                ("2000", Decimal("0"), po.total_amount, f"AP accrued for {po.number}"),
            ],
        )
        grn.journal_entry_id = je.id

    po.status = "received"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="procurement.grn.receive",
        resource_type="goods_receipt",
        resource_id=grn.id,
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="procurement.grn.received",
        title=f"Barang Diterima: {grn.number}",
        message=f"GRN untuk {po.number} telah memperbarui stok gudang dan jurnal Persediaan/AP.",
        category="inventory",
        data={"grn_id": str(grn.id), "po_number": po.number},
    )
    db.commit()
    db.refresh(grn)
    return grn
