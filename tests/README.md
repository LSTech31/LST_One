# Test Strategy

- Unit tests: domain rules and pure functions.
- Integration tests: repositories, transactions, migrations, and database constraints.
- API tests: validation, permissions, error handling, and tenant isolation.
- End-to-end tests: critical browser workflows with Playwright.
- Security tests: cross-tenant access, IDOR, privilege escalation, and secret leakage.
- Migration tests: fresh database and supported upgrade path.

A passing health endpoint is not evidence that ERP features are implemented.
