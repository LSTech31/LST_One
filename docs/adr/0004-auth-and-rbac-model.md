# ADR 0004: Authentication, RBAC, and Password Hashing

- Status: Accepted
- Date: 2026-12-29

## Decision
Use Python stdlib `hashlib.scrypt` with random per-user 16-byte salts and constant-time comparison (`hmac.compare_digest`) for password hashing, JWT access tokens (`PyJWT`) with short expiration, and hashed rotating refresh tokens stored in PostgreSQL (`refresh_tokens`). Enforce organization-scoped RBAC via `require_permissions(...)` on every protected backend endpoint.

## Rationale
`scrypt` is memory-hard and requires no external native build dependencies. Refresh token rotation and revocation enable safe session management without introducing Redis prematurely.
