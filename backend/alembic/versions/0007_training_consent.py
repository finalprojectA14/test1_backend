"""opt-in consent to use a user's records for training the prediction models

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-30
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import mysql

revision: str = "0007"
down_revision: str | Sequence[str] | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

Timestamp = sa.DateTime().with_variant(mysql.DATETIME(fsp=6), "mysql")


def upgrade() -> None:
    op.add_column("users", sa.Column("training_consent", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("users", sa.Column("training_consent_at", Timestamp, nullable=True))


def downgrade() -> None:
    op.drop_column("users", "training_consent_at")
    op.drop_column("users", "training_consent")
