from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.errors import ConflictError, ForbiddenError, NotFoundError, UnauthorizedError
from app.core.security import (
    create_access_token,
    create_refresh_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.core.tenancy import get_tenant_context
from app.platform.audit import record_audit
from app.platform.deps import AuthContext, get_auth_context, require_permissions
from app.platform.models import (
    ApprovalRequest,
    AuditLog,
    Branch,
    Department,
    Document,
    Membership,
    Notification,
    Organization,
    OrganizationBranding,
    Permission,
    RefreshToken,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.platform.permissions import seed_organization_roles, seed_permissions
from app.platform.schemas import (
    AuditLogOut,
    BranchCreate,
    BranchOut,
    BrandingOut,
    BrandingUpdate,
    DepartmentCreate,
    DepartmentOut,
    DocumentCreate,
    DocumentOut,
    LoginRequest,
    LogoutRequest,
    NotificationOut,
    OrganizationOut,
    OrganizationUpdate,
    RefreshRequest,
    RegisterRequest,
    RoleCreate,
    RoleOut,
    TokenResponse,
    UserCreate,
    UserOut,
    UserUpdate,
)

router = APIRouter(prefix="/api/v1", tags=["Platform Core"])


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or f"org-{uuid.uuid4().hex[:6]}"


def _role_names(db: Session, user_id: uuid.UUID, org_id: uuid.UUID) -> list[str]:
    stmt = (
        select(Role.name)
        .join(UserRole, UserRole.role_id == Role.id)
        .where(UserRole.user_id == user_id, UserRole.organization_id == org_id)
    )
    return sorted(set(db.scalars(stmt).all()))


def _user_permissions(db: Session, user_id: uuid.UUID, org_id: uuid.UUID) -> list[str]:
    stmt = (
        select(Permission.key)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .join(UserRole, UserRole.role_id == RolePermission.role_id)
        .where(UserRole.user_id == user_id, UserRole.organization_id == org_id)
    )
    return sorted(set(db.scalars(stmt).all()))


def _issue_session(db: Session, user: User, org: Organization) -> TokenResponse:
    tenant = get_tenant_context()
    access = create_access_token(
        user_id=user.id,
        organization_id=org.id,
        tenant_slug=tenant.slug,
        email=user.email,
    )
    raw_refresh, refresh_hash, expires_at = create_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            organization_id=org.id,
            token_hash=refresh_hash,
            expires_at=expires_at,
        )
    )
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    return TokenResponse(
        access_token=access,
        refresh_token=raw_refresh,
        user=UserOut(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            status=user.status,
            roles=_role_names(db, user.id, org.id),
            last_login_at=user.last_login_at,
        ),
        organization=OrganizationOut.model_validate(org),
        permissions=_user_permissions(db, user.id, org.id),
    )


@router.get("/branding/public", response_model=BrandingOut)
def get_public_branding(db: Session = Depends(get_db)) -> OrganizationBranding:
    branding = db.scalar(select(OrganizationBranding).limit(1))
    if branding is None:
        # Return transient default if no org is bootstrapped yet
        return OrganizationBranding(
            id=uuid.UUID(int=0),
            organization_id=uuid.UUID(int=0),
            app_name="LST Business Suite",
            company_name="LST Business Suite",
            primary_color="#1d4ed8",
            accent_color="#0f766e",
            login_headline="Unified operations, finance, and growth.",
            footer_text="Powered by LST Business Suite",
        )
    return branding


