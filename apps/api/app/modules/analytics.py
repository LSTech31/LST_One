from __future__ import annotations

import csv
import io
from decimal import Decimal

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.base import to_money
from app.core.database import get_db
from app.modules.assets import Asset
from app.modules.crm import Lead, Opportunity
from app.modules.customers import Customer
from app.modules.expenses import Expense
from app.modules.hr import Employee
from app.modules.invoicing import Invoice
from app.modules.procurement import PurchaseOrder
from app.modules.projects import Project, Task
from app.modules.vendors import Vendor
from app.platform.deps import AuthContext, require_permissions

router = APIRouter(prefix="/api/v1/analytics", tags=["Analytics & Reporting"])


@router.get("/dashboard")
def executive_dashboard(
    ctx: AuthContext = Depends(require_permissions("analytics.read")),
    db: Session = Depends(get_db),
) -> dict:
    org_id = ctx.organization.id

    customers_count = db.scalar(select(func.count(Customer.id)).where(Customer.organization_id == org_id)) or 0
    vendors_count = db.scalar(select(func.count(Vendor.id)).where(Vendor.organization_id == org_id)) or 0
    projects_count = db.scalar(select(func.count(Project.id)).where(Project.organization_id == org_id)) or 0
    open_tasks = db.scalar(
        select(func.count(Task.id)).where(Task.organization_id == org_id, Task.status != "done")
    ) or 0
    employees_count = db.scalar(select(func.count(Employee.id)).where(Employee.organization_id == org_id)) or 0
    assets_count = db.scalar(select(func.count(Asset.id)).where(Asset.organization_id == org_id)) or 0
    leads_count = db.scalar(select(func.count(Lead.id)).where(Lead.organization_id == org_id)) or 0
    po_count = db.scalar(select(func.count(PurchaseOrder.id)).where(PurchaseOrder.organization_id == org_id)) or 0

    invoices = db.scalars(
        select(Invoice).where(
            Invoice.organization_id == org_id,
            Invoice.status.in_(["issued", "partially_paid", "paid"]),
        )
    ).all()
    total_billed = sum((to_money(i.total_amount) for i in invoices), Decimal("0.0000"))
    total_collected = sum((to_money(i.paid_amount) for i in invoices), Decimal("0.0000"))
    outstanding_ar = to_money(total_billed - total_collected)

    expenses = db.scalars(
        select(Expense).where(
            Expense.organization_id == org_id, Expense.status.in_(["approved", "reimbursed"])
        )
    ).all()
    total_expenses = sum((to_money(e.amount) for e in expenses), Decimal("0.0000"))

    opps = db.scalars(select(Opportunity).where(Opportunity.organization_id == org_id)).all()
    pipeline_value = sum((to_money(o.expected_value) for o in opps), Decimal("0.0000"))

    return {
        "currency": ctx.organization.base_currency,
        "kpis": {
            "total_billed": str(total_billed),
            "total_collected": str(total_collected),
            "outstanding_ar": str(outstanding_ar),
            "total_expenses": str(total_expenses),
            "pipeline_value": str(pipeline_value),
        },
        "counts": {
            "customers": customers_count,
            "vendors": vendors_count,
            "projects": projects_count,
            "open_tasks": open_tasks,
            "employees": employees_count,
            "assets": assets_count,
            "leads": leads_count,
            "purchase_orders": po_count,
        },
    }


@router.get("/exports/invoices.csv")
def export_invoices_csv(
    ctx: AuthContext = Depends(require_permissions("analytics.export")),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    invoices = db.scalars(
        select(Invoice)
        .where(Invoice.organization_id == ctx.organization.id)
        .order_by(Invoice.issue_date.desc())
    ).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["number", "issue_date", "due_date", "currency", "total_amount", "paid_amount", "status"])
    for inv in invoices:
        writer.writerow([
            inv.number,
            inv.issue_date.isoformat(),
            inv.due_date.isoformat(),
            inv.currency,
            str(inv.total_amount),
            str(inv.paid_amount),
            inv.status,
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=invoices.csv"},
    )
