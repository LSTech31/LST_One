from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, String, Text, UniqueConstraint, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, MoneyType, TimestampMixin, new_uuid, to_money, utcnow
from app.core.database import get_db
from app.core.errors import ForbiddenError, NotFoundError
from app.modules.webhooks import emit_event
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, require_permissions
from app.platform.models import User

DEFAULT_STAGES: list[tuple[str, str, int, bool]] = [
    ("backlog", "Backlog", 1, False),
    ("todo", "ToDo", 2, False),
    ("need_fix", "Need Fix", 3, False),
    ("on_progress", "On Progress", 4, False),
    ("code_review", "Code Review", 5, False),
    ("ready_for_qa", "Ready For QA", 6, False),
    ("in_qa", "In QA", 7, False),
    ("ready_to_deploy", "Ready to Deploy", 8, False),
    ("done", "Done", 9, True),
    ("cancel", "Cancel", 10, False),
]

DEFAULT_TAGS: list[tuple[str, str]] = [
    ("configuration", "#007b91"),
    ("deployment", "#7c3aed"),
    ("bugfix", "#dc2626"),
    ("feature", "#16a34a"),
    ("devops-internship", "#0284c7"),
]


class KanbanStage(Base, TimestampMixin):
    __tablename__ = "kanban_stages"
    __table_args__ = (UniqueConstraint("organization_id", "key", name="uq_kanban_stage_org_key"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    key: Mapped[str] = mapped_column(String(64), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    position: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_done: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class KanbanTag(Base, TimestampMixin):
    __tablename__ = "kanban_tags"
    __table_args__ = (UniqueConstraint("organization_id", "name", name="uq_kanban_tag_org_name"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    color: Mapped[str] = mapped_column(String(16), default="#007b91", nullable=False)


class KanbanTicket(Base, TimestampMixin):
    __tablename__ = "kanban_tickets"
    __table_args__ = (UniqueConstraint("organization_id", "ticket_code", name="uq_kanban_ticket_code"),)

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ticket_code: Mapped[str] = mapped_column(String(32), nullable=False)
    subject: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    stage_key: Mapped[str] = mapped_column(String(64), default="backlog", nullable=False, index=True)
    priority: Mapped[str] = mapped_column(String(48), default="3. Normal (Sedang)", nullable=False)
    manhours: Mapped[Decimal] = mapped_column(MoneyType, default=Decimal("1.0000"), nullable=False)
    client_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    product_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    project_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    division: Mapped[str | None] = mapped_column(String(100), nullable=True)
    sprint: Mapped[str | None] = mapped_column(String(100), nullable=True)
    repeat_rule: Mapped[str] = mapped_column(String(64), default="Does not repeat", nullable=False)
    labels: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    attachment_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    due_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    done_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reported_by_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )


class KanbanComment(Base):
    __tablename__ = "kanban_comments"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ticket_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("kanban_tickets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_id: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    comment_type: Mapped[str] = mapped_column(String(32), default="note", nullable=False)  # message | note
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


def ensure_default_kanban_config(db: Session, org_id: uuid.UUID) -> None:
    existing_stages = db.scalars(
        select(KanbanStage.key).where(KanbanStage.organization_id == org_id)
    ).all()
    if not existing_stages:
        for key, name, pos, is_done in DEFAULT_STAGES:
            db.add(KanbanStage(organization_id=org_id, key=key, name=name, position=pos, is_done=is_done))
    existing_tags = db.scalars(
        select(KanbanTag.name).where(KanbanTag.organization_id == org_id)
    ).all()
    if not existing_tags:
        for name, color in DEFAULT_TAGS:
            db.add(KanbanTag(organization_id=org_id, name=name, color=color))
    db.flush()


class StageCreate(BaseModel):
    key: str = Field(min_length=2, max_length=64)
    name: str = Field(min_length=2, max_length=100)
    position: int = Field(default=50, ge=1)
    is_done: bool = False


class StageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    key: str
    name: str
    position: int
    is_done: bool


class TagCreate(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    color: str = Field(default="#007b91", max_length=16)


class TagOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    name: str
    color: str


class TicketCreate(BaseModel):
    subject: str = Field(min_length=2, max_length=240)
    description: str | None = None
    stage_key: str = "backlog"
    priority: str = "3. Normal (Sedang)"
    manhours: Decimal = Field(default=Decimal("1"), ge=0)
    client_name: str | None = None
    product_name: str | None = None
    project_name: str | None = None
    division: str | None = None
    sprint: str | None = None
    repeat_rule: str = "Does not repeat"
    labels: list[str] = Field(default_factory=list)
    attachment_url: str | None = None
    start_date: date | None = None
    due_date: date | None = None
    assignee_id: uuid.UUID | None = None


class TicketUpdate(BaseModel):
    subject: str | None = None
    description: str | None = None
    stage_key: str | None = None
    priority: str | None = None
    manhours: Decimal | None = Field(default=None, ge=0)
    client_name: str | None = None
    product_name: str | None = None
    project_name: str | None = None
    division: str | None = None
    sprint: str | None = None
    repeat_rule: str | None = None
    labels: list[str] | None = None
    attachment_url: str | None = None
    start_date: date | None = None
    due_date: date | None = None
    assignee_id: uuid.UUID | None = None


class CommentCreate(BaseModel):
    comment_type: str = Field(default="note", pattern="^(message|note)$")
    body: str = Field(min_length=1)


router = APIRouter(prefix="/api/v1/kanban", tags=["Kanban & Tickets"])


def _serialize_ticket(db: Session, t: KanbanTicket, users_map: dict[uuid.UUID, str]) -> dict:
    return {
        "id": str(t.id),
        "ticket_code": t.ticket_code,
        "subject": t.subject,
        "description": t.description,
        "stage_key": t.stage_key,
        "priority": t.priority,
        "manhours": str(t.manhours),
        "client_name": t.client_name,
        "product_name": t.product_name,
        "project_name": t.project_name,
        "division": t.division,
        "sprint": t.sprint,
        "repeat_rule": t.repeat_rule,
        "labels": list(t.labels or []),
        "attachment_url": t.attachment_url,
        "start_date": t.start_date.isoformat() if t.start_date else None,
        "due_date": t.due_date.isoformat() if t.due_date else None,
        "done_date": t.done_date.isoformat() if t.done_date else None,
        "reported_by_id": str(t.reported_by_id) if t.reported_by_id else None,
        "reported_by_name": users_map.get(t.reported_by_id) if t.reported_by_id else None,
        "assignee_id": str(t.assignee_id) if t.assignee_id else None,
        "assignee_name": users_map.get(t.assignee_id) if t.assignee_id else None,
        "created_at": t.created_at.isoformat(),
    }


@router.get("/config")
def get_kanban_config(
    ctx: AuthContext = Depends(require_permissions("kanban.read")),
    db: Session = Depends(get_db),
) -> dict:
    ensure_default_kanban_config(db, ctx.organization.id)
    db.commit()
    stages = list(
        db.scalars(
            select(KanbanStage)
            .where(KanbanStage.organization_id == ctx.organization.id)
            .order_by(KanbanStage.position, KanbanStage.name)
        ).all()
    )
    tags = list(
        db.scalars(
            select(KanbanTag)
            .where(KanbanTag.organization_id == ctx.organization.id)
            .order_by(KanbanTag.name)
        ).all()
    )
    return {
        "stages": [StageOut.model_validate(s).model_dump() for s in stages],
        "tags": [TagOut.model_validate(tg).model_dump() for tg in tags],
    }


@router.post("/stages", response_model=StageOut, status_code=status.HTTP_201_CREATED)
def create_stage(
    payload: StageCreate,
    ctx: AuthContext = Depends(require_permissions("kanban.configure")),
    db: Session = Depends(get_db),
) -> KanbanStage:
    st = KanbanStage(
        organization_id=ctx.organization.id,
        key=payload.key.strip().lower().replace(" ", "_"),
        name=payload.name.strip(),
        position=payload.position,
        is_done=payload.is_done,
    )
    db.add(st)
    db.commit()
    db.refresh(st)
    return st


@router.delete("/stages/{stage_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_stage(
    stage_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("kanban.configure")),
    db: Session = Depends(get_db),
) -> None:
    st = db.scalar(
        select(KanbanStage).where(
            KanbanStage.id == stage_id, KanbanStage.organization_id == ctx.organization.id
        )
    )
    if not st:
        raise NotFoundError("KanbanStage", stage_id)
    db.delete(st)
    db.commit()


@router.post("/tags", response_model=TagOut, status_code=status.HTTP_201_CREATED)
def create_tag(
    payload: TagCreate,
    ctx: AuthContext = Depends(require_permissions("kanban.configure")),
    db: Session = Depends(get_db),
) -> KanbanTag:
    tg = KanbanTag(
        organization_id=ctx.organization.id,
        name=payload.name.strip().lower(),
        color=payload.color.strip(),
    )
    db.add(tg)
    db.commit()
    db.refresh(tg)
    return tg


@router.delete("/tags/{tag_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tag(
    tag_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("kanban.configure")),
    db: Session = Depends(get_db),
) -> None:
    tg = db.scalar(
        select(KanbanTag).where(
            KanbanTag.id == tag_id, KanbanTag.organization_id == ctx.organization.id
        )
    )
    if not tg:
        raise NotFoundError("KanbanTag", tag_id)
    db.delete(tg)
    db.commit()


@router.get("/tickets")
def list_tickets(
    assigned_to_me: bool = Query(default=False),
    search: str | None = Query(default=None),
    division: str | None = Query(default=None),
    ctx: AuthContext = Depends(require_permissions("kanban.read")),
    db: Session = Depends(get_db),
) -> list[dict]:
    ensure_default_kanban_config(db, ctx.organization.id)
    stmt = select(KanbanTicket).where(KanbanTicket.organization_id == ctx.organization.id)

    # Users without kanban.manage only see tickets assigned to or reported by them
    if "kanban.manage" not in ctx.permissions or assigned_to_me:
        stmt = stmt.where(
            (KanbanTicket.assignee_id == ctx.user.id) | (KanbanTicket.reported_by_id == ctx.user.id)
        )
    if division:
        stmt = stmt.where(KanbanTicket.division == division)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            KanbanTicket.subject.ilike(pattern) | KanbanTicket.ticket_code.ilike(pattern)
        )

    tickets = db.scalars(stmt.order_by(KanbanTicket.created_at.desc())).all()
    users_map = {u.id: u.full_name for u in db.scalars(select(User)).all()}
    return [_serialize_ticket(db, t, users_map) for t in tickets]


@router.post("/tickets", status_code=status.HTTP_201_CREATED)
def create_ticket(
    payload: TicketCreate,
    ctx: AuthContext = Depends(require_permissions("kanban.create")),
    db: Session = Depends(get_db),
) -> dict:
    ensure_default_kanban_config(db, ctx.organization.id)
    count = len(
        db.scalars(select(KanbanTicket.id).where(KanbanTicket.organization_id == ctx.organization.id)).all()
    )
    code = f"TK-{count + 1:05d}"
    t = KanbanTicket(
        organization_id=ctx.organization.id,
        ticket_code=code,
        subject=payload.subject.strip(),
        description=payload.description,
        stage_key=payload.stage_key,
        priority=payload.priority,
        manhours=to_money(payload.manhours),
        client_name=payload.client_name,
        product_name=payload.product_name,
        project_name=payload.project_name,
        division=payload.division,
        sprint=payload.sprint,
        repeat_rule=payload.repeat_rule,
        labels=payload.labels,
        attachment_url=payload.attachment_url,
        start_date=payload.start_date,
        due_date=payload.due_date,
        reported_by_id=ctx.user.id,
        assignee_id=payload.assignee_id or ctx.user.id,
    )
    db.add(t)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="kanban.ticket.create",
        resource_type="kanban_ticket",
        resource_id=t.id,
        metadata={"ticket_code": code},
    )
    emit_event(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        event_type="kanban.ticket.created",
        title=f"Tiket Baru: {code}",
        message=t.subject,
        category="kanban",
        data={"ticket_code": code, "stage": t.stage_key},
    )
    db.commit()
    db.refresh(t)
    users_map = {u.id: u.full_name for u in db.scalars(select(User)).all()}
    return _serialize_ticket(db, t, users_map)


@router.patch("/tickets/{ticket_id}")
def update_ticket(
    ticket_id: uuid.UUID,
    payload: TicketUpdate,
    ctx: AuthContext = Depends(require_permissions("kanban.read")),
    db: Session = Depends(get_db),
) -> dict:
    t = db.scalar(
        select(KanbanTicket).where(
            KanbanTicket.id == ticket_id, KanbanTicket.organization_id == ctx.organization.id
        )
    )
    if not t:
        raise NotFoundError("KanbanTicket", ticket_id)

    can_manage = "kanban.manage" in ctx.permissions
    is_owner_of_ticket = t.assignee_id == ctx.user.id or t.reported_by_id == ctx.user.id
    if not can_manage and not is_owner_of_ticket:
        raise ForbiddenError("Anda hanya dapat mengubah tiket yang ditugaskan kepada Anda.")

    data = payload.model_dump(exclude_unset=True)
    if "assignee_id" in data and not can_manage:
        raise ForbiddenError("Hanya pengguna dengan izin kanban.manage yang dapat meng-assign ulang tiket.")
    if "manhours" in data and data["manhours"] is not None:
        data["manhours"] = to_money(data["manhours"])
    if "stage_key" in data and data["stage_key"] == "done" and t.done_date is None:
        t.done_date = utcnow()
    for k, v in data.items():
        setattr(t, k, v)
    db.commit()
    db.refresh(t)
    users_map = {u.id: u.full_name for u in db.scalars(select(User)).all()}
    return _serialize_ticket(db, t, users_map)


@router.get("/tickets/{ticket_id}/comments")
def list_comments(
    ticket_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("kanban.read")),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = db.scalars(
        select(KanbanComment)
        .where(
            KanbanComment.ticket_id == ticket_id,
            KanbanComment.organization_id == ctx.organization.id,
        )
        .order_by(KanbanComment.created_at.desc())
    ).all()
    users_map = {u.id: u.full_name for u in db.scalars(select(User)).all()}
    return [
        {
            "id": str(c.id),
            "author_name": users_map.get(c.author_id) if c.author_id else "System",
            "comment_type": c.comment_type,
            "body": c.body,
            "created_at": c.created_at.isoformat(),
        }
        for c in rows
    ]


@router.post("/tickets/{ticket_id}/comments", status_code=status.HTTP_201_CREATED)
def create_comment(
    ticket_id: uuid.UUID,
    payload: CommentCreate,
    ctx: AuthContext = Depends(require_permissions("kanban.read")),
    db: Session = Depends(get_db),
) -> dict:
    t = db.scalar(
        select(KanbanTicket).where(
            KanbanTicket.id == ticket_id, KanbanTicket.organization_id == ctx.organization.id
        )
    )
    if not t:
        raise NotFoundError("KanbanTicket", ticket_id)
    c = KanbanComment(
        organization_id=ctx.organization.id,
        ticket_id=t.id,
        author_id=ctx.user.id,
        comment_type=payload.comment_type,
        body=payload.body.strip(),
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return {
        "id": str(c.id),
        "author_name": ctx.user.full_name,
        "comment_type": c.comment_type,
        "body": c.body,
        "created_at": c.created_at.isoformat(),
    }