@router.post("/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> TokenResponse:
    settings = get_settings()
    if not settings.allow_public_registration:
        raise ForbiddenError("Public registration is disabled in this environment.")

    email = payload.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise ConflictError("An account with this email already exists.")

    slug = _slugify(payload.organization_slug or payload.organization_name)
    if db.scalar(select(Organization).where(Organization.slug == slug)):
        slug = f"{slug}-{uuid.uuid4().hex[:5]}"

    org = Organization(
        name=payload.organization_name.strip(),
        legal_name=payload.organization_name.strip(),
        slug=slug,
        base_currency=payload.base_currency.upper(),
        timezone=payload.timezone,
        status="active",
    )
    db.add(org)
    db.flush()

    db.add(
        OrganizationBranding(
            organization_id=org.id,
            app_name=org.name,
            company_name=org.name,
        )
    )
    db.add(
        Branch(
            organization_id=org.id,
            code="HQ",
            name="Headquarters",
            is_headquarters=True,
        )
    )

    roles = seed_organization_roles(db, org.id)
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        status="active",
    )
    db.add(user)
    db.flush()

    db.add(Membership(user_id=user.id, organization_id=org.id, status="active", is_default=True))
    db.add(UserRole(user_id=user.id, organization_id=org.id, role_id=roles["Owner"].id))
    record_audit(
        db,
        organization_id=org.id,
        actor_id=user.id,
        action="auth.register",
        resource_type="organization",
        resource_id=org.id,
        metadata={"email": email},
    )
    return _issue_session(db, user, org)


@router.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise UnauthorizedError("Invalid email or password.")
    if user.status != "active":
        raise ForbiddenError("Account is disabled.")

    membership = db.scalar(
        select(Membership)
        .where(Membership.user_id == user.id, Membership.status == "active")
        .order_by(Membership.is_default.desc())
    )
    if not membership:
        raise ForbiddenError("No active organization membership found.")
    org = db.get(Organization, membership.organization_id)
    if not org or org.status != "active":
        raise ForbiddenError("Organization is inactive.")

    record_audit(
        db,
        organization_id=org.id,
        actor_id=user.id,
        action="auth.login",
        resource_type="user",
        resource_id=user.id,
    )
    return _issue_session(db, user, org)


@router.post("/auth/refresh", response_model=TokenResponse)
def refresh_token(payload: RefreshRequest, db: Session = Depends(get_db)) -> TokenResponse:
    token_hash = hash_token(payload.refresh_token)
    rt = db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    if not rt or rt.revoked_at is not None:
        raise UnauthorizedError("Invalid or revoked refresh token.")
    if rt.expires_at.replace(tzinfo=timezone.utc) < datetime.now(timezone.utc):
        raise UnauthorizedError("Refresh token expired.")

    user = db.get(User, rt.user_id)
    org = db.get(Organization, rt.organization_id)
    if not user or not org or user.status != "active" or org.status != "active":
        raise UnauthorizedError("Session is no longer valid.")

    rt.revoked_at = datetime.now(timezone.utc)
    return _issue_session(db, user, org)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    payload: LogoutRequest,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> None:
    if payload.refresh_token:
        rt = db.scalar(
            select(RefreshToken).where(
                RefreshToken.token_hash == hash_token(payload.refresh_token),
                RefreshToken.user_id == ctx.user.id,
            )
        )
        if rt:
            rt.revoked_at = datetime.now(timezone.utc)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="auth.logout",
        resource_type="user",
        resource_id=ctx.user.id,
    )
    db.commit()


@router.get("/auth/me")
def me(ctx: AuthContext = Depends(get_auth_context), db: Session = Depends(get_db)) -> dict:
    return {
        "user": UserOut(
            id=ctx.user.id,
            email=ctx.user.email,
            full_name=ctx.user.full_name,
            status=ctx.user.status,
            roles=_role_names(db, ctx.user.id, ctx.organization.id),
            last_login_at=ctx.user.last_login_at,
        ),
        "organization": OrganizationOut.model_validate(ctx.organization),
        "permissions": sorted(ctx.permissions),
    }


@router.get("/organization", response_model=OrganizationOut)
def get_organization(ctx: AuthContext = Depends(require_permissions("org.read"))) -> Organization:
    return ctx.organization


