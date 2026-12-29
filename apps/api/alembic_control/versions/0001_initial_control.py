"""Initial SaaS control-plane schema.

Revision ID: 0001_initial_control
Revises:
Create Date: 2026-12-29
"""
from __future__ import annotations

from alembic import op

from app.control_plane import router as _cp  # noqa: F401
from app.core.base import ControlBase

revision = "0001_initial_control"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    ControlBase.metadata.create_all(bind=op.get_bind())


def downgrade() -> None:
    ControlBase.metadata.drop_all(bind=op.get_bind())
