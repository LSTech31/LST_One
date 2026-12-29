# AI Agent Context

## One-paragraph summary

Build LST Business Suite as a custom ERP-first modular monolith for general businesses. Use Next.js/TypeScript for the web UI and FastAPI/SQLAlchemy/Alembic/PostgreSQL for the backend. Support SaaS with a separate database per tenant and self-hosted operation independent of the SaaS control plane. White-label is configuration. Start with platform foundation and operations MVP; finance must later follow double-entry accounting.

## Current truth

The included code is only a bootstrap: a minimal FastAPI health endpoint, a minimal Next.js landing page, and a Docker Compose topology. No authentication, ERP workflows, tenant resolver, migrations, RBAC, or business modules are implemented.

## Key constraints

- Keep database services separate: `tenant-db` and optional SaaS `control-db`.
- Do not add microservices or Redis without an ADR.
- Do not use float for money.
- Do not treat invoice CRUD as a full accounting system.
- Do not claim compliance without specialist review.
- Never trust a client-supplied tenant identifier.
- Do not expose database ports by default.