@router.patch("/organization", response_model=OrganizationOut)
def update_organization(
    payload: OrganizationUpdate,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> Organization:
    data = payload.model_dump(exclude_unset=True)
    if "base_currency" in data and data["base_currency"]:
        data["base_currency"] = data["base_currency"].upper()
    for field, value in data.items():
        setattr(ctx.organization, field, value)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="organization.update",
        resource_type="organization",
        resource_id=ctx.organization.id,
        metadata={"fields": list(data.keys())},
    )
    db.commit()
    db.refresh(ctx.organization)
    return ctx.organization


@router.get("/branding", response_model=BrandingOut)
def get_branding(
    ctx: AuthContext = Depends(require_permissions("org.read")),
    db: Session = Depends(get_db),
) -> OrganizationBranding:
    branding = db.scalar(
        select(OrganizationBranding).where(OrganizationBranding.organization_id == ctx.organization.id)
    )
    if not branding:
        branding = OrganizationBranding(
            organization_id=ctx.organization.id,
            app_name=ctx.organization.name,
            company_name=ctx.organization.name,
        )
        db.add(branding)
        db.commit()
        db.refresh(branding)
    return branding


@router.patch("/branding", response_model=BrandingOut)
def update_branding(
    payload: BrandingUpdate,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> OrganizationBranding:
    branding = db.scalar(
        select(OrganizationBranding).where(OrganizationBranding.organization_id == ctx.organization.id)
    )
    if not branding:
        branding = OrganizationBranding(organization_id=ctx.organization.id)
        db.add(branding)
        db.flush()
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(branding, field, value)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="branding.update",
        resource_type="branding",
        resource_id=branding.id,
    )
    db.commit()
    db.refresh(branding)
    return branding


@router.get("/branches", response_model=list[BranchOut])
def list_branches(
    ctx: AuthContext = Depends(require_permissions("org.read")),
    db: Session = Depends(get_db),
) -> list[Branch]:
    return list(
        db.scalars(
            select(Branch)
            .where(Branch.organization_id == ctx.organization.id)
            .order_by(Branch.name)
        ).all()
    )


@router.post("/branches", response_model=BranchOut, status_code=status.HTTP_201_CREATED)
def create_branch(
    payload: BranchCreate,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> Branch:
    branch = Branch(organization_id=ctx.organization.id, **payload.model_dump())
    db.add(branch)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="branch.create",
        resource_type="branch",
        resource_id=branch.id,
    )
    db.commit()
    db.refresh(branch)
    return branch


@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(
    ctx: AuthContext = Depends(require_permissions("org.read")),
    db: Session = Depends(get_db),
) -> list[Department]:
    return list(
        db.scalars(
            select(Department)
            .where(Department.organization_id == ctx.organization.id)
            .order_by(Department.name)
        ).all()
    )


@router.post("/departments", response_model=DepartmentOut, status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    ctx: AuthContext = Depends(require_permissions("org.manage")),
    db: Session = Depends(get_db),
) -> Department:
    dept = Department(organization_id=ctx.organization.id, **payload.model_dump())
    db.add(dept)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="department.create",
        resource_type="department",
        resource_id=dept.id,
    )
    db.commit()
    db.refresh(dept)
    return dept


def _serialize_user(db: Session, user: User, org_id: uuid.UUID, membership: Membership | None = None) -> UserOut:
    if membership is None:
        membership = db.scalar(
            select(Membership).where(
                Membership.user_id == user.id, Membership.organization_id == org_id
            )
        )
    branch_name = None
    dept_name = None
    if membership and membership.branch_id:
        b = db.get(Branch, membership.branch_id)
        branch_name = b.name if b else None
    if membership and membership.department_id:
        d = db.get(Department, membership.department_id)
        dept_name = d.name if d else None
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        status=membership.status if membership else user.status,
        roles=_role_names(db, user.id, org_id),
        branch_id=membership.branch_id if membership else None,
        branch_name=branch_name,
        department_id=membership.department_id if membership else None,
        department_name=dept_name,
        last_login_at=user.last_login_at,
    )


