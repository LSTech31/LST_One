from __future__ import annotations

import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.platform.models import AuditLog, Notification


def record_audit(
    db: Session,
    *,
    organization_id: uuid.UUID,
    actor_id: uuid.UUID | None,
    action: str,
    resource_type: str,
    resource_id: str | uuid.UUID | None = None,
    metadata: dict[str, Any] | None = None,
) -> AuditLog:
    entry = AuditLog(
        organization_id=organization_id,
        actor_id=actor_id,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id is not None else None,
        metadata_json=metadata or {},
    )
    db.add(entry)
    return entry


def notify_user(
    db: Session,
    *,
    organization_id: uuid.UUID,
    recipient_id: uuid.UUID,
    title: str,
    body: str,
    category: str = "info",
) -> Notification:
    note = Notification(
        organization_id=organization_id,
        recipient_id=recipient_id,
        title=title,
        body=body,
        category=category,
    )
    db.add(note)
    return note
