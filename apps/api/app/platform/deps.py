from __future__ import annotations

import uuid
from dataclasses import dataclass

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import ForbiddenError, UnauthorizedError
from app.core.security import decode_access_token
from app.platform.models import (
    Membership,
    Organization,
    Permission,
    RolePermission,
    User,
    UserRole,
)

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthContext:
    user: User
    organization: Organization
    permissions: frozenset[str]
    tenant_slug: str


def _load_user_permissions(db: Session, user_id: uuid.UUID, org_id: uuid.UUID) -> frozenset[str]:
    stmt = (
        select(Permission.key)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .join(UserRole, UserRole.role_id == RolePermission.role_id)
        .where(UserRole.user_id == user_id, UserRole.organization_id == org_id)
    )
    return frozenset(db.scalars(stmt).all())


def get_auth_context(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> AuthContext:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise UnauthorizedError("Missing Bearer access token.")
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

    permissions = _load_user_permissions(db, user_id, org_id)
    return AuthContext(
        user=user,
        organization=org,
        permissions=permissions,
        tenant_slug=str(payload.get("tenant", "default")),
    )


def require_permissions(*required: str):
    def _dependency(ctx: AuthContext = Depends(get_auth_context)) -> AuthContext:
        missing = [p for p in required if p not in ctx.permissions]
        if missing:
            raise ForbiddenError(f"Missing required permission(s): {', '.join(missing)}")
        return ctx

    return _dependency
