# Contributing

## Local setup

```bash
cp .env.example .env
docker compose up -d --build
```

Backend commands (inside API container):

```bash
docker compose exec api pytest
docker compose exec api alembic upgrade head
```

Frontend checks:

```bash
docker compose exec web npm run lint
docker compose exec web npm run build
```

## Change checklist

- [ ] Requirement and acceptance criteria are clear.
- [ ] Domain ownership is respected.
- [ ] Authorization is enforced by the backend.
- [ ] Tenant context is resolved safely.
- [ ] Database constraints and transaction behavior are considered.
- [ ] Tests cover success, validation, permission denial, and failure paths.
- [ ] Alembic migration is reversible or has a documented recovery strategy.
- [ ] API and product docs are updated.
- [ ] Implementation status is updated.
- [ ] No secrets or local data are committed.

Use conventional commits where practical: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`.
