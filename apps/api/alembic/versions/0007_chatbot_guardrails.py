"""Add token budget and guardrail columns to chatbot_configs.

Revision ID: 0007_chatbot_guardrails
Revises: 0006_chatbot
Create Date: 2026-12-30
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0007_chatbot_guardrails"
down_revision = "0006_chatbot"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("chatbot_configs", sa.Column("max_tokens_per_reply", sa.Integer(), nullable=False, server_default="450"))
    op.add_column("chatbot_configs", sa.Column("daily_token_limit", sa.Integer(), nullable=False, server_default="50000"))
    op.add_column("chatbot_configs", sa.Column("tokens_used_today", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("chatbot_configs", sa.Column("usage_reset_date", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("chatbot_configs", "usage_reset_date")
    op.drop_column("chatbot_configs", "tokens_used_today")
    op.drop_column("chatbot_configs", "daily_token_limit")
    op.drop_column("chatbot_configs", "max_tokens_per_reply")
