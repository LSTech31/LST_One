# Security Baseline

## Identity and access
- Hash passwords using a modern password hashing algorithm (Argon2id preferred where operationally supported).
- Enforce backend authorization on every protected endpoint and use case.
- Define organization-scoped roles and permissions; avoid implicit superuser behavior.
- Protect session/token issuance, refresh, revocation, and expiry.

## Tenant isolation
- Resolve tenant from verified host/domain mapping.
- Validate active membership after authentication.
- Never trust arbitrary tenant IDs or database URLs from clients.
- Use scoped connection/session management.
- Test cross-tenant read, write, export, and object-reference attacks.

## Data protection
- Keep secrets in environment/secret manager, never source control.
- Redact credentials, tokens, and sensitive values from logs.
- Use TLS in production.
- Restrict database network access.
- Encrypt backups and test restoration.

## Application security
- Validate all inputs.
- Apply safe file upload constraints and malware scanning before production use.
- Use CORS and trusted-host allowlists.
- Add rate limits and abuse controls before public launch.
- Maintain dependency updates and vulnerability scanning.

## Release gate
Do not call the platform production-ready until security review, tenant-isolation tests, backup restore tests, monitoring, and incident response procedures are complete.
