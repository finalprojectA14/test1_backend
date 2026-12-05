"""microsecond timestamps

Stores timestamps as DATETIME(6) on MySQL so events created within the same second keep their order
(notifications, activity history, comments).

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-05
"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy.dialects import mysql

revision: str = "0002"
down_revision: Union[str, Sequence[str], None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (table, column, nullable)
COLUMNS = [
    ("users", "joined_at", False),
    ("teams", "created_at", False),
    ("team_members", "joined_at", False),
    ("projects", "created_at", False),
    ("projects", "completed_at", True),
    ("tasks", "created_at", False),
    ("tasks", "updated_at", False),
    ("tasks", "completed_at", True),
    ("evidence", "uploaded_at", False),
    ("evidence", "reviewed_at", True),
    ("comments", "created_at", False),
    ("activities", "created_at", False),
    ("notifications", "created_at", False),
    ("password_reset_tokens", "expires_at", False),
    ("password_reset_tokens", "created_at", False),
]


def _alter(fsp: int) -> None:
    if op.get_bind().dialect.name != "mysql":
        return
    for table, column, nullable in COLUMNS:
        op.alter_column(table, column, type_=mysql.DATETIME(fsp=fsp), existing_type=mysql.DATETIME(fsp=6 - fsp), existing_nullable=nullable)


def upgrade() -> None:
    _alter(6)


def downgrade() -> None:
    _alter(0)
