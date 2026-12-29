from __future__ import annotations

import os
import tempfile

import pytest
from fastapi.testclient import TestClient

from app.control_plane import router as _cp  # noqa: F401
from app.core.base import Base, ControlBase
from app.core.database import (
    get_control_engine,
    get_tenant_engine,
    override_control_database,
    override_tenant_database,
)
from app.main import app, import_all_models


@pytest.fixture()
def client():
    tmp_dir = tempfile.mkdtemp(prefix="lst_test_")
    tenant_db_url = f"sqlite:///{os.path.join(tmp_dir, 'tenant.db')}"
    control_db_url = f"sqlite:///{os.path.join(tmp_dir, 'control.db')}"

    override_tenant_database(tenant_db_url)
    override_control_database(control_db_url)

    import_all_models()
    Base.metadata.create_all(bind=get_tenant_engine())
    ControlBase.metadata.create_all(bind=get_control_engine())

    with TestClient(app) as tc:
        yield tc
