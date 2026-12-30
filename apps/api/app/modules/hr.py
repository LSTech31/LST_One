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
from app.core.validators import validate_currency_value, validate_email_value
from app.platform.audit import record_audit
from app.modules.webhooks import emit_event
from app.platform.deps import AuthContext, require_permissions


class Employee(Base, TimestampMixin):
    __tablename__ = "employees"
    __table_args__ = (UniqueConstraint("organization_id", "employee_code", name="uq_emp_org_code"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    department_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("departments.id", ondelete="SET NULL"), nullable=True
    )
    branch_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("branches.id", ondelete="SET NULL"), nullable=True
    )
    employee_code: Mapped[str] = mapped_column(String(40), nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    job_title: Mapped[str] = mapped_column(String(120), nullable=False)
    hire_date: Mapped[date] = mapped_column(Date, nullable=False)
    base_salary: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="USD", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)


class AttendanceRecord(Base, TimestampMixin):
    __tablename__ = "attendance_records"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    work_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    clock_in: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    clock_out: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="present", nullable=False)


class LeaveRequest(Base, TimestampMixin):
    __tablename__ = "leave_requests"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    leave_type: Mapped[str] = mapped_column(String(64), default="annual", nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    approver_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class PerformanceReview(Base, TimestampMixin):
    __tablename__ = "performance_reviews"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    employee_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True
    )
    review_period: Mapped[str] = mapped_column(String(64), nullable=False)
    rating: Mapped[int] = mapped_column(Integer, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class EmployeeCreate(BaseModel):
    employee_code: str = Field(min_length=1, max_length=40)
    full_name: str = Field(min_length=2, max_length=200)
    email: str = Field(min_length=5, max_length=255)
    job_title: str = Field(min_length=1, max_length=120)
    hire_date: date
    department_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None
    base_salary: Decimal = Field(default=Decimal("0"), ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)

    @field_validator("email")
    @classmethod
    def _val_email(cls, v: str) -> str:
        return validate_email_value(v, required=True) or ""

    @field_validator("currency")
    @classmethod
    def _val_currency(cls, v: str) -> str:
        return validate_currency_value(v, required=True) or "USD"


class EmployeeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    employee_code: str
    full_name: str
    email: str
    job_title: str
    hire_date: date
    department_id: uuid.UUID | None
    branch_id: uuid.UUID | None
    base_salary: Decimal
    currency: str
    status: str


class AttendanceCreate(BaseModel):
    employee_id: uuid.UUID
    work_date: date
    status: str = "present"


class LeaveCreate(BaseModel):
    employee_id: uuid.UUID
    leave_type: str = "annual"
    start_date: date
    end_date: date
    reason: str | None = None


class LeaveOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    employee_id: uuid.UUID
    leave_type: str
    start_date: date
    end_date: date
    reason: str | None
    status: str


class ReviewCreate(BaseModel):
    employee_id: uuid.UUID
    review_period: str = Field(min_length=1, max_length=64)
    rating: int = Field(ge=1, le=5)
    summary: str = Field(min_length=1)


router = APIRouter(prefix="/api/v1/hr", tags=["Human Resources"])


@router.get("/employees", response_model=list[EmployeeOut])
def list_employees(
    ctx: AuthContext = Depends(require_permissions("hr.read")),
    db: Session = Depends(get_db),
) -> list[Employee]:
    return list(
        db.scalars(
            select(Employee)
            .where(Employee.organization_id == ctx.organization.id)
            .order_by(Employee.full_name)
        ).all()
    )


@router.post("/employees", response_model=EmployeeOut, status_code=status.HTTP_201_CREATED)
def create_employee(
    payload: EmployeeCreate,
    ctx: AuthContext = Depends(require_permissions("hr.write")),
    db: Session = Depends(get_db),
) -> Employee:
    emp = Employee(
        organization_id=ctx.organization.id,
        employee_code=payload.employee_code.strip(),
        full_name=payload.full_name.strip(),
        email=payload.email.strip().lower(),
        job_title=payload.job_title.strip(),
        hire_date=payload.hire_date,
        department_id=payload.department_id,
        branch_id=payload.branch_id,
        base_salary=to_money(payload.base_salary),
        currency=payload.currency.upper(),
    )
    db.add(emp)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="hr.employee.create",
        resource_type="employee",
        resource_id=emp.id,
    )
    db.commit()
    db.refresh(emp)
    return emp


