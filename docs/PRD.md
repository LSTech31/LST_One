# Product Requirements Document (PRD) — v0.1.0

## 1. Purpose

Define the initial product scope for LST Business Suite, an ERP-first business platform for general businesses. The system is intended to support cloud SaaS and self-hosted deployments with configurable white-label branding.

## 2. Goals

- Centralize core business operations in one application.
- Provide reliable organization, user, permission, project, expense, asset, and invoice workflows.
- Establish a foundation for finance, procurement, inventory, and CRM.
- Support isolated tenant data in SaaS mode.
- Keep self-hosted deployments independent from LST's SaaS control plane.

## 3. Users and roles

Initial personas:
- Business owner / executive: overview, approvals, reports.
- Administrator: organization setup, users, roles, settings.
- Finance staff: expenses, invoices, payments, later accounting.
- Operations / project manager: projects, tasks, timesheets, resource view.
- Employee / contributor: assigned tasks, timesheets, expense submissions.
- Asset custodian: asset assignment and lifecycle updates.
- Sales / customer-facing staff: customer and vendor records initially; CRM pipeline later.

Exact permissions must be finalized in a permission matrix before implementation of protected workflows.

## 4. MVP functional requirements

### Platform foundation
- Sign in and sign out securely.
- Manage organization profile and basic settings.
- Manage users, roles, and permissions.
- Record security-relevant administrative actions in audit logs.
- Provide consistent application navigation and dashboard shell.

### Customers and vendors
- Create, view, update, archive customer and vendor records.
- Validate required fields and prevent accidental duplicate records where practical.
- Track creation/update metadata.

### Projects and tasks
- Create projects with status, dates, owner, and customer association where applicable.
- Create and assign tasks with status, priority, and due date.
- Track project milestones in a later MVP iteration if acceptance criteria require it.

### Timesheets
- Record work duration against a project/task and date.
- Validate duration and prevent invalid or overlapping entries according to approved policy.
- Support review/approval before billable use.

### Expenses
- Submit expenses with amount, currency, date, category, description, and optional receipt.
- Support approval status and audit trail.
- Use decimal-safe money handling.

### Basic invoices
- Create invoice documents with customer, line items, totals, currency, issue date, due date, and status.
- Distinguish draft, issued, partially paid, paid, voided/credited states as designed.
- Do not present this as a complete accounting ledger until the finance domain is implemented.

### Asset management
- Register assets with category, serial/reference, acquisition data, current custodian, and location.
- Track assignment and lifecycle history.
- Depreciation engine is deferred.

### Dashboard and reporting
- Show role-appropriate operational summaries.
- Provide basic filters and export requirements after pilot validation.
- Do not expose data outside the user's authorized organization/tenant.

## 5. Non-functional requirements

- Backend authorization for every protected operation.
- Tenant isolation in SaaS mode.
- Auditability for sensitive changes.
- Transactional consistency for financial and inventory operations.
- Responsive web UI.
- Observable health and structured logs.
- Backup and restore procedures documented before production.
- Avoid unnecessary dependencies and premature distributed architecture.

## 6. SaaS and self-hosted requirements

SaaS:
- Trusted tenant resolution using domain registry.
- Separate database per tenant.
- Control plane stores tenant registry, domain mapping, database allocation metadata, provisioning state, and platform administration data.
- Provisioning must be idempotent and recoverable.

Self-hosted:
- Core business operation must not depend on the LST cloud control plane.
- Initial self-hosted release may support one organization per installation.
- Tenant database remains a distinct service from the application.

## 7. White-label requirements

Per-tenant configuration may include application/company name, logo, favicon, theme colors, login branding, email/document branding, footer/copyright, and custom domain. Branding must not fork business logic or security behavior.

## 8. Out of scope for MVP

Payroll engine, advanced tax automation, complete accounting automation, advanced inventory valuation, marketing automation, AI forecasting, complex workflow designer, and advanced BI.

## 9. Acceptance approach

Each feature requires:
- User story and explicit acceptance criteria.
- Permission matrix coverage.
- API contract and validation rules.
- Database constraints and migration plan.
- Automated tests for success, invalid input, denied access, and failure/retry behavior.
- Documentation and operational impact assessment.

## 10. Risks

- ERP scope can expand indefinitely: control scope using pilot workflows.
- Accounting and tax correctness require specialist validation.
- Tenant isolation failures can expose customer data: test isolation at database and API boundaries.
- White-label complexity can leak into business logic: keep branding in configuration.
- Small team capacity: avoid calendar promises until pilot scope and delivery capacity are known.
