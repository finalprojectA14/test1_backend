"""SQLAlchemy ORM models – one class per MySQL table.

String primary keys keep IDs identical in shape to the frontend's (e.g. "u1", "k-3f9a1c2b7d4e").
Enumerated values (roles, statuses, priorities) are stored as short strings and validated by Pydantic.
"""
from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.mysql import DATETIME as MYSQL_DATETIME
from sqlalchemy.orm import Mapped, mapped_column, relationship, selectinload

from app.db.base import Base, new_id, utcnow

ID = String(40)
# Microsecond precision on MySQL so events created in the same second keep their order.
Timestamp = DateTime().with_variant(MYSQL_DATETIME(fsp=6), "mysql")


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("u"))
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(190), unique=True, index=True)
    password_hash: Mapped[str | None] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(20), index=True)  # student | leader | faculty | coordinator | panel
    department: Mapped[str] = mapped_column(String(120), default="")
    roll_no: Mapped[str] = mapped_column(String(40), default="")
    designation: Mapped[str] = mapped_column(String(120), default="")
    phone: Mapped[str] = mapped_column(String(30), default="")
    bio: Mapped[str] = mapped_column(String(300), default="")
    skills: Mapped[list] = mapped_column(JSON, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Opt-in: the user agrees that their finished project records may train the prediction models.
    training_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    training_consent_at: Mapped[datetime | None] = mapped_column(Timestamp)
    joined_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)


class Team(Base):
    __tablename__ = "teams"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("t"))
    name: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(String(300), default="")
    leader_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    faculty_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)

    members: Mapped[list["TeamMember"]] = relationship(back_populates="team", cascade="all, delete-orphan", order_by="TeamMember.joined_at")
    panel_links: Mapped[list["TeamPanelMember"]] = relationship(cascade="all, delete-orphan", order_by="TeamPanelMember.position")

    @property
    def panel_ids(self) -> list[str]:
        return [p.user_id for p in self.panel_links]


class TeamPanelMember(Base):
    """Review panel member assigned to a team by the project coordinator (view progress + suggestions only)."""

    __tablename__ = "team_panel_members"

    team_id: Mapped[str] = mapped_column(ForeignKey("teams.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    position: Mapped[int] = mapped_column(Integer, default=0)


class TeamMember(Base):
    __tablename__ = "team_members"

    team_id: Mapped[str] = mapped_column(ForeignKey("teams.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True)
    role: Mapped[str] = mapped_column(String(60))
    joined_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)

    team: Mapped[Team] = relationship(back_populates="members")


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("p"))
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text)
    team_id: Mapped[str] = mapped_column(ForeignKey("teams.id"), index=True)
    # The project's faculty guide. A team's faculty_id is only its default guide for new projects.
    guide_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    category: Mapped[str] = mapped_column(String(60))
    status: Mapped[str] = mapped_column(String(20), default="Active")
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    tech_stack: Mapped[list] = mapped_column(JSON, default=list)
    objectives: Mapped[list] = mapped_column(JSON, default=list)
    faculty_remarks: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(Timestamp)


class TaskDependency(Base):
    __tablename__ = "task_dependencies"

    task_id: Mapped[str] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True)
    depends_on_id: Mapped[str] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), primary_key=True, index=True)


class Task(Base):
    __tablename__ = "tasks"
    __table_args__ = (Index("ix_tasks_project_status", "project_id", "status"),)

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("k"))
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    assignee_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    priority: Mapped[str] = mapped_column(String(10), default="Medium")
    deadline: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(20), default="To Do")
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(Timestamp)

    subtasks: Mapped[list["Subtask"]] = relationship(cascade="all, delete-orphan", order_by="Subtask.position")
    evidence: Mapped[list["Evidence"]] = relationship(cascade="all, delete-orphan", order_by="Evidence.uploaded_at")
    comments: Mapped[list["Comment"]] = relationship(cascade="all, delete-orphan", order_by="Comment.created_at")
    dependency_links: Mapped[list[TaskDependency]] = relationship(
        foreign_keys=[TaskDependency.task_id], cascade="all, delete-orphan", primaryjoin="Task.id == TaskDependency.task_id"
    )

    @property
    def dependency_ids(self) -> list[str]:
        return [d.depends_on_id for d in self.dependency_links]


class Subtask(Base):
    __tablename__ = "subtasks"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("s"))
    task_id: Mapped[str] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120))
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    position: Mapped[int] = mapped_column(Integer, default=0)


class Evidence(Base):
    __tablename__ = "evidence"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("e"))
    task_id: Mapped[str] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    uploaded_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    stored_path: Mapped[str | None] = mapped_column(String(255))  # relative to UPLOAD_DIR; null for link-only evidence
    size: Mapped[int] = mapped_column(Integer, default=0)
    content_type: Mapped[str] = mapped_column(String(120), default="application/octet-stream")
    note: Mapped[str] = mapped_column(String(300), default="")
    link: Mapped[str] = mapped_column(String(500), default="")
    uploaded_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)
    review_status: Mapped[str] = mapped_column(String(20), default="Pending", index=True)
    review_comment: Mapped[str] = mapped_column(Text, default="")
    reviewed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(Timestamp)


class Comment(Base):
    __tablename__ = "comments"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("c"))
    task_id: Mapped[str] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)


