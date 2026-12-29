# Operations Guide

## Local development

```bash
cp .env.example .env
docker compose up -d --build
docker compose ps
docker compose logs -f api
```

## Database separation

- `tenant-db` stores tenant business data.
- `control-db` stores SaaS registry/provisioning data and is enabled with `--profile saas`.
- They have separate volumes and private networks.
- The API uses service DNS names, never `localhost`, to connect from inside containers.
- The web container must not connect directly to PostgreSQL.

## Useful commands

```bash
docker compose up -d --build
docker compose --profile saas up -d --build
docker compose ps
docker compose logs -f
docker compose logs -f api
docker compose down
```

`docker compose down` retains named volumes. `docker compose down -v` deletes them. Treat the latter as destructive.

## Before production

- Replace all sample credentials.
- Use a secret manager or deployment secret mechanism.
- Put a TLS reverse proxy in front of web/API.
- Do not publish database ports.
- Configure resource limits and restart policies.
- Configure backups and test restore.
- Establish migration/rollback procedures.
- Add metrics, alerts, log retention, and incident runbooks.
- Run security and tenant isolation tests.