@router.get("/users", response_model=list[UserOut])
def list_users(
    branch_id: uuid.UUID | None = None,
    ctx: AuthContext = Depends(require_permissions("users.read")),
    db: Session = Depends(get_db),
) -> list[UserOut]:
    stmt = (
        select(User, Membership)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.organization_id == ctx.organization.id)
    )
    if branch_id:
        stmt = stmt.where(Membership.branch_id == branch_id)
    rows = db.execute(stmt.order_by(User.full_name)).all()
    return [_serialize_user(db, u, ctx.organization.id, m) for u, m in rows]


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    ctx: AuthContext = Depends(require_permissions("users.manage")),
    db: Session = Depends(get_db),
) -> UserOut:
    email = payload.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise ConflictError("User email already exists.")
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        status="active",
    )
    db.add(user)
    db.flush()
    db.add(
        Membership(
            user_id=user.id,
            organization_id=ctx.organization.id,
            branch_id=payload.branch_id,
            department_id=payload.department_id,
            status="active",
            is_default=True,
        )
    )
    for role_id in payload.role_ids:
        role = db.scalar(
            select(Role).where(Role.id == role_id, Role.organization_id == ctx.organization.id)
        )
        if not role:
            raise NotFoundError("Role", role_id)
        db.add(UserRole(user_id=user.id, organization_id=ctx.organization.id, role_id=role.id))
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="user.create",
        resource_type="user",
        resource_id=user.id,
        metadata={"email": email},
    )
    db.commit()
    return _serialize_user(db, user, ctx.organization.id)


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: uuid.UUID,
    payload: UserUpdate,
    ctx: AuthContext = Depends(require_permissions("users.manage")),
    db: Session = Depends(get_db),
) -> UserOut:
    membership = db.scalar(
        select(Membership).where(
            Membership.user_id == user_id,
            Membership.organization_id == ctx.organization.id,
        )
    )
    if not membership:
        raise NotFoundError("User", user_id)
    user = db.get(User, user_id)
    assert user is not None
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.status is not None:
        user.status = payload.status
        membership.status = payload.status
    if payload.branch_id is not None:
        membership.branch_id = payload.branch_id
    if payload.department_id is not None:
        membership.department_id = payload.department_id
    if payload.role_ids is not None:
        for existing in db.scalars(
            select(UserRole).where(
                UserRole.user_id == user_id, UserRole.organization_id == ctx.organization.id
            )
        ).all():
            db.delete(existing)
        for role_id in payload.role_ids:
            role = db.scalar(
                select(Role).where(Role.id == role_id, Role.organization_id == ctx.organization.id)
            )
            if not role:
                raise NotFoundError("Role", role_id)
            db.add(UserRole(user_id=user.id, organization_id=ctx.organization.id, role_id=role.id))
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="user.update",
        resource_type="user",
        resource_id=user.id,
    )
    db.commit()
    return _serialize_user(db, user, ctx.organization.id, membership)


@router.get("/permissions")
def list_permissions(
    ctx: AuthContext = Depends(require_permissions("roles.read")),
    db: Session = Depends(get_db),
) -> list[dict]:
    perms = db.scalars(select(Permission).order_by(Permission.module, Permission.key)).all()
    return [{"key": p.key, "module": p.module, "description": p.description} for p in perms]


@router.get("/roles", response_model=list[RoleOut])
def list_roles(
    ctx: AuthContext = Depends(require_permissions("roles.read")),
    db: Session = Depends(get_db),
) -> list[RoleOut]:
    roles = db.scalars(
        select(Role).where(Role.organization_id == ctx.organization.id).order_by(Role.name)
    ).all()
    result = []
    for role in roles:
        perm_keys = db.scalars(
            select(Permission.key)
            .join(RolePermission, RolePermission.permission_id == Permission.id)
            .where(RolePermission.role_id == role.id)
        ).all()
        result.append(
            RoleOut(
                id=role.id,
                organization_id=role.organization_id,
                name=role.name,
                description=role.description,
                is_system=role.is_system,
                permissions=sorted(perm_keys),
            )
        )
    return result


