"""Initial tenant database schema (all platform + business modules).

Revision ID: 0001_initial_tenant
Revises:
Create Date: 2026-12-29
"""
from __future__ import annotations

from alembic import op

from app.core.base import Base
from app.main import import_all_models

revision = "0001_initial_tenant"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    import_all_models()
    Base.metadata.create_all(bind=op.get_bind())


def downgrade() -> None:
    import_all_models()
    Base.metadata.drop_all(bind=op.get_bind())
