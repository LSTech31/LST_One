from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Date, ForeignKey, String, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, QuantityType, TimestampMixin, new_uuid, to_money
from app.core.database import get_db
from app.core.errors import BusinessRuleError, NotFoundError
from app.core.validators import validate_currency_value
from app.modules.finance import create_and_post_system_journal
from app.modules.webhooks import emit_event
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class Invoice(Base, TimestampMixin):
    __tablename__ = "invoices"
    __table_args__ = (UniqueConstraint("organization_id", "number", name="uq_invoice_org_number"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    customer_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    number: Mapped[str] = mapped_column(String(64), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    issue_date: Mapped[date] = mapped_column(Date, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    subtotal: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    tax_amount: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    paid_amount: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)
    journal_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("journal_entries.id", ondelete="SET NULL"), nullable=True
    )


class InvoiceLine(Base):
    __tablename__ = "invoice_lines"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    invoice_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True
    )
    description: Mapped[str] = mapped_column(String(300), nullable=False)
    quantity: Mapped[Decimal] = mapped_column(QuantityType, nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(MoneyType, nullable=False)
    tax_rate: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    line_total: Mapped[Decimal] = mapped_column(MoneyType, nullable=False)


class InvoicePayment(Base, TimestampMixin):
    __tablename__ = "invoice_payments"
    __table_args__ = (
        UniqueConstraint("organization_id", "idempotency_key", name="uq_payment_org_idem"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    invoice_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("invoices.id", ondelete="CASCADE"), nullable=False, index=True
    )
    amount: Mapped[Decimal] = mapped_column(MoneyType, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    payment_date: Mapped[date] = mapped_column(Date, nullable=False)
    method: Mapped[str] = mapped_column(String(64), default="bank_transfer", nullable=False)
    reference: Mapped[str | None] = mapped_column(String(120), nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(String(120), nullable=True)
    journal_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("journal_entries.id", ondelete="SET NULL"), nullable=True
    )


class InvoiceLineIn(BaseModel):
    description: str = Field(min_length=1, max_length=300)
    quantity: Decimal = Field(gt=0)
    unit_price: Decimal = Field(ge=0)
    tax_rate: Decimal = Field(default=Decimal("0"), ge=0, le=1)


class InvoiceCreate(BaseModel):
    customer_id: uuid.UUID
    project_id: uuid.UUID | None = None
    number: str | None = None
    currency: str = Field(default="USD", min_length=3, max_length=3)
    issue_date: date
    due_date: date
    lines: list[InvoiceLineIn] = Field(min_length=1)

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class InvoicePaymentCreate(BaseModel):
    amount: Decimal = Field(gt=0)
    payment_date: date
    method: str = "bank_transfer"
    reference: str | None = None
    idempotency_key: str | None = None


class InvoiceLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    description: str
    quantity: Decimal
    unit_price: Decimal
    tax_rate: Decimal
    line_total: Decimal


class InvoiceOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    customer_id: uuid.UUID
    project_id: uuid.UUID | None
    number: str
    currency: str
    issue_date: date
    due_date: date
    subtotal: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    paid_amount: Decimal
    status: str
    journal_entry_id: uuid.UUID | None
    lines: list[InvoiceLineOut]


router = APIRouter(prefix="/api/v1/invoices", tags=["Invoicing"])


def _next_invoice_number(db: Session, org_id: uuid.UUID) -> str:
    count = len(db.scalars(select(Invoice.id).where(Invoice.organization_id == org_id)).all())
    return f"INV-{date.today().year}-{count + 1:05d}"


def _serialize_invoice(db: Session, inv: Invoice) -> InvoiceOut:
    lines = list(db.scalars(select(InvoiceLine).where(InvoiceLine.invoice_id == inv.id)).all())
    return InvoiceOut(
        id=inv.id,
        organization_id=inv.organization_id,
        customer_id=inv.customer_id,
        project_id=inv.project_id,
        number=inv.number,
        currency=inv.currency,
        issue_date=inv.issue_date,
        due_date=inv.due_date,
        subtotal=inv.subtotal,
        tax_amount=inv.tax_amount,
        total_amount=inv.total_amount,
        paid_amount=inv.paid_amount,
        status=inv.status,
        journal_entry_id=inv.journal_entry_id,
        lines=[InvoiceLineOut.model_validate(line) for line in lines],
    )


@router.get("", response_model=list[InvoiceOut])
def list_invoices(
    ctx: AuthContext = Depends(require_permissions("invoices.read")),
    db: Session = Depends(get_db),
) -> list[InvoiceOut]:
    invoices = db.scalars(
        select(Invoice)
        .where(Invoice.organization_id == ctx.organization.id)
        .order_by(Invoice.issue_date.desc(), Invoice.created_at.desc())
    ).all()
    return [_serialize_invoice(db, inv) for inv in invoices]


@router.post("", response_model=InvoiceOut, status_code=status.HTTP_201_CREATED)
def create_invoice(
    payload: InvoiceCreate,
    ctx: AuthContext = Depends(require_permissions("invoices.write")),
    db: Session = Depends(get_db),
) -> InvoiceOut:
    if payload.due_date < payload.issue_date:
        raise BusinessRuleError("Invoice due_date must be on or after issue_date.")
    subtotal = Decimal("0.0000")
    tax_total = Decimal("0.0000")
    inv = Invoice(
        organization_id=ctx.organization.id,
        customer_id=payload.customer_id,
        project_id=payload.project_id,
        number=payload.number or _next_invoice_number(db, ctx.organization.id),
        currency=payload.currency.upper(),
        issue_date=payload.issue_date,
        due_date=payload.due_date,
        status="draft",
    )
    db.add(inv)
    db.flush()
    for line in payload.lines:
        base = to_money(line.quantity * line.unit_price)
        tax = to_money(base * line.tax_rate)
        subtotal += base
        tax_total += tax
        db.add(
            InvoiceLine(
                invoice_id=inv.id,
                description=line.description,
                quantity=to_money(line.quantity),
                unit_price=to_money(line.unit_price),
                tax_rate=to_money(line.tax_rate),
                line_total=base + tax,
            )
        )
    inv.subtotal = subtotal
    inv.tax_amount = tax_total
    inv.total_amount = subtotal + tax_total
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="invoice.create",
        resource_type="invoice",
        resource_id=inv.id,
        metadata={"number": inv.number, "total": str(inv.total_amount)},
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(db, inv)


@router.post("/{invoice_id}/issue", response_model=InvoiceOut)
def issue_invoice(
    invoice_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("invoices.write")),
    db: Session = Depends(get_db),
) -> InvoiceOut:
    inv = db.scalar(
        select(Invoice).where(
            Invoice.id == invoice_id, Invoice.organization_id == ctx.organization.id
        )
    )
    if not inv:
        raise NotFoundError("Invoice", invoice_id)
    if inv.status != "draft":
        raise BusinessRuleError("Only draft invoices can be issued.")

    line_specs: list[tuple[str, Decimal, Decimal, str]] = [
        ("1200", inv.total_amount, Decimal("0"), f"AR for {inv.number}"),
        ("4000", Decimal("0"), inv.subtotal, f"Revenue for {inv.number}"),
    ]
    if inv.tax_amount > 0:
        line_specs.append(("2200", Decimal("0"), inv.tax_amount, f"Tax for {inv.number}"))

    je = create_and_post_system_journal(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        entry_date=inv.issue_date,
        description=f"Invoice issued: {inv.number}",
        currency=inv.currency,
        reference_type="invoice",
        reference_id=inv.id,
        line_specs=line_specs,
    )
    inv.status = "issued"
    inv.journal_entry_id = je.id
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="invoice.issue",
        resource_type="invoice",
        resource_id=inv.id,
        metadata={"journal_entry_id": str(je.id)},
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="invoice.issued",
        title=f"Faktur Terbit: {inv.number}",
        message=f"Total {inv.currency} {inv.total_amount} telah diterbitkan dan dijurnal ke Piutang Usaha.",
        category="finance",
        data={"invoice_id": str(inv.id), "number": inv.number, "total": str(inv.total_amount)},
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(db, inv)


@router.post("/{invoice_id}/payments", response_model=InvoiceOut)
def record_payment(
    invoice_id: uuid.UUID,
    payload: InvoicePaymentCreate,
    ctx: AuthContext = Depends(require_permissions("invoices.write")),
    db: Session = Depends(get_db),
) -> InvoiceOut:
    inv = db.scalar(
        select(Invoice).where(
            Invoice.id == invoice_id, Invoice.organization_id == ctx.organization.id
        )
    )
    if not inv:
        raise NotFoundError("Invoice", invoice_id)
    if inv.status not in ("issued", "partially_paid"):
        raise BusinessRuleError(f"Cannot record payment for invoice in status '{inv.status}'.")

    if payload.idempotency_key:
        existing = db.scalar(
            select(InvoicePayment).where(
                InvoicePayment.organization_id == ctx.organization.id,
                InvoicePayment.idempotency_key == payload.idempotency_key,
            )
        )
        if existing:
            return _serialize_invoice(db, inv)

    amount = to_money(payload.amount)
    remaining = to_money(inv.total_amount - inv.paid_amount)
    if amount > remaining:
        raise BusinessRuleError(f"Payment {amount} exceeds remaining balance {remaining}.")

    je = create_and_post_system_journal(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        entry_date=payload.payment_date,
        description=f"Payment received for {inv.number}",
        currency=inv.currency,
        reference_type="invoice_payment",
        reference_id=inv.id,
        line_specs=[
            ("1000", amount, Decimal("0"), f"Cash receipt for {inv.number}"),
            ("1200", Decimal("0"), amount, f"Settle AR for {inv.number}"),
        ],
    )
    db.add(
        InvoicePayment(
            organization_id=ctx.organization.id,
            invoice_id=inv.id,
            amount=amount,
            currency=inv.currency,
            payment_date=payload.payment_date,
            method=payload.method,
            reference=payload.reference,
            idempotency_key=payload.idempotency_key,
            journal_entry_id=je.id,
        )
    )
    inv.paid_amount = to_money(inv.paid_amount + amount)
    inv.status = "paid" if inv.paid_amount >= inv.total_amount else "partially_paid"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="invoice.payment",
        resource_type="invoice",
        resource_id=inv.id,
        metadata={"amount": str(amount), "new_status": inv.status},
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="invoice.paid",
        title=f"Pembayaran Diterima: {inv.number}",
        message=f"Dibayar {inv.currency} {amount} (status: {inv.status}).",
        category="finance",
        data={"invoice_id": str(inv.id), "amount": str(amount), "status": inv.status},
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(db, inv)


@router.post("/{invoice_id}/void", response_model=InvoiceOut)
def void_invoice(
    invoice_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("invoices.write")),
    db: Session = Depends(get_db),
) -> InvoiceOut:
    inv = db.scalar(
        select(Invoice).where(
            Invoice.id == invoice_id, Invoice.organization_id == ctx.organization.id
        )
    )
    if not inv:
        raise NotFoundError("Invoice", invoice_id)
    if inv.paid_amount > 0:
        raise BusinessRuleError("Cannot void an invoice that has recorded payments.")
    inv.status = "voided"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="invoice.void",
        resource_type="invoice",
        resource_id=inv.id,
    )
    db.commit()
    db.refresh(inv)
    return _serialize_invoice(db, inv)