@router.post("/roles", response_model=RoleOut, status_code=status.HTTP_201_CREATED)
def create_role(
    payload: RoleCreate,
    ctx: AuthContext = Depends(require_permissions("roles.manage")),
    db: Session = Depends(get_db),
) -> RoleOut:
    perms = seed_permissions(db)
    role = Role(
        organization_id=ctx.organization.id,
        name=payload.name.strip(),
        description=payload.description,
        is_system=False,
    )
    db.add(role)
    db.flush()
    assigned = []
    for key in payload.permission_keys:
        if key in perms:
            db.add(RolePermission(role_id=role.id, permission_id=perms[key].id))
            assigned.append(key)
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="role.create",
        resource_type="role",
        resource_id=role.id,
        metadata={"permissions": assigned},
    )
    db.commit()
    return RoleOut(
        id=role.id,
        organization_id=role.organization_id,
        name=role.name,
        description=role.description,
        is_system=role.is_system,
        permissions=sorted(assigned),
    )


@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    action: str | None = None,
    ctx: AuthContext = Depends(require_permissions("audit.read")),
    db: Session = Depends(get_db),
) -> list[AuditLog]:
    stmt = select(AuditLog).where(AuditLog.organization_id == ctx.organization.id)
    if action:
        stmt = stmt.where(AuditLog.action.ilike(f"%{action}%"))
    stmt = stmt.order_by(AuditLog.created_at.desc()).limit(limit)
    return list(db.scalars(stmt).all())


@router.get("/notifications", response_model=list[NotificationOut])
def list_notifications(
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> list[Notification]:
    return list(
        db.scalars(
            select(Notification)
            .where(
                Notification.organization_id == ctx.organization.id,
                Notification.recipient_id == ctx.user.id,
            )
            .order_by(Notification.created_at.desc())
            .limit(50)
        ).all()
    )


@router.post("/notifications/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: uuid.UUID,
    ctx: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> Notification:
    note = db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.organization_id == ctx.organization.id,
            Notification.recipient_id == ctx.user.id,
        )
    )
    if not note:
        raise NotFoundError("Notification", notification_id)
    note.is_read = True
    db.commit()
    db.refresh(note)
    return note


@router.get("/approvals")
def list_approvals(
    ctx: AuthContext = Depends(require_permissions("org.read")),
    db: Session = Depends(get_db),
) -> list[dict]:
    items = db.scalars(
        select(ApprovalRequest)
        .where(ApprovalRequest.organization_id == ctx.organization.id)
        .order_by(ApprovalRequest.created_at.desc())
    ).all()
    return [
        {
            "id": str(a.id),
            "entity_type": a.entity_type,
            "entity_id": str(a.entity_id),
            "requester_id": str(a.requester_id),
            "approver_id": str(a.approver_id) if a.approver_id else None,
            "status": a.status,
            "comment": a.comment,
            "decided_at": a.decided_at.isoformat() if a.decided_at else None,
        }
        for a in items
    ]


@router.get("/documents", response_model=list[DocumentOut])
def list_documents(
    entity_type: str | None = None,
    ctx: AuthContext = Depends(require_permissions("documents.read")),
    db: Session = Depends(get_db),
) -> list[Document]:
    stmt = select(Document).where(Document.organization_id == ctx.organization.id)
    if entity_type:
        stmt = stmt.where(Document.entity_type == entity_type)
    return list(db.scalars(stmt.order_by(Document.created_at.desc())).all())


@router.post("/documents", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
def create_document(
    payload: DocumentCreate,
    ctx: AuthContext = Depends(require_permissions("documents.write")),
    db: Session = Depends(get_db),
) -> Document:
    doc = Document(
        organization_id=ctx.organization.id,
        uploaded_by=ctx.user.id,
        **payload.model_dump(),
    )
    db.add(doc)
    db.flush()
    record_audit(
        db,
        organization_id=ctx.organization.id,
        actor_id=ctx.user.id,
        action="document.create",
        resource_type="document",
        resource_id=doc.id,
    )
    db.commit()
    db.refresh(doc)
    return doc
