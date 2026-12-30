"""Add chatbot_configs and chatbot_messages tables.

Revision ID: 0006_chatbot
Revises: 0005_kanban
Create Date: 2026-12-30
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0006_chatbot"
down_revision = "0005_kanban"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "chatbot_configs",
        sa.Column("id", sa.CHAR(length=36), primary_key=True),
        sa.Column("organization_id", sa.CHAR(length=36), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("provider_name", sa.String(length=80), nullable=False, server_default="builtin"),
        sa.Column("base_url", sa.String(length=500), nullable=True),
        sa.Column("model_name", sa.String(length=120), nullable=False, server_default="lst-erp-assistant"),
        sa.Column("api_key", sa.String(length=500), nullable=True),
        sa.Column("system_prompt", sa.Text(), nullable=True),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "chatbot_messages",
        sa.Column("id", sa.CHAR(length=36), primary_key=True),
        sa.Column("organization_id", sa.CHAR(length=36), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.CHAR(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("branch_id", sa.CHAR(length=36), sa.ForeignKey("branches.id", ondelete="SET NULL"), nullable=True),
        sa.Column("scope", sa.String(length=32), nullable=False, server_default="branch"),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("payload_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_chatbot_messages_organization_id", "chatbot_messages", ["organization_id"])
    op.create_index("ix_chatbot_messages_user_id", "chatbot_messages", ["user_id"])


def downgrade() -> None:
    op.drop_table("chatbot_messages")
    op.drop_table("chatbot_configs")
