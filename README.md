# LST Business Suite

**Starter workspace v0.1.0** — ERP-first modular business platform, designed for Cloud SaaS and self-hosted deployment.

> Status: architecture and development scaffold. This repository is **not** a completed ERP, accounting, CRM, or production-ready SaaS platform.

## Product direction

- Custom implementation; Odoo, ERPNext, and SuiteCRM are references, not code foundations.
- Modular monolith; do not introduce microservices without an approved Architecture Decision Record (ADR).
- Frontend: Next.js + TypeScript + Tailwind CSS + shadcn/ui.
- Backend: FastAPI + SQLAlchemy + Alembic + PostgreSQL.
- API: REST with OpenAPI.
- Runtime: Docker Compose.
- Tests: Pytest and Playwright.
- Redis is deferred until a concrete requirement justifies it.

## Quick start

Requirements: Docker Engine and Docker Compose v2.

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
docker compose logs -f
```

Open:
- Web: http://localhost:3000
- API docs: http://localhost:8000/docs
- API health: http://localhost:8000/health

Stop containers (data volumes are retained):

```bash
docker compose down
```

Start the SaaS control-plane profile:

```bash
docker compose --profile saas up -d --build
```

**Warning:** `docker compose down -v` deletes database volumes and therefore destroys local database data. Do not use it unless you intentionally want a clean reset.

## Docker service separation

| Service | Responsibility | Database |
|---|---|---|
| `web` | Next.js UI | No direct DB access |
| `api` | FastAPI application | Connects to DB services |
| `tenant-db` | Tenant business data | PostgreSQL |
| `control-db` | SaaS tenant registry and provisioning metadata | Separate PostgreSQL; enabled with `saas` profile |

The database services are separate containers and separate data volumes. A single `tenant-db` PostgreSQL service can host multiple tenant databases. Database-per-tenant does **not** mean one container per tenant.

Inside Compose, use service DNS names (`tenant-db`, `control-db`), not `localhost`, for database connections. Database ports are not published to the host by default.

For self-hosted mode, the `control-db` service is not started. Initial self-hosted scope may support one organization per installation. SaaS tenant provisioning is a later milestone and must not be faked by accepting an arbitrary tenant ID from a request.

## Repository map

```text
.
├── AGENTS.md
├── README.md
├── CONTRIBUTING.md
├── compose.yaml
├── .env.example
├── apps/
│   ├── api/                 # FastAPI backend
│   └── web/                 # Next.js frontend
├── docs/
│   ├── MASTER.md
│   ├── PRD.md
│   ├── SAD.md
│   ├── DOMAIN-ARCHITECTURE.md
│   ├── DATA-MODEL.md
│   ├── ROADMAP.md
│   ├── SECURITY.md
│   ├── API-STANDARDS.md
│   ├── OPERATIONS.md
│   ├── AI-CONTEXT.md
│   ├── IMPLEMENTATION-STATUS.md
│   └── adr/
├── docker/
├── scripts/
└── tests/
```

## Development principles

1. Read `AGENTS.md` before changing code.
2. Read `docs/MASTER.md`, `docs/PRD.md`, and `docs/SAD.md` before designing a feature.
3. Keep domain boundaries explicit. Cross-domain changes go through application services/contracts or internal events.
4. Backend authorization is the security boundary. UI hiding is not authorization.
5. Use UUID identifiers, `Decimal`/PostgreSQL `NUMERIC` for money, explicit ISO currency, and timezone-aware UTC timestamps.
6. Posted accounting journals are immutable; correct them using reversal entries.
7. Stock changes must be represented by stock movements, not arbitrary quantity overwrites.
8. Add tests for business rules, permissions, tenant isolation, and failure paths.
9. Document material architectural changes as ADRs.
10. Do not claim a feature is complete unless implementation and tests support that claim.

## Current scope

The initial MVP is listed in `docs/PRD.md`. Full accounting automation, payroll engine, advanced tax automation, advanced inventory valuation, marketing automation, AI forecasting, and complex workflow builder are deferred.

## License

No project license has been selected yet. Do not assume this starter is open source or grant rights to redistribute it until a license is approved.
