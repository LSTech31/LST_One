from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    select,
)
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, TimestampMixin, new_uuid, to_money, utcnow
from app.core.database import get_db
from app.core.errors import BusinessRuleError, NotFoundError
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions

ACCOUNT_TYPES = ("asset", "liability", "equity", "revenue", "expense")

DEFAULT_CHART_OF_ACCOUNTS: list[tuple[str, str, str]] = [
    ("1000", "Cash and Bank", "asset"),
    ("1200", "Accounts Receivable", "asset"),
    ("1400", "Inventory", "asset"),
    ("1500", "Fixed Assets", "asset"),
    ("1590", "Accumulated Depreciation", "asset"),
    ("2000", "Accounts Payable", "liability"),
    ("2100", "Accrued Expenses", "liability"),
    ("2200", "Tax Payable", "liability"),
    ("3000", "Owner Equity", "equity"),
    ("3100", "Retained Earnings", "equity"),
    ("4000", "Operating Revenue", "revenue"),
    ("5000", "Cost of Goods Sold", "expense"),
    ("6000", "Operating Expenses", "expense"),
    ("6100", "Depreciation Expense", "expense"),
]


class Account(Base, TimestampMixin):
    __tablename__ = "accounts"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_account_org_code"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    account_type: Mapped[str] = mapped_column(String(32), nullable=False)
    parent_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("accounts.id", ondelete="SET NULL"), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)


class FiscalPeriod(Base, TimestampMixin):
    __tablename__ = "fiscal_periods"
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_fiscal_period_org_name"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    starts_on: Mapped[date] = mapped_column(Date, nullable=False)
    ends_on: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False)


class JournalEntry(Base, TimestampMixin):
    __tablename__ = "journal_entries"
    __table_args__ = (
        UniqueConstraint("organization_id", "journal_number", name="uq_journal_org_number"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    journal_number: Mapped[str] = mapped_column(String(64), nullable=False)
    entry_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    description: Mapped[str] = mapped_column(String(300), nullable=False)
    reference_type: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    reference_id: Mapped[str | None] = mapped_column(String(100), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False, index=True)
    posted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    posted_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reversal_of_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("journal_entries.id", ondelete="SET NULL"), nullable=True
    )
    fiscal_period_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("fiscal_periods.id", ondelete="SET NULL"), nullable=True
    )


class JournalLine(Base):
    __tablename__ = "journal_lines"
    __table_args__ = (
        CheckConstraint("debit >= 0 AND credit >= 0", name="ck_journal_line_non_negative"),
        CheckConstraint("NOT (debit > 0 AND credit > 0)", name="ck_journal_line_single_side"),
    )

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    journal_entry_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("journal_entries.id", ondelete="CASCADE"), nullable=False, index=True
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    description: Mapped[str | None] = mapped_column(String(250), nullable=True)
    debit: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    credit: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)


# --- Application Services (cross-domain contract) ---


def ensure_default_accounts(db: Session, organization_id: uuid.UUID) -> dict[str, Account]:
    existing = {
        a.code: a
        for a in db.scalars(select(Account).where(Account.organization_id == organization_id)).all()
    }
    for code, name, acct_type in DEFAULT_CHART_OF_ACCOUNTS:
        if code not in existing:
            acct = Account(
                organization_id=organization_id,
                code=code,
                name=name,
                account_type=acct_type,
                is_active=True,
            )
            db.add(acct)
            db.flush()
            existing[code] = acct
    return existing


def _validate_open_period(db: Session, organization_id: uuid.UUID, entry_date: date) -> uuid.UUID | None:
    period = db.scalar(
        select(FiscalPeriod).where(
            FiscalPeriod.organization_id == organization_id,
            FiscalPeriod.starts_on <= entry_date,
            FiscalPeriod.ends_on >= entry_date,
        )
    )
    if period and period.status != "open":
        raise BusinessRuleError(
            f"Fiscal period '{period.name}' is {period.status}; cannot post on {entry_date}.",
            code="FISCAL_PERIOD_CLOSED",
        )
    return period.id if period else None


def _next_journal_number(db: Session, organization_id: uuid.UUID) -> str:
    count = len(
        db.scalars(select(JournalEntry.id).where(JournalEntry.organization_id == organization_id)).all()
    )
    return f"JE-{date.today().year}-{count + 1:05d}"


