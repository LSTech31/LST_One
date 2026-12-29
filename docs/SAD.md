# Software Architecture Document (SAD) — v0.1.0

## 1. Architecture overview

Use a modular monolith with clear domain boundaries. The web frontend calls the FastAPI backend through versioned REST APIs. The backend owns business rules, authorization, tenant resolution, and persistence.

## 2. Logical architecture

```text
Browser
  |
  v
Next.js Web UI
  |
  | HTTPS / REST
  v
FastAPI API
  |--------------------|
  v                    v
Tenant DB            Control DB
(PostgreSQL)         (PostgreSQL)
business data        SaaS registry/provisioning
```

`control-db` is optional and enabled only for SaaS mode. Self-hosted operation must not require it.

## 3. Backend module structure (target)

```text
apps/api/app/
  platform/
  modules/
    customers/
    vendors/
    projects/
    tasks/
    timesheets/
    expenses/
    invoicing/
    assets/
    finance/
    procurement/
    inventory/
    crm/
  shared/
  main.py
```

Within a mature domain, use:
- `domain/`: entities, value objects, domain rules.
- `application/`: use cases, orchestration, contracts.
- `infrastructure/`: SQLAlchemy mappings, repositories, external adapters.
- `presentation/`: FastAPI routers and request/response schemas.
- `tests/`: unit and integration tests.

Do not create empty layers mechanically for every tiny module. Apply structure when it improves separation and testability.

## 4. Tenancy

### Control plane
Stores tenant ID, tenant status, verified domain mappings, database allocation metadata, provisioning state, and platform administration data. It must not store ordinary tenant business transactions.

### Tenant data plane
Each SaaS tenant receives a logically separate PostgreSQL database. One PostgreSQL service may host multiple databases. Database credentials, connection pools, backup/restore, and migrations must be scoped safely.

### Request resolution
1. Normalize request host.
2. Resolve host against trusted control-plane domain mapping.
3. Authenticate user.
4. Verify user membership and tenant status.
5. Establish immutable request-scoped tenant context.
6. Route DB session to the correct tenant database.
7. Enforce authorization in application services.

Never accept a caller-selected database URL or arbitrary tenant identifier as trusted context.

## 5. Data principles

- UUID primary keys.
- `NUMERIC` / Python `Decimal` for money.
- Explicit ISO currency.
- UTC-aware timestamps.
- Foreign keys, unique constraints, check constraints, and transactions.
- Audit metadata for sensitive state changes.
- Accounting journal immutability after posting.
- Inventory movement ledger.

## 6. Docker deployment

Compose services:
- `web`: Next.js UI.
- `api`: FastAPI backend.
- `tenant-db`: PostgreSQL tenant data service.
- `control-db`: separate PostgreSQL service, profile `saas`.

The two DB services have independent named volumes and private networks. Neither database port is published by default. The API joins both DB networks, but only SaaS application logic should use the control database. Compose service names are the DNS hostnames.

This topology is a development foundation, not a production HA architecture. Production requires hardened secrets, TLS/reverse proxy, resource limits, backups, monitoring, patching, and tested recovery.

## 7. API design

Use `/api/v1/...` for business endpoints when introduced. Keep health endpoints operational and minimal. Define pagination, filtering, error shape, idempotency, and versioning consistently. OpenAPI is the contract source.

## 8. Security

- Backend authorization and least privilege.
- Secure password hashing and session/token lifecycle.
- CORS and trusted-host allowlists.
- Secrets outside images and source control.
- No public database exposure by default.
- Audit sensitive administrative and financial actions.
- Rate limiting and abuse controls before public SaaS launch.
- Tenant isolation tests.

## 9. Observability and operations

Structured logs, request IDs, health/readiness checks, metrics, database backup/restore, migration procedures, and incident runbooks are required before production.
