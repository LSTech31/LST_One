# Domain Architecture

## Bounded contexts

| Domain | Owns | Examples |
|---|---|---|
| Platform Core | identity and organization configuration | users, roles, branches, settings, audit |
| Customers & Vendors | business counterparties | customer, vendor, contact |
| Projects & Operations | delivery work | projects, tasks, milestones, timesheets |
| Expenses | expense lifecycle | submission, approval, receipt |
| Invoicing | customer billing documents | invoice, line item, status |
| Finance | accounting records | accounts, journals, AR/AP, payments |
| Procurement | purchasing | request, approval, PO, receipt |
| Inventory | stock ledger | warehouse, product, movement |
| Assets | owned resources | asset, assignment, maintenance |
| CRM | prospect and sales engagement | lead, pipeline, activity, quotation |
| Analytics | read models and reporting | dashboards, exports |

## Boundary rules

- Each domain owns its tables and invariants.
- Other domains must not write directly into a domain's tables.
- Cross-domain operations use application-level contracts or internal events.
- Keep a clear distinction between an invoice document and posted accounting entries.
- Keep asset acquisition, depreciation, and expense recognition aligned with Finance through explicit contracts.
- Reporting may use read models, but must respect tenant and permission scope.

## Suggested dependency direction

Platform Core provides identity, organization, permission, audit, and tenant context primitives. Business domains depend on these contracts, not on internal implementation details of one another. Analytics consumes approved domain outputs.
