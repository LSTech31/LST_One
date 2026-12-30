from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Date, ForeignKey, String, Text, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, TimestampMixin, new_uuid, to_money
from app.core.database import get_db
from app.core.errors import BusinessRuleError, NotFoundError
from app.core.validators import validate_currency_value
from app.modules.finance import create_and_post_system_journal
from app.modules.webhooks import emit_event
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class Expense(Base, TimestampMixin):
    __tablename__ = "expenses"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    submitter_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True, index=True
    )
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    amount: Mapped[Decimal] = mapped_column(MoneyType, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    receipt_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="submitted", nullable=False)
    journal_entry_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("journal_entries.id", ondelete="SET NULL"), nullable=True
    )


class ExpenseCreate(BaseModel):
    category: str = Field(min_length=1, max_length=80)
    description: str = Field(min_length=1)
    amount: Decimal = Field(gt=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    expense_date: date
    project_id: uuid.UUID | None = None
    receipt_url: str | None = None

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class ExpenseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    submitter_id: uuid.UUID
    project_id: uuid.UUID | None
    category: str
    description: str
    amount: Decimal
    currency: str
    expense_date: date
    receipt_url: str | None
    status: str
    journal_entry_id: uuid.UUID | None


router = APIRouter(prefix="/api/v1/expenses", tags=["Expenses"])


@router.get("", response_model=list[ExpenseOut])
def list_expenses(
    ctx: AuthContext = Depends(require_permissions("expenses.read")),
    db: Session = Depends(get_db),
) -> list[Expense]:
    return list(
        db.scalars(
            select(Expense)
            .where(Expense.organization_id == ctx.organization.id)
            .order_by(Expense.expense_date.desc())
        ).all()
    )


@router.post("", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreate,
    ctx: AuthContext = Depends(require_permissions("expenses.write")),
    db: Session = Depends(get_db),
) -> Expense:
    exp = Expense(
        organization_id=ctx.organization.id,
        submitter_id=ctx.user.id,
        project_id=payload.project_id,
        category=payload.category.strip(),
        description=payload.description.strip(),
        amount=to_money(payload.amount),
        currency=payload.currency.upper(),
        expense_date=payload.expense_date,
        receipt_url=payload.receipt_url,
        status="submitted",
    )
    db.add(exp)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="expense.submit",
        resource_type="expense",
        resource_id=exp.id,
        metadata={"amount": str(exp.amount), "currency": exp.currency},
    )
    db.commit()
    db.refresh(exp)
    return exp


@router.post("/{expense_id}/approve", response_model=ExpenseOut)
def approve_expense(
    expense_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("expenses.approve")),
    db: Session = Depends(get_db),
) -> Expense:
    exp = db.scalar(
        select(Expense).where(
            Expense.id == expense_id, Expense.organization_id == ctx.organization.id
        )
    )
    if not exp:
        raise NotFoundError("Expense", expense_id)
    if exp.status != "submitted":
        raise BusinessRuleError(f"Expense cannot be approved from status '{exp.status}'.")
    exp.status = "approved"
    je = create_and_post_system_journal(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        entry_date=exp.expense_date,
        description=f"Approved expense: {exp.category} - {exp.description[:120]}",
        currency=exp.currency,
        reference_type="expense",
        reference_id=exp.id,
        line_specs=[
            ("6000", exp.amount, Decimal("0"), "Operating expense recognition"),
            ("2100", Decimal("0"), exp.amount, "Accrued expense payable"),
        ],
    )
    exp.journal_entry_id = je.id
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="expense.approve",
        resource_type="expense",
        resource_id=exp.id,
        metadata={"journal_entry_id": str(je.id)},
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="expense.approved",
        title=f"Pengeluaran Disetujui: {exp.category}",
        message=f"{exp.currency} {exp.amount} - {exp.description[:100]}",
        category="finance",
        data={"expense_id": str(exp.id), "amount": str(exp.amount)},
    )
    db.commit()
    db.refresh(exp)
    return exp


@router.post("/{expense_id}/reject", response_model=ExpenseOut)
def reject_expense(
    expense_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("expenses.approve")),
    db: Session = Depends(get_db),
) -> Expense:
    exp = db.scalar(
        select(Expense).where(
            Expense.id == expense_id, Expense.organization_id == ctx.organization.id
        )
    )
    if not exp:
        raise NotFoundError("Expense", expense_id)
    exp.status = "rejected"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="expense.reject",
        resource_type="expense",
        resource_id=exp.id,
    )
    db.commit()
    db.refresh(exp)
    return exp


@router.post("/{expense_id}/reimburse", response_model=ExpenseOut)
def reimburse_expense(
    expense_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("expenses.approve")),
    db: Session = Depends(get_db),
) -> Expense:
    exp = db.scalar(
        select(Expense).where(
            Expense.id == expense_id, Expense.organization_id == ctx.organization.id
        )
    )
    if not exp:
        raise NotFoundError("Expense", expense_id)
    if exp.status != "approved":
        raise BusinessRuleError("Only approved expenses can be reimbursed.")
    exp.status = "reimbursed"
    create_and_post_system_journal(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        entry_date=date.today(),
        description=f"Expense reimbursement: {exp.category}",
        currency=exp.currency,
        reference_type="expense_reimbursement",
        reference_id=exp.id,
        line_specs=[
            ("2100", exp.amount, Decimal("0"), "Clear accrued expense payable"),
            ("1000", Decimal("0"), exp.amount, "Cash paid for reimbursement"),
        ],
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="expense.reimbursed",
        title=f"Reimburse Selesai: {exp.category}",
        message=f"{exp.currency} {exp.amount} telah dicairkan dari Kas.",
        category="finance",
        data={"expense_id": str(exp.id), "amount": str(exp.amount)},
    )
    db.commit()
    db.refresh(exp)
    return exp
