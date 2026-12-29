# ADR 0001: Modular Monolith

- Status: Accepted
- Date: 2026-12-29

## Context
The product is being built by a small team and has multiple business domains. Distributed services would add deployment, observability, and data consistency costs before scale or team boundaries justify them.

## Decision
Start as a modular monolith with explicit bounded contexts, domain ownership, and application-level contracts.

## Consequences
Simpler local development and deployment. Strong discipline is required to prevent domain coupling. Revisit only when measurable scaling or independent deployment needs justify it.
