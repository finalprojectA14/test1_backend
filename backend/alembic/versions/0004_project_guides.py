"""per-project faculty guides

projects.guide_id – the faculty member guiding the project. Existing projects get their
team's guide, which from now on is only the team's default guide for new projects.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-20
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: Union[str, Sequence[str], None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("projects", sa.Column("guide_id", sa.String(length=40), nullable=True))
    op.execute("UPDATE projects SET guide_id = (SELECT teams.faculty_id FROM teams WHERE teams.id = projects.team_id)")
    op.alter_column("projects", "guide_id", existing_type=sa.String(length=40), nullable=False)
    op.create_index(op.f("ix_projects_guide_id"), "projects", ["guide_id"], unique=False)
    op.create_foreign_key(op.f("projects_ibfk_guide"), "projects", "users", ["guide_id"], ["id"])


def downgrade() -> None:
    op.drop_constraint(op.f("projects_ibfk_guide"), "projects", type_="foreignkey")
    op.drop_index(op.f("ix_projects_guide_id"), table_name="projects")
    op.drop_column("projects", "guide_id")