def post_journal_entry(
    db: Session,
    *,
    organization_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    entry: JournalEntry,
) -> JournalEntry:
    if entry.status == "posted":
        raise BusinessRuleError("Journal entry is already posted and immutable.", code="ALREADY_POSTED")
    if entry.status == "reversed":
        raise BusinessRuleError("Reversed journal entry cannot be posted.", code="ENTRY_REVERSED")

    lines = list(db.scalars(select(JournalLine).where(JournalLine.journal_entry_id == entry.id)).all())
    if len(lines) < 2:
        raise BusinessRuleError("Journal entry requires at least two lines.", code="INSUFFICIENT_LINES")

    total_debit = sum((to_money(line.debit) for line in lines), Decimal("0.0000"))
    total_credit = sum((to_money(line.credit) for line in lines), Decimal("0.0000"))
    if total_debit <= Decimal("0.0000"):
        raise BusinessRuleError("Journal entry total must be greater than zero.", code="ZERO_JOURNAL")
    if total_debit != total_credit:
        raise BusinessRuleError(
            f"Journal entry is unbalanced: debit {total_debit} != credit {total_credit}.",
            code="UNBALANCED_JOURNAL",
        )

    entry.fiscal_period_id = _validate_open_period(db, organization_id, entry.entry_date)
    entry.status = "posted"
    entry.posted_at = utcnow()
    entry.posted_by = actor_id
    record_audit(
        db,
        organization_id=organization_id,
        actor_id=actor_id,
        action="finance.journal.post",
        resource_type="journal_entry",
        resource_id=entry.id,
        metadata={"journal_number": entry.journal_number, "total": str(total_debit)},
    )
    return entry


def create_and_post_system_journal(
    db: Session,
    *,
    organization_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    entry_date: date,
    description: str,
    currency: str,
    reference_type: str,
    reference_id: str | uuid.UUID,
    line_specs: list[tuple[str, Decimal, Decimal, str]],
) -> JournalEntry:
    """Create and post a balanced double-entry journal from another domain service."""
    accounts = ensure_default_accounts(db, organization_id)
    entry = JournalEntry(
        organization_id=organization_id,
        journal_number=_next_journal_number(db, organization_id),
        entry_date=entry_date,
        description=description,
        reference_type=reference_type,
        reference_id=str(reference_id),
        status="draft",
    )
    db.add(entry)
    db.flush()
    for acct_code, debit, credit, line_desc in line_specs:
        acct = accounts.get(acct_code)
        if not acct:
            raise NotFoundError("Account", acct_code)
        db.add(
            JournalLine(
                journal_entry_id=entry.id,
                account_id=acct.id,
                description=line_desc,
                debit=to_money(debit),
                credit=to_money(credit),
                currency=currency.upper(),
            )
        )
    db.flush()
    return post_journal_entry(db, organization_id=organization_id, actor_id=actor_id, entry=entry)


# --- Schemas & Router ---


class AccountCreate(BaseModel):
    code: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=160)
    account_type: str
    parent_id: uuid.UUID | None = None
    description: str | None = None


class AccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    account_type: str
    parent_id: uuid.UUID | None
    is_active: bool
    description: str | None


class FiscalPeriodCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    starts_on: date
    ends_on: date


class FiscalPeriodOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    starts_on: date
    ends_on: date
    status: str


