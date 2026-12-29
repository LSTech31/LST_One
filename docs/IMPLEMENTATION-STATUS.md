# Implementation Status

Last updated: 2026-12-29 (branch `dev`).

## Implemented in v0.2.0

### Platform Core & Security
- [x] FastAPI modular monolith with structured JSON logging, request ID middleware, and consistent error envelopes.
- [x] Auth lifecycle: register, login, JWT access tokens, rotating hashed refresh tokens, logout, `/auth/me`.
- [x] Password hashing with salted `hashlib.scrypt` and constant-time comparison.
- [x] Organization-scoped RBAC with 40 permissions and 6 default seeded roles (`Owner`, `Administrator`, `Finance Manager`, `Operations Manager`, `Employee`, `Sales`).
- [x] Organization profile, branches, departments, users, roles, audit logs, notifications, approvals, and document metadata endpoints.
- [x] White-label branding configuration (`/api/v1/branding` + public endpoint) applied dynamically in the Next.js UI via CSS custom properties.

### Business Domain Modules (Backend + Frontend)
- [x] Customers & Vendors (shared counterparty directory).
- [x] Finance & Accounting: Chart of Accounts (with default seed), Fiscal Periods (open/close), double-entry Journal Entries (balanced validation, immutability after posting, reversal entries), Trial Balance, Profit & Loss, Balance Sheet.
- [x] Projects & Operations: Projects, Tasks, Timesheets (approval), Project Profitability combining labor cost, expenses, and billed invoices.
- [x] Expenses: submit, approve (auto-posts double-entry JE), reject, reimburse (auto-posts clearing JE).
- [x] Invoicing: draft invoices with tax lines, issue (auto-posts AR/Revenue/Tax JE), idempotent customer payments (auto-posts Cash/AR JE), void.
- [x] Inventory: Product Categories, Products, Warehouses, append-only Stock Movement ledger (prevents negative stock), Inventory Valuation.
- [x] Procurement: Purchase Requests (approval), Purchase Orders (approval), Goods Receipts (atomically records inbound stock movements + Inventory/AP JE).
- [x] Asset Management: asset register, assignment history, maintenance logs, straight-line monthly depreciation (auto-posts Depreciation JE).
- [x] Human Resources: employees, attendance records, leave requests (approval), performance reviews.
- [x] CRM: leads (convert to Customer), opportunities pipeline, quotations (accept converts to Project), support tickets.
- [x] Analytics & Reporting: cross-domain executive dashboard KPIs and CSV export (`/api/v1/analytics/exports/invoices.csv`).

### Multi-tenancy, SaaS Control Plane & Migrations
- [x] Separate SQLAlchemy `ControlBase` and `alembic_control/` migration tree for SaaS control-plane DB (`tenants`, `tenant_domains`, `tenant_database_registry`, `tenant_provisioning_jobs`).
- [x] Tenant DB `alembic/` initial migration covering all tenant tables.
- [x] Self-hosted deployment works cleanly without `control-db`.
- [x] Cross-organization isolation & RBAC tests.

### CI/CD
- [x] Enterprise path-based GitHub Actions CI pipeline (`.github/workflows/ci.yml`) on `[self-hosted, erp]` runner with backend/frontend change detection and `ci-gate`.

## Remaining Production / External Gates
- [ ] Full Playwright E2E browser suite against live Docker Compose PostgreSQL stack.
- [ ] Specialist review of Indonesian accounting and tax compliance before commercial claims.
- [ ] Production TLS reverse proxy, secret manager integration, automated PostgreSQL backups & restore drills, and rate limiting.
- [ ] Live SaaS PostgreSQL database auto-creator worker (currently queues idempotent `TenantProvisioningJob` records in `control-db`).
- [ ] Binary file upload storage backend (S3/R2/local signed URLs) for `documents` metadata records.
