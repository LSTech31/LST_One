from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from fastapi import Depends, Header
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token, hash_token
from app.platform.models import (
    ApiKey,
    Membership,
    Organization,
    Permission,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.platform.permissions import PERMISSION_CATALOG

ALL_PERMISSION_KEYS: frozenset[str] = frozenset(k for k, _, _ in PERMISSION_CATALOG)

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthContext:
    user: User
    organization: Organization
    permissions: frozenset[str]
    tenant_slug: str
    auth_method: str = "jwt"
    api_key_id: uuid.UUID | None = None
    branch_id: uuid.UUID | None = None


def _load_user_permissions(db: Session, user_id: uuid.UUID, org_id: uuid.UUID) -> frozenset[str]:
    role_names = set(
        db.scalars(
            select(Role.name)
            .join(UserRole, UserRole.role_id == Role.id)
            .where(UserRole.user_id == user_id, UserRole.organization_id == org_id)
        ).all()
    )
    # Owner is superuser inside their organization and automatically inherits all permissions
    if "Owner" in role_names:
        return ALL_PERMISSION_KEYS

    stmt = (
        select(Permission.key)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .join(UserRole, UserRole.role_id == RolePermission.role_id)
        .where(UserRole.user_id == user_id, UserRole.organization_id == org_id)
    )
    return frozenset(db.scalars(stmt).all())


def _resolve_api_key(db: Session, raw_key: str) -> AuthContext:
    key_hash = hash_token(raw_key.strip())
    api_key = db.scalar(select(ApiKey).where(ApiKey.key_hash == key_hash))
    if not api_key or api_key.status != "active" or api_key.revoked_at is not None:
        raise UnauthorizedError("API key is invalid or revoked.")
    now = datetime.now(timezone.utc)
    if api_key.expires_at is not None:
        exp = api_key.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= now:
            raise UnauthorizedError("API key has expired.")

    org = db.get(Organization, api_key.organization_id)
    if not org or org.status != "active":
        raise ForbiddenError("Organization is not active.")

    actor: User | None = db.get(User, api_key.created_by) if api_key.created_by else None
    if not actor:
        actor = db.scalar(
            select(User)
            .join(Membership, Membership.user_id == User.id)
            .where(Membership.organization_id == org.id, Membership.status == "active")
            .limit(1)
        )
    if not actor:
        raise UnauthorizedError("No active user associated with this API key.")

    api_key.last_used_at = now
    db.commit()

    return AuthContext(
        user=actor,
        organization=org,
        permissions=frozenset(api_key.permissions or []),
        tenant_slug=org.slug,
        auth_method="api_key",
        api_key_id=api_key.id,
        branch_id=api_key.branch_id,
    )


def get_auth_context(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    db: Session = Depends(get_db),
) -> AuthContext:
    if x_api_key and x_api_key.strip():
        return _resolve_api_key(db, x_api_key)

    if not credentials or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Missing Bearer access token or X-API-Key header.")

    if credentials.credentials.startswith("lst_"):
        return _resolve_api_key(db, credentials.credentials)

    try:
        payload = decode_access_token(credentials.credentials)
    except Exception:
        raise UnauthorizedError("Invalid or expired access token.")

    if payload.get("type") != "access":
        raise UnauthorizedError("Invalid token type.")

    try:
        user_id = uuid.UUID(str(payload["sub"]))
        org_id = uuid.UUID(str(payload["org"]))
    except Exception:
        raise UnauthorizedError("Malformed token claims.")

    user = db.get(User, user_id)
    if not user or user.status != "active":
        raise UnauthorizedError("User account is not active.")

    membership = db.scalar(
        select(Membership).where(
            Membership.user_id == user_id,
            Membership.organization_id == org_id,
            Membership.status == "active",
        )
    )
    if not membership:
        raise ForbiddenError("User does not have an active membership in this organization.")

    org = db.get(Organization, org_id)
    if not org or org.status != "active":
        raise ForbiddenError("Organization is not active.")

    permissions = ALL_PERMISSION_KEYS if user.is_platform_admin else _load_user_permissions(db, user_id, org_id)
    return AuthContext(
        user=user,
        organization=org,
        permissions=permissions,
        tenant_slug=str(payload.get("tenant", "default")),
        auth_method="jwt",
        branch_id=membership.branch_id,
    )


def require_permissions(*required: str):
    def _dependency(ctx: AuthContext = Depends(get_auth_context)) -> AuthContext:
        missing = [p for p in required if p not in ctx.permissions]
        if missing:
            raise ForbiddenError(f"Missing required permission(s): {', '.join(missing)}")
        return ctx

    return _dependency
