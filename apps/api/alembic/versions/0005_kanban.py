"""Add kanban_stages, kanban_tags, kanban_tickets, and kanban_comments tables.

Revision ID: 0005_kanban
Revises: 0004_api_keys
Create Date: 2026-12-30
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0005_kanban"
down_revision = "0004_api_keys"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "kanban_stages",
        sa.Column("id", sa.CHAR(length=36), primary_key=True),
        sa.Column("organization_id", sa.CHAR(length=36), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("is_done", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "key", name="uq_kanban_stage_org_key"),
    )
    op.create_index("ix_kanban_stages_organization_id", "kanban_stages", ["organization_id"])

    op.create_table(
        "kanban_tags",
        sa.Column("id", sa.CHAR(length=36), primary_key=True),
        sa.Column("organization_id", sa.CHAR(length=36), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=64), nullable=False),
        sa.Column("color", sa.String(length=16), nullable=False, server_default="#007b91"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "name", name="uq_kanban_tag_org_name"),
    )
    op.create_index("ix_kanban_tags_organization_id", "kanban_tags", ["organization_id"])

    op.create_table(
        "kanban_tickets",
        sa.Column("id", sa.CHAR(length=36), primary_key=True),
        sa.Column("organization_id", sa.CHAR(length=36), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ticket_code", sa.String(length=32), nullable=False),
        sa.Column("subject", sa.String(length=240), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("stage_key", sa.String(length=64), nullable=False, server_default="backlog"),
        sa.Column("priority", sa.String(length=48), nullable=False, server_default="3. Normal (Sedang)"),
        sa.Column("manhours", sa.Numeric(18, 4), nullable=False, server_default="1.0000"),
        sa.Column("client_name", sa.String(length=200), nullable=True),
        sa.Column("product_name", sa.String(length=200), nullable=True),
        sa.Column("project_name", sa.String(length=200), nullable=True),
        sa.Column("division", sa.String(length=100), nullable=True),
        sa.Column("sprint", sa.String(length=100), nullable=True),
        sa.Column("repeat_rule", sa.String(length=64), nullable=False, server_default="Does not repeat"),
        sa.Column("labels", sa.JSON(), nullable=False),
        sa.Column("attachment_url", sa.String(length=500), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("done_date", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reported_by_id", sa.CHAR(length=36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("assignee_id", sa.CHAR(length=36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "ticket_code", name="uq_kanban_ticket_code"),
    )
    op.create_index("ix_kanban_tickets_organization_id", "kanban_tickets", ["organization_id"])
    op.create_index("ix_kanban_tickets_stage_key", "kanban_tickets", ["stage_key"])
    op.create_index("ix_kanban_tickets_assignee_id", "kanban_tickets", ["assignee_id"])

    op.create_table(
        "kanban_comments",
        sa.Column("id", sa.CHAR(length=36), primary_key=True),
        sa.Column("organization_id", sa.CHAR(length=36), sa.ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ticket_id", sa.CHAR(length=36), sa.ForeignKey("kanban_tickets.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", sa.CHAR(length=36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("comment_type", sa.String(length=32), nullable=False, server_default="note"),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_kanban_comments_ticket_id", "kanban_comments", ["ticket_id"])


def downgrade() -> None:
    op.drop_table("kanban_comments")
    op.drop_table("kanban_tickets")
    op.drop_table("kanban_tags")
    op.drop_table("kanban_stages")
