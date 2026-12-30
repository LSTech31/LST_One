from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Boolean, Date, ForeignKey, Integer, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, TimestampMixin, new_uuid, to_money
from app.core.database import get_db
from app.core.errors import BusinessRuleError, NotFoundError
from app.core.validators import validate_currency_value
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions


class Project(Base, TimestampMixin):
    __tablename__ = "projects"
    __table_args__ = (UniqueConstraint("organization_id", "code", name="uq_project_org_code"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("customers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)
    budget_amount: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)


class Milestone(Base, TimestampMixin):
    __tablename__ = "project_milestones"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False)


class Task(Base, TimestampMixin):
    __tablename__ = "tasks"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="todo", nullable=False)
    priority: Mapped[str] = mapped_column(String(32), default="medium", nullable=False)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)


class Timesheet(Base, TimestampMixin):
    __tablename__ = "timesheets"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    project_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    work_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    hourly_rate: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    is_billable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    approval_status: Mapped[str] = mapped_column(String(32), default="submitted", nullable=False)


class ProjectCreate(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=200)
    customer_id: uuid.UUID | None = None
    description: str | None = None
    budget_amount: Decimal = Field(default=Decimal("0"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    start_date: date | None = None
    end_date: date | None = None

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class ProjectOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    customer_id: uuid.UUID | None
    owner_id: uuid.UUID | None
    code: str
    name: str
    description: str | None
    status: str
    budget_amount: Decimal
    currency: str
    start_date: date | None
    end_date: date | None


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    assignee_id: uuid.UUID | None = None
    priority: str = "medium"
    due_date: date | None = None


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    project_id: uuid.UUID
    assignee_id: uuid.UUID | None
    title: str
    description: str | None
    status: str
    priority: str
    due_date: date | None


class TimesheetCreate(BaseModel):
    project_id: uuid.UUID
    task_id: uuid.UUID | None = None
    work_date: date
    duration_minutes: int = Field(gt=0, le=1440)
    hourly_rate: Decimal = Field(default=Decimal("0"), ge=0)
    is_billable: bool = True
    notes: str | None = None


class TimesheetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    project_id: uuid.UUID
    task_id: uuid.UUID | None
    user_id: uuid.UUID
    work_date: date
    duration_minutes: int
    hourly_rate: Decimal
    is_billable: bool
    notes: str | None
    approval_status: str


router = APIRouter(prefix="/api/v1", tags=["Projects & Operations"])


@router.get("/projects", response_model=list[ProjectOut])
def list_projects(
    ctx: AuthContext = Depends(require_permissions("projects.read")),
    db: Session = Depends(get_db),
) -> list[Project]:
    return list(
        db.scalars(
            select(Project)
            .where(Project.organization_id == ctx.organization.id)
            .order_by(Project.created_at.desc())
        ).all()
    )


@router.post("/projects", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    ctx: AuthContext = Depends(require_permissions("projects.write")),
    db: Session = Depends(get_db),
) -> Project:
    if payload.start_date and payload.end_date and payload.end_date < payload.start_date:
        raise BusinessRuleError("Project end_date must be on or after start_date.")
    data = payload.model_dump()
    data["currency"] = data["currency"].upper()
    data["budget_amount"] = to_money(data["budget_amount"])
    project = Project(organization_id=ctx.organization.id, owner_id=ctx.user.id, **data)
    db.add(project)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="project.create",
        resource_type="project",
        resource_id=project.id,
    )
    db.commit()
    db.refresh(project)
    return project


@router.get("/projects/{project_id}/tasks", response_model=list[TaskOut])
def list_project_tasks(
    project_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("projects.read")),
    db: Session = Depends(get_db),
) -> list[Task]:
    return list(
        db.scalars(
            select(Task).where(
                Task.project_id == project_id, Task.organization_id == ctx.organization.id
            )
        ).all()
    )