class JournalLineIn(BaseModel):
    account_id: uuid.UUID
    description: str | None = None
    debit: Decimal = Field(default=Decimal("0"), ge=0)
    credit: Decimal = Field(default=Decimal("0"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)


class JournalEntryCreate(BaseModel):
    entry_date: date
    description: str = Field(min_length=1, max_length=300)
    reference_type: str | None = None
    reference_id: str | None = None
    lines: list[JournalLineIn] = Field(min_length=2)


class JournalLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    account_id: uuid.UUID
    description: str | None
    debit: Decimal
    credit: Decimal
    currency: str


class JournalEntryOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    journal_number: str
    entry_date: date
    description: str
    reference_type: str | None
    reference_id: str | None
    status: str
    posted_at: datetime | None
    reversal_of_id: uuid.UUID | None
    total_debit: Decimal
    total_credit: Decimal
    lines: list[JournalLineOut]


router = APIRouter(prefix="/api/v1/finance", tags=["Finance & Accounting"])


def _serialize_journal(db: Session, entry: JournalEntry) -> JournalEntryOut:
    lines = list(db.scalars(select(JournalLine).where(JournalLine.journal_entry_id == entry.id)).all())
    total_debit = sum((to_money(line.debit) for line in lines), Decimal("0.0000"))
    total_credit = sum((to_money(line.credit) for line in lines), Decimal("0.0000"))
    return JournalEntryOut(
        id=entry.id,
        organization_id=entry.organization_id,
        journal_number=entry.journal_number,
        entry_date=entry.entry_date,
        description=entry.description,
        reference_type=entry.reference_type,
        reference_id=entry.reference_id,
        status=entry.status,
        posted_at=entry.posted_at,
        reversal_of_id=entry.reversal_of_id,
        total_debit=total_debit,
        total_credit=total_credit,
        lines=[JournalLineOut.model_validate(line) for line in lines],
    )


@router.post("/accounts/seed-defaults", response_model=list[AccountOut])
def seed_default_chart(
    ctx: AuthContext = Depends(require_permissions("finance.write")),
    db: Session = Depends(get_db),
) -> list[Account]:
    accounts = ensure_default_accounts(db, ctx.organization.id)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="finance.accounts.seed",
        resource_type="account",
    )
    db.commit()
    return sorted(accounts.values(), key=lambda a: a.code)


@router.get("/accounts", response_model=list[AccountOut])
def list_accounts(
    ctx: AuthContext = Depends(require_permissions("finance.read")),
    db: Session = Depends(get_db),
) -> list[Account]:
    return list(
        db.scalars(
            select(Account)
            .where(Account.organization_id == ctx.organization.id)
            .order_by(Account.code)
        ).all()
    )


@router.post("/accounts", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(
    payload: AccountCreate,
    ctx: AuthContext = Depends(require_permissions("finance.write")),
    db: Session = Depends(get_db),
) -> Account:
    if payload.account_type not in ACCOUNT_TYPES:
        raise BusinessRuleError(f"account_type must be one of {ACCOUNT_TYPES}.")
    acct = Account(organization_id=ctx.organization.id, **payload.model_dump())
    db.add(acct)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="finance.account.create",
        resource_type="account",
        resource_id=acct.id,
        metadata={"code": acct.code},
    )
    db.commit()
    db.refresh(acct)
    return acct


@router.get("/fiscal-periods", response_model=list[FiscalPeriodOut])
def list_fiscal_periods(
    ctx: AuthContext = Depends(require_permissions("finance.read")),
    db: Session = Depends(get_db),
) -> list[FiscalPeriod]:
    return list(
        db.scalars(
            select(FiscalPeriod)
            .where(FiscalPeriod.organization_id == ctx.organization.id)
            .order_by(FiscalPeriod.starts_on.desc())
        ).all()
    )


@router.post("/fiscal-periods", response_model=FiscalPeriodOut, status_code=status.HTTP_201_CREATED)
def create_fiscal_period(
    payload: FiscalPeriodCreate,
    ctx: AuthContext = Depends(require_permissions("finance.write")),
    db: Session = Depends(get_db),
) -> FiscalPeriod:
    if payload.ends_on < payload.starts_on:
        raise BusinessRuleError("Fiscal period end date must be on or after start date.")
    period = FiscalPeriod(organization_id=ctx.organization.id, **payload.model_dump())
    db.add(period)
    db.commit()
    db.refresh(period)
    return period


@router.post("/fiscal-periods/{period_id}/close", response_model=FiscalPeriodOut)
def close_fiscal_period(
    period_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("finance.post")),
    db: Session = Depends(get_db),
) -> FiscalPeriod:
    period = db.scalar(
        select(FiscalPeriod).where(
            FiscalPeriod.id == period_id, FiscalPeriod.organization_id == ctx.organization.id
        )
    )
    if not period:
        raise NotFoundError("FiscalPeriod", period_id)
    period.status = "closed"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="finance.period.close",
        resource_type="fiscal_period",
        resource_id=period.id,
    )
    db.commit()
    db.refresh(period)
    return period