@router.post("/attendance", status_code=status.HTTP_201_CREATED)
def record_attendance(
    payload: AttendanceCreate,
    ctx: AuthContext = Depends(require_permissions("hr.write")),
    db: Session = Depends(get_db),
) -> dict:
    rec = AttendanceRecord(
        organization_id=ctx.organization.id,
        employee_id=payload.employee_id,
        work_date=payload.work_date,
        status=payload.status,
    )
    db.add(rec)
    db.commit()
    return {"id": str(rec.id), "employee_id": str(rec.employee_id), "work_date": str(rec.work_date), "status": rec.status}


@router.get("/leave-requests", response_model=list[LeaveOut])
def list_leaves(
    ctx: AuthContext = Depends(require_permissions("hr.read")),
    db: Session = Depends(get_db),
) -> list[LeaveRequest]:
    return list(
        db.scalars(
            select(LeaveRequest)
            .where(LeaveRequest.organization_id == ctx.organization.id)
            .order_by(LeaveRequest.start_date.desc())
        ).all()
    )


@router.post("/leave-requests", response_model=LeaveOut, status_code=status.HTTP_201_CREATED)
def create_leave(
    payload: LeaveCreate,
    ctx: AuthContext = Depends(require_permissions("hr.read")),
    db: Session = Depends(get_db),
) -> LeaveRequest:
    if payload.end_date < payload.start_date:
        raise BusinessRuleError("Leave end_date must be on or after start_date.")
    lr = LeaveRequest(
        organization_id=ctx.organization.id,
        employee_id=payload.employee_id,
        leave_type=payload.leave_type,
        start_date=payload.start_date,
        end_date=payload.end_date,
        reason=payload.reason,
        status="pending",
    )
    db.add(lr)
    db.commit()
    db.refresh(lr)
    return lr


@router.post("/leave-requests/{leave_id}/approve", response_model=LeaveOut)
def approve_leave(
    leave_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("hr.approve")),
    db: Session = Depends(get_db),
) -> LeaveRequest:
    lr = db.scalar(
        select(LeaveRequest).where(
            LeaveRequest.id == leave_id, LeaveRequest.organization_id == ctx.organization.id
        )
    )
    if not lr:
        raise NotFoundError("LeaveRequest", leave_id)
    lr.status = "approved"
    lr.approver_id = ctx.user.id
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="hr.leave.approve",
        resource_type="leave_request",
        resource_id=lr.id,
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="hr.leave.approved",
        title=f"Cuti Disetujui ({lr.leave_type})",
        message=f"Periode cuti {lr.start_date} s/d {lr.end_date} telah disetujui.",
        category="hr",
        data={"leave_id": str(lr.id), "start_date": str(lr.start_date), "end_date": str(lr.end_date)},
    )
    db.commit()
    db.refresh(lr)
    return lr


@router.post("/reviews", status_code=status.HTTP_201_CREATED)
def create_review(
    payload: ReviewCreate,
    ctx: AuthContext = Depends(require_permissions("hr.write")),
    db: Session = Depends(get_db),
) -> dict:
    review = PerformanceReview(
        organization_id=ctx.organization.id,
        employee_id=payload.employee_id,
        review_period=payload.review_period,
        rating=payload.rating,
        summary=payload.summary,
        reviewer_id=ctx.user.id,
    )
    db.add(review)
    db.commit()
    return {
        "id": str(review.id),
        "employee_id": str(review.employee_id),
        "review_period": review.review_period,
        "rating": review.rating,
    }
