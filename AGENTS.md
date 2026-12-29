# Instructions for AI Coding Agents

You are contributing to **LST Business Suite**, an ERP-first modular business platform. These instructions are mandatory unless the user explicitly approves a documented change.

## 1. Before acting

- Read `README.md`, `docs/MASTER.md`, `docs/PRD.md`, and `docs/SAD.md`.
- Read the relevant domain document and ADRs before editing architecture or data models.
- Inspect the existing repository and current implementation status. Do not assume a planned feature already exists.
- If requirements conflict, stop and explain the conflict. Do not silently invent product decisions.

## 2. Product identity

- Build a custom product. Odoo, ERPNext, and SuiteCRM may be studied as product references only; do not fork them or use their code as the core.
- ERP-first. CRM is a later domain expansion, not the first implementation priority.
- Support two deployment targets: Cloud SaaS and self-hosted.
- SaaS tenancy target: separate PostgreSQL database per tenant.
- White-label branding is tenant configuration, not a fork of business logic.
- Target market is general business. Keep domain design configurable without building a generic workflow engine prematurely.

## 3. Architecture rules

- Use a **modular monolith**. No microservices, service mesh, Kubernetes, or event-bus infrastructure unless an ADR is approved.
- Frontend: Next.js, TypeScript, Tailwind CSS, shadcn/ui.
- Backend: FastAPI, SQLAlchemy, Alembic, PostgreSQL, REST/OpenAPI.
- Deployment: Docker Compose.
- Tests: Pytest for backend and Playwright for browser-level flows.
- Redis is deferred. Do not add it just because it is common.
- Keep domain boundaries explicit. A domain must not write directly to another domain's tables.
- Cross-domain collaboration uses application services, defined contracts, or internal domain events.
- Keep business rules out of route handlers and UI components.

## 4. Tenancy and security

- Never trust tenant IDs supplied freely in request bodies, query parameters, or arbitrary headers.
- Resolve tenant context from a trusted host/domain registry and validate authenticated membership.
- Self-hosted mode must be able to run without the SaaS control plane.
- Control-plane data and tenant business data are separate concerns and use separate database services.
- Do not expose PostgreSQL ports publicly by default.
- Use least privilege, secure password hashing, explicit CORS/host allowlists, and safe secret handling.
- Enforce authorization on the backend for every protected operation.
- Add cross-tenant isolation tests before claiming SaaS readiness.
- Never log passwords, access tokens, secrets, or sensitive personal data.

## 5. Data and financial correctness

- Use UUIDs for externally visible identifiers unless an approved exception exists.
- Use `Decimal` in Python and `NUMERIC` in PostgreSQL for money. Never use float for monetary calculations.
- Store explicit ISO 4217 currency codes; do not assume all tenants use one currency.
- Store timestamps timezone-aware and normalize persisted instants to UTC.
- Use database constraints and transactions for invariants.
- Accounting must follow double-entry principles. A journal entry must balance before posting.
- Posted journals are immutable. Corrections use reversal entries and replacement entries.
- Stock movements form the inventory ledger. Do not mutate stock quantity without a traceable movement.
- Do not claim Indonesian tax/accounting compliance without qualified specialist review.

## 6. Implementation workflow

For each task:

1. Restate the goal and acceptance criteria briefly.
2. Identify affected domains, APIs, schema, permissions, and UI.
3. Propose the smallest maintainable implementation.
4. Implement in small, reviewable steps.
5. Add or update tests.
6. Run relevant format/lint/type/test/migration checks.
7. Update documentation and `docs/IMPLEMENTATION-STATUS.md`.
8. Summarize changed files, commands run, results, and remaining risks.

If a check cannot run, state that clearly. Never fabricate test results.

## 7. Database and migration safety

- Use Alembic for schema changes.
- Never edit an already-applied migration to change its historical meaning.
- Avoid destructive migrations. If unavoidable, document a backup and data migration plan.
- Test migrations from both an empty database and the previous supported revision where practical.
- Use explicit transaction boundaries for multi-record business operations.
- Do not run destructive commands such as `docker compose down -v` without explicit user approval.

## 8. API and frontend

- Keep API contracts explicit and versionable.
- Validate inputs at the API boundary; enforce business invariants in the application/domain layer.
- Return consistent error structures and appropriate HTTP status codes.
- Frontend is not a security boundary.
- Do not hardcode tenant branding, currency, timezone, or permissions.
- Provide loading, empty, error, and success states for user-facing workflows.
- Avoid premature abstraction and unnecessary dependencies.

## 9. Dependencies and licensing

- Prefer actively maintained dependencies with permissive licenses such as MIT, Apache-2.0, or BSD when practical.
- Review the actual license and transitive dependencies before adoption.
- Do not copy code or assets from reference ERP/CRM products.
- Track dependencies and generate an SBOM before commercial release.

## 10. Decision discipline

- Product or architecture changes that materially affect scope, tenancy, security, data model, or deployment require an ADR in `docs/adr/`.
- Do not silently change the selected stack.
- Do not add features outside MVP scope without explaining cost and trade-offs.
- If an important requirement is unknown, ask one focused question instead of guessing.
