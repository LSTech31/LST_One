from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.control_plane import router as control_plane_module
from app.core.base import Base
from app.core.config import get_settings
from app.core.database import get_tenant_engine
from app.core.errors import register_exception_handlers
from app.core.logging import RequestContextMiddleware, configure_logging
from app.modules import (
    analytics,
    assets,
    chatbot,
    crm,
    customers,
    expenses,
    finance,
    hr,
    inventory,
    invoicing,
    kanban,
    procurement,
    projects,
    vendors,
    webhooks,
)
from app.platform import api_keys as platform_api_keys
from app.platform import router as platform_router


def import_all_models() -> None:
    """Ensure every tenant SQLAlchemy model is registered on Base.metadata."""
    _ = (
        platform_router,
        platform_api_keys,
        customers,
        vendors,
        finance,
        projects,
        expenses,
        invoicing,
        inventory,
        procurement,
        assets,
        hr,
        crm,
        kanban,
        chatbot,
        analytics,
        webhooks,
        control_plane_module,
    )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)
    import_all_models()
    # Keep dev startup smooth when pointing at an empty SQLite or fresh dev DB
    if settings.app_env == "development" and settings.tenant_database_url.startswith("sqlite"):
        Base.metadata.create_all(bind=get_tenant_engine())
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    import_all_models()

    application = FastAPI(
        title=f"{settings.app_name} API",
        version="0.2.0",
        description="Modular-monolith ERP-first business platform API.",
        lifespan=lifespan,
    )

    register_exception_handlers(application)
    application.add_middleware(RequestContextMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.get("/health", tags=["Operations"])
    def health() -> dict[str, str]:
        return {
            "status": "ok",
            "service": "lst-business-suite-api",
            "mode": settings.deployment_mode,
        }

    @application.get("/ready", tags=["Operations"])
    def ready() -> dict[str, str]:
        with get_tenant_engine().connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "ready", "database": "ok"}

    @application.get("/", tags=["Meta"])
    def root() -> dict[str, str]:
        return {
            "message": f"{settings.app_name} API",
            "version": "0.2.0",
            "docs": "/docs",
            "mode": settings.deployment_mode,
        }

    application.include_router(platform_router.router)
    application.include_router(platform_api_keys.router)
    application.include_router(customers.router)
    application.include_router(vendors.router)
    application.include_router(finance.router)
    application.include_router(projects.router)
    application.include_router(expenses.router)
    application.include_router(invoicing.router)
    application.include_router(inventory.router)
    application.include_router(procurement.router)
    application.include_router(assets.router)
    application.include_router(hr.router)
    application.include_router(crm.router)
    application.include_router(kanban.router)
    application.include_router(chatbot.router)
    application.include_router(analytics.router)
    application.include_router(webhooks.router)
    application.include_router(control_plane_module.router)

    return application


app = create_app()
