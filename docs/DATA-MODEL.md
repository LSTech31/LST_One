# Data Model & ERD Planning

This is a conceptual starting point, not a final physical schema. Final ERD must be reviewed before migrations are written.

## Platform Core
- Organization(id, name, legal_name, timezone, base_currency, status)
- User(id, email, password_hash, status)
- Membership(id, user_id, organization_id, status)
- Role(id, organization_id, name)
- Permission(id, key, description)
- RolePermission(role_id, permission_id)
- UserRole(user_id, organization_id, role_id)
- AuditLog(id, actor_id, action, resource_type, resource_id, metadata, created_at)

## Operations
- Customer(id, organization_id, name, status, ...)
- Vendor(id, organization_id, name, status, ...)
- Project(id, organization_id, customer_id?, name, status, start_date?, end_date?)
- Task(id, project_id, title, assignee_id?, status, priority, due_date?)
- Timesheet(id, user_id, project_id, task_id?, work_date, duration_minutes, approval_status)
- Expense(id, submitter_id, category_id, amount NUMERIC, currency, expense_date, status)
- Invoice(id, customer_id, number, currency, issue_date, due_date, status)
- InvoiceLine(id, invoice_id, description, quantity, unit_price NUMERIC, tax_code?)

## Assets
- Asset(id, organization_id, category_id, asset_tag, name, serial_number?, status)
- AssetAssignment(id, asset_id, custodian_id, location_id, assigned_at, returned_at?)

## Finance (later)
- Account(id, organization_id, code, name, account_type, is_active)
- JournalEntry(id, organization_id, journal_number, entry_date, status, posted_at?)
- JournalLine(id, journal_entry_id, account_id, debit NUMERIC, credit NUMERIC, currency)
- FiscalPeriod(id, organization_id, starts_on, ends_on, status)

## SaaS control plane (separate database)
- Tenant(id, slug, status, database_key, created_at)
- TenantDomain(id, tenant_id, hostname, verified_at, is_primary)
- TenantProvisioningJob(id, tenant_id, state, attempt_count, last_error)
- TenantDatabaseRegistry(id, tenant_id, secret_reference, region, status)

## Important constraints

- Monetary columns use NUMERIC and application Decimal.
- Every tenant-owned record must be scoped to its tenant database and organization.
- Unique business numbers are scoped appropriately (e.g. organization + invoice number).
- Posted journal entries must balance: total debit equals total credit.
- Journal lines cannot be edited after posting.
- Inventory movements are append-only corrections/reversals, not silent quantity edits.
- Add indexes based on actual query patterns and explain plans.
