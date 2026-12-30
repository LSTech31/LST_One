from __future__ import annotations

from collections.abc import Generator
from threading import RLock

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.errors import AppError

_lock = RLock()
_tenant_engines: dict[str, Engine] = {}
_tenant_sessionmakers: dict[str, sessionmaker[Session]] = {}
_control_engine: Engine | None = None
_control_sessionmaker: sessionmaker[Session] | None = None


def _build_engine(database_url: str) -> Engine:
    kwargs: dict = {"future": True, "pool_pre_ping": True}
    if database_url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
    engine = create_engine(database_url, **kwargs)
    if database_url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
    return engine


def get_tenant_engine(database_url: str | None = None) -> Engine:
    settings = get_settings()
    url = database_url or settings.tenant_database_url
    with _lock:
        if url not in _tenant_engines:
            _tenant_engines[url] = _build_engine(url)
            _tenant_sessionmakers[url] = sessionmaker(
                bind=_tenant_engines[url], autoflush=False, autocommit=False, expire_on_commit=False
            )
        return _tenant_engines[url]


def get_tenant_sessionmaker(database_url: str | None = None) -> sessionmaker[Session]:
    settings = get_settings()
    url = database_url or settings.tenant_database_url
    with _lock:
        if url not in _tenant_sessionmakers:
            get_tenant_engine(url)
        return _tenant_sessionmakers[url]


def override_tenant_database(database_url: str) -> None:
    """Used in tests to bind a deterministic database URL cleanly."""
    with _lock:
        _tenant_engines.clear()
        _tenant_sessionmakers.clear()
    settings = get_settings()
    object.__setattr__(settings, "tenant_database_url", database_url)
    get_tenant_engine(database_url)


def get_control_engine() -> Engine:
    global _control_engine, _control_sessionmaker
    settings = get_settings()
    if not settings.control_database_url:
        raise AppError(
            "CONTROL_PLANE_DISABLED",
            "SaaS control plane database is not configured in this deployment.",
            status_code=503,
        )
    with _lock:
        if _control_engine is None:
            _control_engine = _build_engine(settings.control_database_url)
            _control_sessionmaker = sessionmaker(
                bind=_control_engine, autoflush=False, autocommit=False, expire_on_commit=False
            )
        return _control_engine


def override_control_database(database_url: str) -> None:
    global _control_engine, _control_sessionmaker
    settings = get_settings()
    object.__setattr__(settings, "control_database_url", database_url)
    with _lock:
        _control_engine = _build_engine(database_url)
        _control_sessionmaker = sessionmaker(
            bind=_control_engine, autoflush=False, autocommit=False, expire_on_commit=False
        )


def get_db() -> Generator[Session, None, None]:
    session_local = get_tenant_sessionmaker()
    db = session_local()
    try:
        yield db
    finally:
        db.close()


def get_control_db() -> Generator[Session, None, None]:
    get_control_engine()
    assert _control_sessionmaker is not None
    db = _control_sessionmaker()
    try:
        yield db
    finally:
        db.close()