@router.get("/journals", response_model=list[JournalEntryOut])
def list_journals(
    status_filter: str | None = Query(default=None, alias="status"),
    ctx: AuthContext = Depends(require_permissions("finance.read")),
    db: Session = Depends(get_db),
) -> list[JournalEntryOut]:
    stmt = select(JournalEntry).where(JournalEntry.organization_id == ctx.organization.id)
    if status_filter:
        stmt = stmt.where(JournalEntry.status == status_filter)
    entries = db.scalars(stmt.order_by(JournalEntry.entry_date.desc(), JournalEntry.created_at.desc())).all()
    return [_serialize_journal(db, e) for e in entries]


@router.post("/journals", response_model=JournalEntryOut, status_code=status.HTTP_201_CREATED)
def create_journal(
    payload: JournalEntryCreate,
    ctx: AuthContext = Depends(require_permissions("finance.write")),
    db: Session = Depends(get_db),
) -> JournalEntryOut:
    entry = JournalEntry(
        organization_id=ctx.organization.id,
        journal_number=_next_journal_number(db, ctx.organization.id),
        entry_date=payload.entry_date,
        description=payload.description,
        reference_type=payload.reference_type,
        reference_id=payload.reference_id,
        status="draft",
    )
    db.add(entry)
    db.flush()
    for line in payload.lines:
        acct = db.scalar(
            select(Account).where(
                Account.id == line.account_id, Account.organization_id == ctx.organization.id
            )
        )
        if not acct:
            raise NotFoundError("Account", line.account_id)
        debit = to_money(line.debit)
        credit = to_money(line.credit)
        if debit > 0 and credit > 0:
            raise BusinessRuleError("A journal line cannot have both debit and credit values.")
        db.add(
            JournalLine(
                journal_entry_id=entry.id,
                account_id=acct.id,
                description=line.description,
                debit=debit,
                credit=credit,
                currency=line.currency.upper(),
            )
        )
    db.commit()
    db.refresh(entry)
    return _serialize_journal(db, entry)


@router.post("/journals/{journal_id}/post", response_model=JournalEntryOut)
def post_journal(
    journal_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("finance.post")),
    db: Session = Depends(get_db),
) -> JournalEntryOut:
    entry = db.scalar(
        select(JournalEntry).where(
            JournalEntry.id == journal_id, JournalEntry.organization_id == ctx.organization.id
        )
    )
    if not entry:
        raise NotFoundError("JournalEntry", journal_id)
    post_journal_entry(db, organization_id=ctx.organization.id, actor_id=ctx.user.id, entry=entry)
    db.commit()
    db.refresh(entry)
    return _serialize_journal(db, entry)


@router.post("/journals/{journal_id}/reverse", response_model=JournalEntryOut)
def reverse_journal(
    journal_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("finance.post")),
    db: Session = Depends(get_db),
) -> JournalEntryOut:
    original = db.scalar(
        select(JournalEntry).where(
            JournalEntry.id == journal_id, JournalEntry.organization_id == ctx.organization.id
        )
    )
    if not original:
        raise NotFoundError("JournalEntry", journal_id)
    if original.status != "posted":
        raise BusinessRuleError("Only posted journal entries can be reversed.")

    orig_lines = list(
        db.scalars(select(JournalLine).where(JournalLine.journal_entry_id == original.id)).all()
    )
    reversal = JournalEntry(
        organization_id=ctx.organization.id,
        journal_number=_next_journal_number(db, ctx.organization.id),
        entry_date=date.today(),
        description=f"Reversal of {original.journal_number}: {original.description}",
        reference_type="journal_reversal",
        reference_id=str(original.id),
        reversal_of_id=original.id,
        status="draft",
    )
    db.add(reversal)
    db.flush()
    for line in orig_lines:
        db.add(
            JournalLine(
                journal_entry_id=reversal.id,
                account_id=line.account_id,
                description=f"Reversal: {line.description or ''}".strip(),
                debit=line.credit,
                credit=line.debit,
                currency=line.currency,
            )
        )
    db.flush()
    post_journal_entry(db, organization_id=ctx.organization.id, actor_id=ctx.user.id, entry=reversal)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="finance.journal.reverse",
        resource_type="journal_entry",
        resource_id=original.id,
        metadata={"reversal_id": str(reversal.id)},
    )
    db.commit()
    db.refresh(reversal)
    return _serialize_journal(db, reversal)


