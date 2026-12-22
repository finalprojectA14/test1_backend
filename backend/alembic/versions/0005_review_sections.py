"""separate panel / guide / coordinator review sections, leader date requests

review_evaluations – one row per section (and per panel member) with its own marks and comments.
Existing marks (review_marks) and comments (reviews.comments) move into each review's
coordinator section, which the coordinator can correct. reviews.date_request_* hold an open
date request from the team leader.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-22
"""
import json
import secrets
from datetime import datetime, timezone
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import mysql

revision: str = "0005"
down_revision: Union[str, Sequence[str], None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

Timestamp = sa.DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql")


def upgrade() -> None:
    op.create_table(
        "review_evaluations",
        sa.Column("id", sa.String(length=40), nullable=False),
        sa.Column("review_id", sa.String(length=40), nullable=False),
        sa.Column("section", sa.String(length=20), nullable=False),
        sa.Column("slot", sa.String(length=40), nullable=False),
        sa.Column("evaluator_id", sa.String(length=40), nullable=True),
        sa.Column("marks", sa.JSON(), nullable=False),
        sa.Column("comments", sa.Text(), nullable=False),
        sa.Column("updated_by", sa.String(length=40), nullable=True),
        sa.Column("updated_at", Timestamp, nullable=False),
        sa.ForeignKeyConstraint(["review_id"], ["reviews.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["evaluator_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("review_id", "slot", name="uq_review_evaluations_slot"),
    )
    op.create_index(op.f("ix_review_evaluations_review_id"), "review_evaluations", ["review_id"], unique=False)
    op.add_column("reviews", sa.Column("date_request_date", sa.Date(), nullable=True))
    op.add_column("reviews", sa.Column("date_request_note", sa.String(length=500), nullable=False, server_default=""))
    op.add_column("reviews", sa.Column("date_request_by", sa.String(length=40), nullable=True))
    op.add_column("reviews", sa.Column("date_request_at", Timestamp, nullable=True))
    op.create_foreign_key(op.f("reviews_ibfk_date_request_by"), "reviews", "users", ["date_request_by"], ["id"], ondelete="SET NULL")

    # Move existing marks and comments into the coordinator section.
    conn = op.get_bind()
    marks: dict[str, list] = {}
    for review_id, user_id, score in conn.execute(sa.text("SELECT review_id, user_id, score FROM review_marks")):
        marks.setdefault(review_id, []).append({"userId": user_id, "score": score})
    evals = sa.table(
        "review_evaluations", sa.column("id"), sa.column("review_id"), sa.column("section"), sa.column("slot"),
        sa.column("evaluator_id"), sa.column("marks", sa.JSON), sa.column("comments"), sa.column("updated_by"), sa.column("updated_at"),
    )
    rows = []
    for review_id, comments, created_by, updated_at in conn.execute(sa.text("SELECT id, comments, created_by, updated_at FROM reviews")):
        if marks.get(review_id) or (comments or "").strip():
            rows.append({
                "id": f"ev-{secrets.token_hex(6)}", "review_id": review_id, "section": "coordinator", "slot": "coordinator",
                "evaluator_id": None, "marks": marks.get(review_id, []), "comments": comments or "", "updated_by": created_by,
                "updated_at": updated_at or datetime.now(timezone.utc).replace(tzinfo=None),
            })
    if rows:
        op.bulk_insert(evals, rows)

    op.drop_table("review_marks")
    op.drop_column("reviews", "comments")


def downgrade() -> None:
    # Only the coordinator section can go back into the single set of marks and comments.
    op.add_column("reviews", sa.Column("comments", sa.Text(), nullable=True))
    op.create_table(
        "review_marks",
        sa.Column("review_id", sa.String(length=40), nullable=False),
        sa.Column("user_id", sa.String(length=40), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.ForeignKeyConstraint(["review_id"], ["reviews.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("review_id", "user_id"),
    )
    conn = op.get_bind()
    conn.execute(sa.text("UPDATE reviews SET comments = ''"))
    for review_id, raw, comments in conn.execute(sa.text("SELECT review_id, marks, comments FROM review_evaluations WHERE section = 'coordinator'")).fetchall():
        conn.execute(sa.text("UPDATE reviews SET comments = :c WHERE id = :id"), {"c": comments or "", "id": review_id})
        for m in (json.loads(raw) if isinstance(raw, str) else raw) or []:
            conn.execute(sa.text("INSERT INTO review_marks (review_id, user_id, score) VALUES (:r, :u, :s)"), {"r": review_id, "u": m["userId"], "s": m["score"]})
    conn.execute(sa.text("UPDATE reviews SET status = 'Scheduled' WHERE status = 'Requested'"))
    op.alter_column("reviews", "comments", existing_type=sa.Text(), nullable=False)
    op.drop_constraint(op.f("reviews_ibfk_date_request_by"), "reviews", type_="foreignkey")
    op.drop_column("reviews", "date_request_at")
    op.drop_column("reviews", "date_request_by")
    op.drop_column("reviews", "date_request_note")
    op.drop_column("reviews", "date_request_date")
    op.drop_index(op.f("ix_review_evaluations_review_id"), table_name="review_evaluations")
    op.drop_table("review_evaluations")
