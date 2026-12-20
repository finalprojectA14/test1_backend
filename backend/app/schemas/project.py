from datetime import date

from pydantic import Field, model_validator

from app.schemas.common import CamelModel, ProjectStatus, UTCDateTime


class ProjectOut(CamelModel):
    id: str
    title: str
    description: str
    team_id: str
    guide_id: str
    category: str
    status: ProjectStatus
    start_date: date
    end_date: date
    tech_stack: list[str] = []
    objectives: list[str] = []
    faculty_remarks: str = ""
    created_by: str | None = None
    created_at: UTCDateTime | None = None
    completed_at: UTCDateTime | None = None


class ProjectCreate(CamelModel):
    title: str = Field(min_length=4, max_length=120)
    description: str = Field(min_length=20, max_length=2000)
    team_id: str
    guide_id: str | None = None  # empty = the team's default guide
    category: str = Field(min_length=2, max_length=60)
    status: ProjectStatus = "Active"
    start_date: date
    end_date: date
    tech_stack: list[str] = Field(default_factory=list, max_length=30)
    objectives: list[str] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def _dates(self):
        if self.end_date < self.start_date:
            raise ValueError("The submission date must be after the start date")
        return self


class ProjectUpdate(CamelModel):
    """Partial update: only fields that are sent are changed."""

    title: str | None = Field(default=None, min_length=4, max_length=120)
    description: str | None = Field(default=None, min_length=20, max_length=2000)
    category: str | None = Field(default=None, min_length=2, max_length=60)
    guide_id: str | None = None
    status: ProjectStatus | None = None
    start_date: date | None = None
    end_date: date | None = None
    tech_stack: list[str] | None = Field(default=None, max_length=30)
    objectives: list[str] | None = Field(default=None, max_length=30)
    faculty_remarks: str | None = Field(default=None, max_length=1500)


class ProjectGuideUpdate(CamelModel):
    """Team leader or coordinator: the project's faculty guide."""

    guide_id: str
