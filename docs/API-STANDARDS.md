# API Standards

- Business APIs use `/api/v1`.
- Use nouns for resources and HTTP methods for operations.
- Validate input with typed schemas.
- Use consistent pagination (`limit`, `cursor` or documented page model).
- Return stable error envelopes with machine-readable codes.
- Use appropriate HTTP status codes.
- Use idempotency keys for retry-sensitive create/payment operations where applicable.
- Never expose internal stack traces or secrets.
- Enforce authorization and tenant context server-side.
- Generate and review OpenAPI changes as part of API changes.
- Document filtering, sorting, timezone, currency, and decimal serialization.