@router.post("/projects/{project_id}/tasks", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def create_project_task(
    project_id: uuid.UUID,
    payload: TaskCreate,
    ctx: AuthContext = Depends(require_permissions("projects.write")),
    db: Session = Depends(get_db),
) -> Task:
    project = db.scalar(
        select(Project).where(
            Project.id == project_id, Project.organization_id == ctx.organization.id
        )
    )
    if not project:
        raise NotFoundError("Project", project_id)
    task = Task(organization_id=ctx.organization.id, project_id=project.id, **payload.model_dump())
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@router.patch("/tasks/{task_id}/status", response_model=TaskOut)
def update_task_status(
    task_id: uuid.UUID,
    new_status: str,
    ctx: AuthContext = Depends(require_permissions("projects.write")),
    db: Session = Depends(get_db),
) -> Task:
    task = db.scalar(
        select(Task).where(Task.id == task_id, Task.organization_id == ctx.organization.id)
    )
    if not task:
        raise NotFoundError("Task", task_id)
    task.status = new_status
    db.commit()
    db.refresh(task)
    return task


@router.get("/timesheets", response_model=list[TimesheetOut])
def list_timesheets(
    project_id: uuid.UUID | None = None,
    ctx: AuthContext = Depends(require_permissions("projects.read")),
    db: Session = Depends(get_db),
) -> list[Timesheet]:
    stmt = select(Timesheet).where(Timesheet.organization_id == ctx.organization.id)
    if project_id:
        stmt = stmt.where(Timesheet.project_id == project_id)
    return list(db.scalars(stmt.order_by(Timesheet.work_date.desc())).all())


@router.post("/timesheets", response_model=TimesheetOut, status_code=status.HTTP_201_CREATED)
def create_timesheet(
    payload: TimesheetCreate,
    ctx: AuthContext = Depends(require_permissions("timesheets.write")),
    db: Session = Depends(get_db),
) -> Timesheet:
    project = db.scalar(
        select(Project).where(
            Project.id == payload.project_id, Project.organization_id == ctx.organization.id
        )
    )
    if not project:
        raise NotFoundError("Project", payload.project_id)
    ts = Timesheet(
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        project_id=payload.project_id,
        task_id=payload.task_id,
        work_date=payload.work_date,
        duration_minutes=payload.duration_minutes,
        hourly_rate=to_money(payload.hourly_rate),
        is_billable=payload.is_billable,
        notes=payload.notes,
        approval_status="submitted",
    )
    db.add(ts)
    db.commit()
    db.refresh(ts)
    return ts


@router.post("/timesheets/{timesheet_id}/approve", response_model=TimesheetOut)
def approve_timesheet(
    timesheet_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("timesheets.approve")),
    db: Session = Depends(get_db),
) -> Timesheet:
    ts = db.scalar(
        select(Timesheet).where(
            Timesheet.id == timesheet_id, Timesheet.organization_id == ctx.organization.id
        )
    )
    if not ts:
        raise NotFoundError("Timesheet", timesheet_id)
    ts.approval_status = "approved"
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="timesheet.approve",
        resource_type="timesheet",
        resource_id=ts.id,
    )
    db.commit()
    db.refresh(ts)
    return ts


@router.get("/projects/{project_id}/profitability")
def project_profitability(
    project_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("projects.read")),
    db: Session = Depends(get_db),
) -> dict:
    from app.modules.expenses import Expense
    from app.modules.invoicing import Invoice

    project = db.scalar(
        select(Project).where(
            Project.id == project_id, Project.organization_id == ctx.organization.id
        )
    )
    if not project:
        raise NotFoundError("Project", project_id)

    timesheets = db.scalars(
        select(Timesheet).where(
            Timesheet.project_id == project.id, Timesheet.approval_status == "approved"
        )
    ).all()
    labor_cost = sum(
        (
            to_money(ts.hourly_rate) * Decimal(ts.duration_minutes) / Decimal("60")
            for ts in timesheets
        ),
        Decimal("0.0000"),
    )
    total_hours = sum((Decimal(ts.duration_minutes) / Decimal("60") for ts in timesheets), Decimal("0"))

    expenses = db.scalars(
        select(Expense).where(
            Expense.project_id == project.id, Expense.status.in_(["approved", "reimbursed"])
        )
    ).all()
    expense_cost = sum((to_money(e.amount) for e in expenses), Decimal("0.0000"))

    invoices = db.scalars(
        select(Invoice).where(
            Invoice.project_id == project.id, Invoice.status.in_(["issued", "partially_paid", "paid"])
        )
    ).all()
    billed_revenue = sum((to_money(i.total_amount) for i in invoices), Decimal("0.0000"))

    total_cost = to_money(labor_cost) + expense_cost
    margin = billed_revenue - total_cost
    return {
        "project_id": str(project.id),
        "project_name": project.name,
        "currency": project.currency,
        "budget_amount": str(project.budget_amount),
        "billed_revenue": str(billed_revenue),
        "approved_hours": str(round(total_hours, 2)),
        "labor_cost": str(to_money(labor_cost)),
        "expense_cost": str(expense_cost),
        "total_cost": str(total_cost),
        "gross_margin": str(margin),
    }
