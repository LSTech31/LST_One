from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Date, ForeignKey, Integer, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, TimestampMixin, new_uuid, to_money
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.core.validators import validate_currency_value, validate_email_value
from app.modules.customers import Customer
from app.modules.projects import Project
from app.modules.webhooks import emit_event
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class Lead(Base, TimestampMixin):
    __tablename__ = "crm_leads"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    company: Mapped[str | None] = mapped_column(String(200), nullable=True)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    source: Mapped[str | None] = mapped_column(String(80), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="new", nullable=False)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class Opportunity(Base, TimestampMixin):
    __tablename__ = "crm_opportunities"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("customers.id", ondelete="SET NULL"), nullable=True
    )
    lead_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("crm_leads.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    stage: Mapped[str] = mapped_column(String(40), default="qualification", nullable=False)
    expected_value: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    probability: Mapped[int] = mapped_column(Integer, default=20, nullable=False)
    expected_close_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class Quotation(Base, TimestampMixin):
    __tablename__ = "crm_quotations"
    __table_args__ = (UniqueConstraint("organization_id", "number", name="uq_quote_org_number"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    opportunity_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("crm_opportunities.id", ondelete="SET NULL"), nullable=True
    )
    customer_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("customers.id", ondelete="RESTRICT"), nullable=False
    )
    number: Mapped[str] = mapped_column(String(64), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    valid_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)
    converted_project_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="SET NULL"), nullable=True
    )


class SupportTicket(Base, TimestampMixin):
    __tablename__ = "crm_support_tickets"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("customers.id", ondelete="SET NULL"), nullable=True
    )
    subject: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    priority: Mapped[str] = mapped_column(String(32), default="medium", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False)


class LeadCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    company: str | None = None
    email: str | None = None
    phone: str | None = None
    source: str | None = None

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str | None) -> str | None:
        return validate_email_value(v, required=False)


class LeadOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    company: str | None
    email: str | None
    phone: str | None
    source: str | None
    status: str


class OpportunityCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    customer_id: uuid.UUID | None = None
    lead_id: uuid.UUID | None = None
    stage: str = "qualification"
    expected_value: Decimal = Field(default=Decimal("0"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    probability: int = Field(default=20, ge=0, le=100)
    expected_close_date: date | None = None

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class OpportunityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    title: str
    customer_id: uuid.UUID | None
    lead_id: uuid.UUID | None
    stage: str
    expected_value: Decimal
    currency: str
    probability: int
    expected_close_date: date | None


class QuotationCreate(BaseModel):
    customer_id: uuid.UUID
    opportunity_id: uuid.UUID | None = None
    total_amount: Decimal = Field(gt=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    valid_until: date | None = None

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class QuotationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    number: str
    customer_id: uuid.UUID
    opportunity_id: uuid.UUID | None
    total_amount: Decimal
    currency: str
    valid_until: date | None
    status: str
    converted_project_id: uuid.UUID | None


class TicketCreate(BaseModel):
    customer_id: uuid.UUID | None = None
    subject: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1)
    priority: str = "medium"


class TicketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    customer_id: uuid.UUID | None
    subject: str
    description: str
    priority: str
    status: str


router = APIRouter(prefix="/api/v1/crm", tags=["CRM"])


@router.get("/leads", response_model=list[LeadOut])
def list_leads(
    ctx: AuthContext = Depends(require_permissions("crm.read")),
    db: Session = Depends(get_db),
) -> list[Lead]:
    return list(
        db.scalars(
            select(Lead)
            .where(Lead.organization_id == ctx.organization.id)
            .order_by(Lead.created_at.desc())
        ).all()
    )


@router.post("/leads", response_model=LeadOut, status_code=status.HTTP_201_CREATED)
def create_lead(
    payload: LeadCreate,
    ctx: AuthContext = Depends(require_permissions("crm.write")),
    db: Session = Depends(get_db),
) -> Lead:
    lead = Lead(organization_id=ctx.organization.id, owner_id=ctx.user.id, **payload.model_dump())
    db.add(lead)
    db.commit()
    db.refresh(lead)
    return lead


@router.post("/leads/{lead_id}/convert")
def convert_lead_to_customer(
    lead_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("crm.write")),
    db: Session = Depends(get_db),
) -> dict:
    lead = db.scalar(
        select(Lead).where(Lead.id == lead_id, Lead.organization_id == ctx.organization.id)
    )
    if not lead:
        raise NotFoundError("Lead", lead_id)
    count = len(
        db.scalars(select(Customer.id).where(Customer.organization_id == ctx.organization.id)).all()
    )
    customer = Customer(
        organization_id=ctx.organization.id,
        code=f"CUST-{count + 1:05d}",
        name=lead.company or lead.name,
        email=lead.email,
        phone=lead.phone,
        currency=ctx.organization.base_currency,
    )
    db.add(customer)
    db.flush()
    lead.status = "converted"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="crm.lead.convert",
        resource_type="lead",
        resource_id=lead.id,
        metadata={"customer_id": str(customer.id)},
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="crm.lead.converted",
        title=f"Lead Dikonversi: {customer.name}",
        message=f"Lead '{lead.name}' sekarang menjadi Pelanggan resmi ({customer.code}).",
        category="crm",
        data={"lead_id": str(lead.id), "customer_id": str(customer.id)},
    )
    db.commit()
    return {"lead_id": str(lead.id), "customer_id": str(customer.id)}


