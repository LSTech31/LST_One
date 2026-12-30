from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from datetime import datetime
from typing import Any

import httpx
from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, Text, select
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.core.base import Base, GUID, TimestampMixin, new_uuid, utcnow
from app.core.database import get_db
from app.core.errors import NotFoundError
from app.platform.audit import notify_user, record_audit
from app.platform.deps import AuthContext, require_permissions

WEBHOOK_PROVIDERS = (
    "generic",
    "slack",
    "discord",
    "teams",
    "telegram",
    "whatsapp",
    "email",
)

SUPPORTED_EVENTS = (
    "invoice.issued",
    "invoice.paid",
    "expense.approved",
    "expense.reimbursed",
    "procurement.po.approved",
    "procurement.grn.received",
    "hr.leave.approved",
    "crm.lead.converted",
    "crm.quotation.accepted",
    "system.test",
)


class WebhookEndpoint(Base, TimestampMixin):
    __tablename__ = "webhook_endpoints"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    provider: Mapped[str] = mapped_column(String(40), default="generic", nullable=False)
    url: Mapped[str] = mapped_column(String(600), nullable=False)
    secret: Mapped[str | None] = mapped_column(String(255), nullable=True)
    events: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        GUID(), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class WebhookDelivery(Base):
    __tablename__ = "webhook_deliveries"

    id: Mapped[uuid.UUID] = mapped_column(GUID(), primary_key=True, default=new_uuid)
    organization_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    endpoint_id: Mapped[uuid.UUID] = mapped_column(
        GUID(), ForeignKey("webhook_endpoints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    payload_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    http_status: Mapped[int | None] = mapped_column(Integer, nullable=True)
    response_excerpt: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False, index=True
    )


def format_vendor_payload(provider: str, event_type: str, message: str, data: dict[str, Any]) -> dict[str, Any]:
    ts = utcnow().isoformat()
    if provider == "slack":
        return {"text": f"*[{event_type}]* {message}", "attachments": [{"color": "#00abc9", "text": json.dumps(data)}]}
    if provider == "discord":
        return {"content": f"**[{event_type}]** {message}"}
    if provider == "teams":
        return {"title": f"LST Business Suite - {event_type}", "text": message, "summary": event_type}
    if provider == "telegram":
        return {"text": f"[{event_type}] {message}", "parse_mode": "HTML"}
    if provider == "whatsapp":
        return {"event": event_type, "message": message, "timestamp": ts, "metadata": data}
    if provider == "email":
        return {"subject": f"[LST] {event_type}", "body": message, "data": data, "timestamp": ts}
    return {"event": event_type, "message": message, "timestamp": ts, "data": data}


def _sign_body(secret: str, body: bytes) -> str:
    return hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()


def deliver_webhook(
    db: Session,
    *,
    endpoint: WebhookEndpoint,
    event_type: str,
    message: str,
    data: dict[str, Any] | None = None,
    send_http: bool = True,
) -> WebhookDelivery:
    payload = format_vendor_payload(endpoint.provider, event_type, message, data or {})
    body_bytes = json.dumps(payload).encode("utf-8")
    headers = {"Content-Type": "application/json", "X-LST-Event": event_type}
    if endpoint.secret:
        headers["X-LST-Signature"] = f"sha256={_sign_body(endpoint.secret, body_bytes)}"

    status_val = "queued"
    http_status: int | None = None
    excerpt: str | None = None

    if send_http:
        try:
            with httpx.Client(timeout=5.0) as client:
                resp = client.post(endpoint.url, content=body_bytes, headers=headers)
                http_status = resp.status_code
                excerpt = resp.text[:300]
                status_val = "sent" if 200 <= resp.status_code < 300 else "failed"
        except Exception as exc:
            status_val = "failed"
            excerpt = str(exc)[:300]

    delivery = WebhookDelivery(
        organization_id=endpoint.organization_id,
        endpoint_id=endpoint.id,
        provider=endpoint.provider,
        event_type=event_type,
        payload_json=payload,
        status=status_val,
        http_status=http_status,
        response_excerpt=excerpt,
    )
    db.add(delivery)
    db.flush()
    return delivery


def emit_event(
    db: Session,
    *,
    organization_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    event_type: str,
    title: str,
    message: str,
    category: str = "info",
    data: dict[str, Any] | None = None,
    send_http: bool = True,
) -> int:
    """Create an in-app notification and dispatch matching active multi-vendor webhooks.

    Failures in external webhook HTTP calls are recorded in webhook_deliveries and never
    abort the caller's business transaction.
    """
    if actor_id is not None:
        notify_user(
            db,
            organization_id=organization_id,
            recipient_id=actor_id,
            title=title,
            body=message,
            category=category,
        )

    endpoints = db.scalars(
        select(WebhookEndpoint).where(
            WebhookEndpoint.organization_id == organization_id,
            WebhookEndpoint.is_active.is_(True),
        )
    ).all()
    dispatched = 0
    for ep in endpoints:
        events = ep.events or []
        if "*" in events or event_type in events:
            deliver_webhook(
                db,
                endpoint=ep,
                event_type=event_type,
                message=f"{title}: {message}",
                data=data or {},
                send_http=send_http,
            )
            dispatched += 1
    return dispatched


class WebhookCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    provider: str = Field(default="generic")
    url: str = Field(min_length=8, max_length=600)
    secret: str | None = Field(default=None, max_length=255)
    events: list[str] = Field(default_factory=lambda: ["*"])
    is_active: bool = True

    @field_validator("provider")
    @classmethod
    def _val_provider(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if cleaned not in WEBHOOK_PROVIDERS:
            raise ValueError(f"Unsupported provider '{cleaned}'. Choose from {', '.join(WEBHOOK_PROVIDERS)}.")
        return cleaned

    @field_validator("url")
    @classmethod
    def _val_url(cls, v: str) -> str:
        cleaned = v.strip()
        if not (cleaned.startswith("https://") or cleaned.startswith("http://")):
            raise ValueError("Webhook URL must start with https:// or http://.")
        return cleaned


class WebhookOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    provider: str
    url: str
    events: list
    is_active: bool
    has_secret: bool = False


class WebhookDeliveryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    endpoint_id: uuid.UUID
    provider: str
    event_type: str
    status: str
    http_status: int | None
    response_excerpt: str | None
    created_at: datetime


class NotificationBroadcastIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=2, max_length=1000)
    category: str = Field(default="info", max_length=64)
    event_type: str = Field(default="system.test", max_length=80)
    dispatch_webhooks: bool = True


router = APIRouter(prefix="/api/v1", tags=["Notifications & Webhooks"])


def _to_out(ep: WebhookEndpoint) -> WebhookOut:
    return WebhookOut(
        id=ep.id,
        organization_id=ep.organization_id,
        name=ep.name,
        provider=ep.provider,
        url=ep.url,
        events=ep.events or [],
        is_active=ep.is_active,
        has_secret=bool(ep.secret),
    )


@router.get("/webhooks/providers")
def list_providers() -> dict:
    return {
        "providers": list(WEBHOOK_PROVIDERS),
        "events": list(SUPPORTED_EVENTS),
    }


@router.get("/webhooks", response_model=list[WebhookOut])
def list_webhooks(
    ctx: AuthContext = Depends(require_permissions("org.read")),
    db: Session = Depends(get_db),
) -> list[WebhookOut]:
    items = db.scalars(
        select(WebhookEndpoint)
        .where(WebhookEndpoint.organization_id == ctx.organization.id)
        .order_by(WebhookEndpoint.created_at.desc())
    ).all()
    return [_to_out(ep) for ep in items]


@router.post("/webhooks", response_model=WebhookOut, status_code=status.HTTP_201_CREATED)
def create_webhook(
    payload: WebhookCreate,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> WebhookOut:
    ep = WebhookEndpoint(
        organization_id=ctx.organization.id,
        name=payload.name.strip(),
        provider=payload.provider,
        url=payload.url,
        secret=payload.secret or None,
        events=payload.events or ["*"],
        is_active=payload.is_active,
        created_by=ctx.user.id,
    )
    db.add(ep)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="webhook.create",
        resource_type="webhook_endpoint",
        resource_id=ep.id,
        metadata={"provider": ep.provider, "name": ep.name},
    )
    db.commit()
    db.refresh(ep)
    return _to_out(ep)


@router.patch("/webhooks/{webhook_id}/toggle", response_model=WebhookOut)
def toggle_webhook(
    webhook_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> WebhookOut:
    ep = db.scalar(
        select(WebhookEndpoint).where(
            WebhookEndpoint.id == webhook_id,
            WebhookEndpoint.organization_id == ctx.organization.id,
        )
    )
    if not ep:
        raise NotFoundError("WebhookEndpoint", webhook_id)
    ep.is_active = not ep.is_active
    db.commit()
    db.refresh(ep)
    return _to_out(ep)


@router.delete("/webhooks/{webhook_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_webhook(
    webhook_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> None:
    ep = db.scalar(
        select(WebhookEndpoint).where(
            WebhookEndpoint.id == webhook_id,
            WebhookEndpoint.organization_id == ctx.organization.id,
        )
    )
    if not ep:
        raise NotFoundError("WebhookEndpoint", webhook_id)
    db.delete(ep)
    db.commit()


@router.post("/webhooks/{webhook_id}/test", response_model=WebhookDeliveryOut)
def test_webhook(
    webhook_id: uuid.UUID,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> WebhookDelivery:
    ep = db.scalar(
        select(WebhookEndpoint).where(
            WebhookEndpoint.id == webhook_id,
            WebhookEndpoint.organization_id == ctx.organization.id,
        )
    )
    if not ep:
        raise NotFoundError("WebhookEndpoint", webhook_id)
    delivery = deliver_webhook(
        db,
        endpoint=ep,
        event_type="system.test",
        message=f"Test notification from {ctx.organization.name} ({ep.provider})",
        data={"organization": ctx.organization.name, "actor": ctx.user.email},
        send_http=True,
    )
    db.commit()
    db.refresh(delivery)
    return delivery


@router.get("/webhooks/deliveries", response_model=list[WebhookDeliveryOut])
def list_deliveries(
    limit: int = Query(default=30, ge=1, le=200),
    ctx: AuthContext = Depends(require_permissions("org.read")),
    db: Session = Depends(get_db),
) -> list[WebhookDelivery]:
    return list(
        db.scalars(
            select(WebhookDelivery)
            .where(WebhookDelivery.organization_id == ctx.organization.id)
            .order_by(WebhookDelivery.created_at.desc())
            .limit(limit)
        ).all()
    )


@router.post("/notifications/broadcast", status_code=status.HTTP_201_CREATED)
def broadcast_notification(
    payload: NotificationBroadcastIn,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> dict:
    note = notify_user(
        db,
        organization_id=ctx.organization.id,
        recipient_id=ctx.user.id,
        title=payload.title.strip(),
        body=payload.body.strip(),
        category=payload.category,
    )
    dispatched = 0
    if payload.dispatch_webhooks:
        endpoints = db.scalars(
            select(WebhookEndpoint).where(
                WebhookEndpoint.organization_id == ctx.organization.id,
                WebhookEndpoint.is_active.is_(True),
            )
        ).all()
        for ep in endpoints:
            if "*" in (ep.events or []) or payload.event_type in (ep.events or []):
                deliver_webhook(
                    db,
                    endpoint=ep,
                    event_type=payload.event_type,
                    message=f"{payload.title}: {payload.body}",
                    data={"category": payload.category},
                    send_http=True,
                )
                dispatched += 1
    db.commit()
    return {
        "notification_id": str(note.id),
        "webhooks_dispatched": dispatched,
    }