class Activity(Base):
    """Append-only history. project_id/task_id are plain columns (no FK) so history survives deletions."""

    __tablename__ = "activities"
    __table_args__ = (Index("ix_activities_project_created", "project_id", "created_at"),)

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("a"))
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    project_id: Mapped[str | None] = mapped_column(ID)
    task_id: Mapped[str | None] = mapped_column(ID, index=True)
    type: Mapped[str] = mapped_column(String(20))
    message: Mapped[str] = mapped_column(String(400))
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow, index=True)


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (Index("ix_notifications_user_created", "user_id", "created_at"),)

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("n"))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(120))
    message: Mapped[str] = mapped_column(String(400))
    type: Mapped[str] = mapped_column(String(20), default="info")
    link: Mapped[str] = mapped_column(String(200), default="")
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"
    __table_args__ = (UniqueConstraint("token_hash"),)

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("r"))
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(Timestamp)
    used: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)


class Review(Base):
    """A project review meeting: Review 0 … Final Review (one per stage per project).

    status 'Requested' = asked for by the team leader, not yet scheduled by the coordinator.
    date_request_* = an open date request from the team leader (cleared when the coordinator decides).
    """

    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("project_id", "stage", name="uq_reviews_project_stage"),)

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("r"))
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    stage: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default="Scheduled")
    meeting_date: Mapped[date] = mapped_column("date", Date)
    mode: Mapped[str] = mapped_column(String(10), default="Offline")
    venue: Mapped[str] = mapped_column(String(120), default="")
    panel_ids: Mapped[list] = mapped_column(JSON, default=list)  # user ids of panel members present
    external_panel: Mapped[list] = mapped_column(JSON, default=list)  # names of examiners without an account
    max_marks: Mapped[float] = mapped_column(Float, default=10)  # per section
    summary: Mapped[str] = mapped_column(Text, default="")
    date_request_date: Mapped[date | None] = mapped_column(Date)
    date_request_note: Mapped[str] = mapped_column(String(500), default="")
    date_request_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    date_request_at: Mapped[datetime | None] = mapped_column(Timestamp)
    created_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)

    evaluations: Mapped[list["ReviewEvaluation"]] = relationship(cascade="all, delete-orphan", order_by="ReviewEvaluation.id")
    requirement_changes: Mapped[list["ReviewRequirement"]] = relationship(cascade="all, delete-orphan", order_by="ReviewRequirement.position")
    attachments: Mapped[list["ReviewAttachment"]] = relationship(cascade="all, delete-orphan", order_by="ReviewAttachment.uploaded_at")


class ReviewEvaluation(Base):
    """One section of a review, with its own marks and comments.

    section 'panel' – one row per panel member (slot = that member's user id)
    section 'guide' – the project's guide (slot = 'guide')
    section 'coordinator' – the project coordinator (slot = 'coordinator')
    Only the owner, or the coordinator to correct it, may change a row.
    """

    __tablename__ = "review_evaluations"
    __table_args__ = (UniqueConstraint("review_id", "slot", name="uq_review_evaluations_slot"),)

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("ev"))
    review_id: Mapped[str] = mapped_column(ForeignKey("reviews.id", ondelete="CASCADE"), index=True)
    section: Mapped[str] = mapped_column(String(20))
    slot: Mapped[str] = mapped_column(String(40))
    evaluator_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    marks: Mapped[list] = mapped_column(JSON, default=list)  # [{"userId": ..., "score": ...}]
    comments: Mapped[str] = mapped_column(Text, default="")
    updated_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)


class ReviewRequirement(Base):
    """A requirement change requested by the panel; the team ticks it off when done."""

    __tablename__ = "review_requirements"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("rc"))
    review_id: Mapped[str] = mapped_column(ForeignKey("reviews.id", ondelete="CASCADE"), index=True)
    text: Mapped[str] = mapped_column(String(300))
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    position: Mapped[int] = mapped_column(Integer, default=0)


class ReviewAttachment(Base):
    __tablename__ = "review_attachments"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("ra"))
    review_id: Mapped[str] = mapped_column(ForeignKey("reviews.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    stored_path: Mapped[str | None] = mapped_column(String(255))  # relative to UPLOAD_DIR; null for sample metadata
    size: Mapped[int] = mapped_column(Integer, default=0)
    content_type: Mapped[str] = mapped_column(String(120), default="application/octet-stream")
    kind: Mapped[str] = mapped_column(String(40), default="Other")
    uploaded_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    uploaded_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)


class Suggestion(Base):
    """Panel suggestion: team-wide, or private to the leader / one member (recipient_id)."""

    __tablename__ = "suggestions"

    id: Mapped[str] = mapped_column(ID, primary_key=True, default=lambda: new_id("sg"))
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    team_id: Mapped[str] = mapped_column(ForeignKey("teams.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    visibility: Mapped[str] = mapped_column(String(10))  # team | leader | member
    recipient_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    text: Mapped[str] = mapped_column(Text)
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    acknowledged_by: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    acknowledged_at: Mapped[datetime | None] = mapped_column(Timestamp)
    created_at: Mapped[datetime] = mapped_column(Timestamp, default=utcnow)


REVIEW_LOAD_OPTIONS = (
    selectinload(Review.evaluations),
    selectinload(Review.requirement_changes),
    selectinload(Review.attachments),
)

# Load a task's children in 4 batched queries for any number of tasks (avoids N+1 queries).
TASK_LOAD_OPTIONS = (
    selectinload(Task.subtasks),
    selectinload(Task.evidence),
    selectinload(Task.comments),
    selectinload(Task.dependency_links),
)


class AiUsage(Base):
    """Writing-help drafts per user per day, for the daily limit."""

    __tablename__ = "ai_usage"
    __table_args__ = (UniqueConstraint("user_id", "day", name="uq_ai_usage_user_day"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    day: Mapped[date] = mapped_column(Date)
    count: Mapped[int] = mapped_column(Integer, default=0)
