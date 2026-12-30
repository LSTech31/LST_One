"""Add default_vendor_id FK on products linking Inventory to Vendors.

Revision ID: 0003_product_default_vendor
Revises: 0002_inventory_logistics
Create Date: 2026-12-30
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0003_product_default_vendor"
down_revision = "0002_inventory_logistics"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "products",
        sa.Column("default_vendor_id", sa.CHAR(length=36), nullable=True),
    )
    op.create_index("ix_products_default_vendor_id", "products", ["default_vendor_id"])
    op.create_foreign_key(
        "fk_products_default_vendor_id_vendors",
        "products",
        "vendors",
        ["default_vendor_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_products_default_vendor_id_vendors", "products", type_="foreignkey")
    op.drop_index("ix_products_default_vendor_id", table_name="products")
    op.drop_column("products", "default_vendor_id")
