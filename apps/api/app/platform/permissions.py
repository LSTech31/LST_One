from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.platform.models import Permission, Role, RolePermission

PERMISSION_CATALOG: list[tuple[str, str, str]] = [
    ("org.read", "platform", "Read organization profile, branches, and departments"),
    ("org.manage", "platform", "Update organization profile, branding, branches, and departments"),
    ("users.read", "platform", "List and view organization users"),
    ("users.manage", "platform", "Create, update, deactivate users and assign roles"),
    ("roles.read", "platform", "List and view roles and permissions"),
    ("roles.manage", "platform", "Create and edit roles and permission assignments"),
    ("audit.read", "platform", "Read security and operational audit logs"),
    ("approvals.manage", "platform", "Approve or reject pending approval requests"),
    ("documents.read", "platform", "Read attached documents"),
    ("documents.write", "platform", "Upload and manage document metadata"),
    ("customers.read", "customers", "View customers and contacts"),
    ("customers.write", "customers", "Create, update, and archive customers"),
    ("vendors.read", "vendors", "View vendors and contacts"),
    ("vendors.write", "vendors", "Create, update, and archive vendors"),
    ("projects.read", "projects", "View projects, milestones, tasks, and timesheets"),
    ("projects.write", "projects", "Manage projects, milestones, tasks, and allocations"),
    ("timesheets.write", "projects", "Log timesheets"),
    ("timesheets.approve", "projects", "Approve or reject timesheets"),
    ("expenses.read", "expenses", "View expenses"),
    ("expenses.write", "expenses", "Submit and edit draft expenses"),
    ("expenses.approve", "expenses", "Approve, reject, or reimburse expenses"),
    ("invoices.read", "invoicing", "View invoices and payments"),
    ("invoices.write", "invoicing", "Create, issue, void invoices and record payments"),
    ("finance.read", "finance", "View chart of accounts, journals, periods, and statements"),
    ("finance.write", "finance", "Manage accounts, periods, draft journals, and cash accounts"),
    ("finance.post", "finance", "Post and reverse double-entry journal entries"),
    ("procurement.read", "procurement", "View PRs, POs, and goods receipts"),
    ("procurement.write", "procurement", "Create PRs, POs, and goods receipts"),
    ("procurement.approve", "procurement", "Approve PRs and POs"),
    ("inventory.read", "inventory", "View products, warehouses, stock levels, and movements"),
    ("inventory.write", "inventory", "Manage products, warehouses, and stock movements"),
    ("assets.read", "assets", "View assets, assignments, maintenance, and depreciation"),
    ("assets.write", "assets", "Manage assets, assignments, maintenance, and depreciation"),
    ("hr.read", "hr", "View employees, attendance, leave, and performance reviews"),
    ("hr.write", "hr", "Manage employees, attendance, leave, and performance reviews"),
    ("hr.approve", "hr", "Approve employee leave requests"),
    ("crm.read", "crm", "View leads, opportunities, quotations, contracts, and tickets"),
    ("crm.write", "crm", "Manage CRM records and conversions"),
    ("kanban.read", "kanban", "View kanban board and assigned tickets"),
    ("kanban.create", "kanban", "Create new kanban tickets"),
    ("kanban.manage", "kanban", "Assign tickets, move all tickets, and manage comments"),
    ("kanban.configure", "kanban", "Configure kanban stages, tags/labels, divisions, and sprints"),
    ("analytics.read", "analytics", "View executive dashboards and reports"),
    ("analytics.export", "analytics", "Export analytics reports"),
    ("chatbot.use", "chatbot", "Use the permission-aware workspace chatbot"),
    ("chatbot.scope.workspace", "chatbot", "Query entire workspace (HQ) scope instead of branch only"),
    ("chatbot.configure", "chatbot", "Configure AI model endpoint and chatbot settings"),
]

DEFAULT_ROLE_PERMISSIONS: dict[str, list[str]] = {
    "Owner": [k for k, _, _ in PERMISSION_CATALOG],
    "Administrator": [k for k, _, _ in PERMISSION_CATALOG],
    "Finance Manager": [
        "org.read",
        "users.read",
        "audit.read",
        "customers.read",
        "vendors.read",
        "projects.read",
        "expenses.read",
        "expenses.write",
        "expenses.approve",
        "invoices.read",
        "invoices.write",
        "finance.read",
        "finance.write",
        "finance.post",
        "procurement.read",
        "inventory.read",
        "assets.read",
        "analytics.read",
        "analytics.export",
    ],
    "Operations Manager": [
        "org.read",
        "users.read",
        "customers.read",
        "vendors.read",
        "projects.read",
        "projects.write",
        "timesheets.write",
        "timesheets.approve",
        "kanban.read",
        "kanban.create",
        "kanban.manage",
        "kanban.configure",
        "expenses.read",
        "expenses.write",
        "procurement.read",
        "procurement.write",
        "procurement.approve",
        "inventory.read",
        "inventory.write",
        "assets.read",
        "assets.write",
        "hr.read",
        "chatbot.use",
        "analytics.read",
    ],
    "Employee": [
        "org.read",
        "projects.read",
        "timesheets.write",
        "kanban.read",
        "expenses.read",
        "expenses.write",
        "assets.read",
        "hr.read",
        "chatbot.use",
        "documents.read",
        "documents.write",
    ],
    "Sales": [
        "org.read",
        "customers.read",
        "customers.write",
        "crm.read",
        "crm.write",
        "chatbot.use",
        "projects.read",
        "invoices.read",
        "analytics.read",
    ],
}


def seed_permissions(db: Session) -> dict[str, Permission]:
    existing = {p.key: p for p in db.scalars(select(Permission)).all()}
    for key, module, description in PERMISSION_CATALOG:
        if key not in existing:
            perm = Permission(key=key, module=module, description=description)
            db.add(perm)
            db.flush()
            existing[key] = perm
    return existing


def seed_organization_roles(db: Session, organization_id) -> dict[str, Role]:
    perms = seed_permissions(db)
    existing_roles = {
        r.name: r
        for r in db.scalars(select(Role).where(Role.organization_id == organization_id)).all()
    }
    for role_name, perm_keys in DEFAULT_ROLE_PERMISSIONS.items():
        role = existing_roles.get(role_name)
        if role is None:
            role = Role(
                organization_id=organization_id,
                name=role_name,
                description=f"Default {role_name} role",
                is_system=True,
            )
            db.add(role)
            db.flush()
            existing_roles[role_name] = role
        current_perm_ids = {
            rp.permission_id
            for rp in db.scalars(
                select(RolePermission).where(RolePermission.role_id == role.id)
            ).all()
        }
        for key in perm_keys:
            perm = perms.get(key)
            if perm and perm.id not in current_perm_ids:
                db.add(RolePermission(role_id=role.id, permission_id=perm.id))
    db.flush()
    return existing_roles
