"""Add category_name, min_stock, and location to products for logistics UX.

Revision ID: 0002_inventory_logistics
Revises: 0001_initial_tenant
Create Date: 2026-12-30
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0002_inventory_logistics"
down_revision = "0001_initial_tenant"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "products",
        sa.Column("category_name", sa.String(length=80), nullable=False, server_default="Umum"),
    )
    op.add_column(
        "products",
        sa.Column("min_stock", sa.Integer(), nullable=False, server_default="5"),
    )
    op.add_column(
        "products",
        sa.Column("location", sa.String(length=120), nullable=False, server_default="-"),
    )


def downgrade() -> None:
    op.drop_column("products", "location")
    op.drop_column("products", "min_stock")
    op.drop_column("products", "category_name")