def _compute_account_balances(db: Session, organization_id: uuid.UUID) -> list[dict]:
    accounts = list(
        db.scalars(
            select(Account)
            .where(Account.organization_id == organization_id)
            .order_by(Account.code)
        ).all()
    )
    rows = db.execute(
        select(JournalLine.account_id, JournalLine.debit, JournalLine.credit)
        .join(JournalEntry, JournalEntry.id == JournalLine.journal_entry_id)
        .where(
            JournalEntry.organization_id == organization_id,
            JournalEntry.status == "posted",
        )
    ).all()
    debits: dict[uuid.UUID, Decimal] = {}
    credits: dict[uuid.UUID, Decimal] = {}
    for acct_id, debit, credit in rows:
        debits[acct_id] = debits.get(acct_id, Decimal("0.0000")) + to_money(debit)
        credits[acct_id] = credits.get(acct_id, Decimal("0.0000")) + to_money(credit)

    result = []
    for acct in accounts:
        d = debits.get(acct.id, Decimal("0.0000"))
        c = credits.get(acct.id, Decimal("0.0000"))
        net = (d - c) if acct.account_type in ("asset", "expense") else (c - d)
        result.append(
            {
                "account_id": str(acct.id),
                "code": acct.code,
                "name": acct.name,
                "account_type": acct.account_type,
                "debit": str(d),
                "credit": str(c),
                "balance": str(net),
            }
        )
    return result


@router.get("/reports/trial-balance")
def trial_balance(
    ctx: AuthContext = Depends(require_permissions("finance.read")),
    db: Session = Depends(get_db),
) -> dict:
    balances = _compute_account_balances(db, ctx.organization.id)
    total_debit = sum((Decimal(b["debit"]) for b in balances), Decimal("0.0000"))
    total_credit = sum((Decimal(b["credit"]) for b in balances), Decimal("0.0000"))
    return {
        "currency": ctx.organization.base_currency,
        "accounts": balances,
        "total_debit": str(total_debit),
        "total_credit": str(total_credit),
        "is_balanced": total_debit == total_credit,
    }


@router.get("/reports/profit-and-loss")
def profit_and_loss(
    ctx: AuthContext = Depends(require_permissions("finance.read")),
    db: Session = Depends(get_db),
) -> dict:
    balances = _compute_account_balances(db, ctx.organization.id)
    revenues = [b for b in balances if b["account_type"] == "revenue"]
    expenses = [b for b in balances if b["account_type"] == "expense"]
    total_revenue = sum((Decimal(b["balance"]) for b in revenues), Decimal("0.0000"))
    total_expense = sum((Decimal(b["balance"]) for b in expenses), Decimal("0.0000"))
    return {
        "currency": ctx.organization.base_currency,
        "revenues": revenues,
        "expenses": expenses,
        "total_revenue": str(total_revenue),
        "total_expense": str(total_expense),
        "net_income": str(total_revenue - total_expense),
    }


@router.get("/reports/balance-sheet")
def balance_sheet(
    ctx: AuthContext = Depends(require_permissions("finance.read")),
    db: Session = Depends(get_db),
) -> dict:
    balances = _compute_account_balances(db, ctx.organization.id)
    assets = [b for b in balances if b["account_type"] == "asset"]
    liabilities = [b for b in balances if b["account_type"] == "liability"]
    equity = [b for b in balances if b["account_type"] == "equity"]
    total_assets = sum((Decimal(b["balance"]) for b in assets), Decimal("0.0000"))
    total_liabilities = sum((Decimal(b["balance"]) for b in liabilities), Decimal("0.0000"))
    total_equity = sum((Decimal(b["balance"]) for b in equity), Decimal("0.0000"))
    return {
        "currency": ctx.organization.base_currency,
        "assets": assets,
        "liabilities": liabilities,
        "equity": equity,
        "total_assets": str(total_assets),
        "total_liabilities": str(total_liabilities),
        "total_equity": str(total_equity),
    }
