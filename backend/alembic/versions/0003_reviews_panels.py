"""project reviews, review panels and panel suggestions

Adds the coordinator / panel features:
  team_panel_members   – review panel of each team (assigned by the coordinator)
  reviews              – review meetings, Review 0 … Final Review, one per stage per project
  review_marks         – marks per team member
  review_requirements  – requirement changes requested in a review
  review_attachments   – PDFs and other files of a review
  suggestions          – panel suggestions (team-wide or private to the leader / one member)

Roles "coordinator" and "panel" need no schema change (users.role is a short string).

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-16
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import mysql

revision: str = "0003"
down_revision: Union[str, Sequence[str], None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TS = sa.DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql")
ID = sa.String(length=40)


def upgrade() -> None:
    op.create_table(
        "team_panel_members",
        sa.Column("team_id", ID, sa.ForeignKey("teams.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", ID, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("position", sa.Integer(), nullable=False),
    )
    op.create_index("ix_team_panel_members_user_id", "team_panel_members", ["user_id"])

    op.create_table(
        "reviews",
        sa.Column("id", ID, primary_key=True),
        sa.Column("project_id", ID, sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("stage", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("mode", sa.String(length=10), nullable=False),
        sa.Column("venue", sa.String(length=120), nullable=False),
        sa.Column("panel_ids", sa.JSON(), nullable=False),
        sa.Column("external_panel", sa.JSON(), nullable=False),
        sa.Column("max_marks", sa.Float(), nullable=False),
        sa.Column("comments", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("created_by", ID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", TS, nullable=False),
        sa.Column("updated_at", TS, nullable=False),
        sa.UniqueConstraint("project_id", "stage", name="uq_reviews_project_stage"),
    )
    op.create_index("ix_reviews_project_id", "reviews", ["project_id"])

    op.create_table(
        "review_marks",
        sa.Column("review_id", ID, sa.ForeignKey("reviews.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", ID, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("score", sa.Float(), nullable=False),
    )

    op.create_table(
        "review_requirements",
        sa.Column("id", ID, primary_key=True),
        sa.Column("review_id", ID, sa.ForeignKey("reviews.id", ondelete="CASCADE"), nullable=False),
        sa.Column("text", sa.String(length=300), nullable=False),
        sa.Column("done", sa.Boolean(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
    )
    op.create_index("ix_review_requirements_review_id", "review_requirements", ["review_id"])

    op.create_table(
        "review_attachments",
        sa.Column("id", ID, primary_key=True),
        sa.Column("review_id", ID, sa.ForeignKey("reviews.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("stored_path", sa.String(length=255), nullable=True),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("kind", sa.String(length=40), nullable=False),
        sa.Column("uploaded_by", ID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("uploaded_at", TS, nullable=False),
    )
    op.create_index("ix_review_attachments_review_id", "review_attachments", ["review_id"])

    op.create_table(
        "suggestions",
        sa.Column("id", ID, primary_key=True),
        sa.Column("project_id", ID, sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=False),
        sa.Column("team_id", ID, sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False),
        sa.Column("author_id", ID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("visibility", sa.String(length=10), nullable=False),
        sa.Column("recipient_id", ID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("acknowledged", sa.Boolean(), nullable=False),
        sa.Column("acknowledged_by", ID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("acknowledged_at", TS, nullable=True),
        sa.Column("created_at", TS, nullable=False),
    )
    for col in ("project_id", "team_id", "author_id", "recipient_id"):
        op.create_index(f"ix_suggestions_{col}", "suggestions", [col])


def downgrade() -> None:
    for table in ("suggestions", "review_attachments", "review_requirements", "review_marks", "reviews", "team_panel_members"):
        op.drop_table(table)
