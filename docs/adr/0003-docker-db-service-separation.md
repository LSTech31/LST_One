# ADR 0003: Separate Docker Database Services

- Status: Accepted
- Date: 2026-12-29

## Decision
Run tenant business PostgreSQL as `tenant-db` and SaaS control-plane PostgreSQL as `control-db`, each with independent named volumes and private Compose networks. `control-db` is behind the `saas` profile.

## Rationale
Separate service lifecycle, credentials, network access, and persistence boundaries. Do not create one PostgreSQL container per tenant by default; multiple tenant databases can live in the tenant PostgreSQL service.
