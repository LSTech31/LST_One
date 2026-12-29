.PHONY: up down logs ps build test-api test-web migrate migrate-control

up:
	docker compose up -d --build

build:
	docker compose build

down:
	docker compose down

logs:
	docker compose logs -f

ps:
	docker compose ps

test-api:
	cd apps/api && pytest -v

test-web:
	cd apps/web && npm run typecheck && npm test && npm run build

migrate:
	docker compose exec api alembic upgrade head

migrate-control:
	docker compose exec api alembic -c alembic_control.ini upgrade head
