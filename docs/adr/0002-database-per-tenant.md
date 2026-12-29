# ADR 0002: Database Per SaaS Tenant

- Status: Accepted
- Date: 2026-12-29

## Context
Tenant data isolation is a primary product requirement for Cloud SaaS. Self-hosted installations must remain independent from LST's control plane.

## Decision
Use a separate PostgreSQL database per SaaS tenant. A shared PostgreSQL service may host multiple tenant databases. Keep the SaaS control-plane database separate from tenant business databases. Self-hosted mode does not require the control plane.

## Consequences
Stronger logical isolation and tenant-specific backup/restore options, with added provisioning, migration orchestration, connection-pool, and operations complexity. Tenant routing must be trusted and tested.
