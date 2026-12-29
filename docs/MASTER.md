# Master Product & Engineering Brief

## Vision

LST Business Suite is a modular business platform that helps organizations manage core operations from one coherent system. Product direction is ERP-first, with CRM capabilities expanding after the operational foundation.

## Product decisions

| Area | Decision |
|---|---|
| Product | Custom implementation |
| Market | General business |
| Deployment | Cloud SaaS and self-hosted |
| SaaS tenancy | Separate database per tenant |
| Branding | White-label configuration |
| Architecture | Modular monolith |
| Frontend | Next.js + TypeScript |
| UI | Tailwind CSS + shadcn/ui |
| Backend | FastAPI |
| Database | PostgreSQL |
| ORM / migrations | SQLAlchemy / Alembic |
| API | REST / OpenAPI |
| Runtime | Docker Compose |
| Tests | Pytest + Playwright |
| Redis | Deferred |

## Domain modules

1. Platform Core: organizations, users, authentication, RBAC, departments, branches, settings, approvals, notifications, audit logs, documents.
2. Finance: chart of accounts, general ledger, journals, AR/AP, expenses, invoices, payments, cash/bank, reports.
3. Projects & Operations: projects, tasks, milestones, timesheets, expenses, resource allocation, costing.
4. Procurement: vendors, purchase requests, approvals, purchase orders, goods receipts.
5. Inventory: products, categories, warehouses, stock levels, movements, adjustments, valuation.
6. Asset Management: assets, categories, assignment, location, depreciation, maintenance, lifecycle.
7. HR: employees, org structure, documents, attendance, leave, performance; payroll integration later.
8. CRM: leads, contacts, customers, companies, pipeline, activities, interaction history, quotations, contracts, support, analytics.
9. Analytics & Reporting: dashboards, reports, exports.

## MVP

- Authentication and authorization
- Organization management
- User and role management
- Customer and vendor management
- Project and task management
- Timesheets
- Expense management
- Basic invoice management
- Asset register
- Dashboard and basic reporting
- Audit logging

## Deferred

Full accounting automation, payroll engine, advanced tax automation, advanced inventory valuation, marketing automation, AI forecasting, complex workflow builder, and advanced BI.

## Non-negotiable correctness

- Finance must be designed around double-entry accounting, not a CRUD list of income and expenses.
- Posted journals must balance and become immutable; corrections use reversals.
- Inventory must be traceable through stock movements.
- Indonesian accounting and tax compliance require specialist review before official commercial claims.
- SaaS tenant isolation is a security property, not a UI feature.

## Delivery approach

Validate pilot workflows and acceptance criteria before assigning calendar estimates. Implement platform foundation, operational MVP, then finance correctness, procurement/inventory, CRM, and commercialization. See `ROADMAP.md`.