@router.get("/opportunities", response_model=list[OpportunityOut])
def list_opportunities(
    ctx: AuthContext = Depends(require_permissions("crm.read")),
    db: Session = Depends(get_db),
) -> list[Opportunity]:
    return list(
        db.scalars(
            select(Opportunity)
            .where(Opportunity.organization_id == ctx.organization.id)
            .order_by(Opportunity.created_at.desc())
        ).all()
    )


@router.post("/opportunities", response_model=OpportunityOut, status_code=status.HTTP_201_CREATED)
def create_opportunity(
    payload: OpportunityCreate,
    ctx: AuthContext = Depends(require_permissions("crm.write")),
    db: Session = Depends(get_db),
) -> Opportunity:
    data = payload.model_dump()
    data["expected_value"] = to_money(data["expected_value"])
    data["currency"] = data["currency"].upper()
    opp = Opportunity(organization_id=ctx.organization.id, owner_id=ctx.user.id, **data)
    db.add(opp)
    db.commit()
    db.refresh(opp)
    return opp


@router.get("/quotations", response_model=list[QuotationOut])
def list_quotations(
    ctx: AuthContext = Depends(require_permissions("crm.read")),
    db: Session = Depends(get_db),
) -> list[Quotation]:
    return list(
        db.scalars(
            select(Quotation)
            .where(Quotation.organization_id == ctx.organization.id)
            .order_by(Quotation.created_at.desc())
        ).all()
    )


@router.post("/quotations", response_model=QuotationOut, status_code=status.HTTP_201_CREATED)
def create_quotation(
    payload: QuotationCreate,
    ctx: AuthContext = Depends(require_permissions("crm.write")),
    db: Session = Depends(get_db),
) -> Quotation:
    count = len(
        db.scalars(select(Quotation.id).where(Quotation.organization_id == ctx.organization.id)).all()
    )
    q = Quotation(
        organization_id=ctx.organization.id,
        number=f"QT-{date.today().year}-{count + 1:05d}",
        customer_id=payload.customer_id,
        opportunity_id=payload.opportunity_id,
        total_amount=to_money(payload.total_amount),
        currency=payload.currency.upper(),
        valid_until=payload.valid_until,
        status="draft",
    )
    db.add(q)
    db.commit()
    db.refresh(q)
    return q


@router.post("/quotations/{quotation_id}/accept", response_model=QuotationOut)
def accept_quotation_create_project(
    quotation_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("crm.write")),
    db: Session = Depends(get_db),
) -> Quotation:
    q = db.scalar(
        select(Quotation).where(
            Quotation.id == quotation_id, Quotation.organization_id == ctx.organization.id
        )
    )
    if not q:
        raise NotFoundError("Quotation", quotation_id)
    count = len(
        db.scalars(select(Project.id).where(Project.organization_id == ctx.organization.id)).all()
    )
    project = Project(
        organization_id=ctx.organization.id,
        customer_id=q.customer_id,
        owner_id=ctx.user.id,
        code=f"PRJ-{count + 1:04d}",
        name=f"Delivery for {q.number}",
        budget_amount=q.total_amount,
        currency=q.currency,
        status="active",
    )
    db.add(project)
    db.flush()
    q.status = "accepted"
    q.converted_project_id = project.id
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="crm.quotation.accept",
        resource_type="quotation",
        resource_id=q.id,
        metadata={"project_id": str(project.id)},
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="crm.quotation.accepted",
        title=f"Penawaran Diterima: {q.number}",
        message=f"Proyek {project.code} otomatis dibuat dengan anggaran {q.currency} {q.total_amount}.",
        category="crm",
        data={"quotation_id": str(q.id), "project_id": str(project.id)},
    )
    db.commit()
    db.refresh(q)
    return q


@router.get("/tickets", response_model=list[TicketOut])
def list_tickets(
    ctx: AuthContext = Depends(require_permissions("crm.read")),
    db: Session = Depends(get_db),
) -> list[SupportTicket]:
    return list(
        db.scalars(
            select(SupportTicket)
            .where(SupportTicket.organization_id == ctx.organization.id)
            .order_by(SupportTicket.created_at.desc())
        ).all()
    )


@router.post("/tickets", response_model=TicketOut, status_code=status.HTTP_201_CREATED)
def create_ticket(
    payload: TicketCreate,
    ctx: AuthContext = Depends(require_permissions("crm.write")),
    db: Session = Depends(get_db),
) -> SupportTicket:
    ticket = SupportTicket(organization_id=ctx.organization.id, **payload.model_dump())
    db.add(ticket)
    db.commit()
    db.refresh(ticket)
    return ticket
