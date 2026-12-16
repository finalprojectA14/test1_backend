"""Project review meetings (Review 0 … Final Review).

Who may do what (see services/access.py):
  view                                  – anyone who can see the project (team, guide, panel, coordinator)
  create / edit details, files, changes – coordinator, the team's guide, the team leader
  marks, maximum marks, delete          – coordinator, the team's guide
"""
from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.errors import AppError
from app.db.base import new_id, utcnow
from app.models import REVIEW_LOAD_OPTIONS, Project, Review, ReviewAttachment, ReviewMark, ReviewRequirement, Team, User
from app.schemas.common import OkResponse
from app.schemas.review import AttachmentOut, MarkOut, RequirementOut, ReviewCreate, ReviewOut, ReviewUpdate
from app.services import access, files
from app.services.events import log_activity, notify

router = APIRouter(prefix="/reviews", tags=["reviews"])
ATTACHMENT_KINDS = {"Presentation", "Report", "Abstract", "Minutes of meeting", "Other"}


# ---------- helpers ----------

def review_out(r: Review) -> ReviewOut:
    return ReviewOut(
        id=r.id, project_id=r.project_id, stage=r.stage, status=r.status, date=r.meeting_date, mode=r.mode, venue=r.venue or "",
        panel_ids=r.panel_ids or [], external_panel=r.external_panel or [], max_marks=r.max_marks,
        marks=[MarkOut(user_id=m.user_id, score=m.score) for m in r.marks],
        comments=r.comments or "",
        requirement_changes=[RequirementOut(id=q.id, text=q.text, done=q.done) for q in r.requirement_changes],
        attachments=[
            AttachmentOut(id=a.id, name=a.name, size=a.size, type=a.content_type, kind=a.kind, uploaded_by=a.uploaded_by,
                          uploaded_at=a.uploaded_at, stored=bool(a.stored_path))
            for a in r.attachments
        ],
        summary=r.summary or "", created_by=r.created_by, created_at=r.created_at, updated_at=r.updated_at,
    )


def _get_review(db, review_id: str) -> Review:
    review = db.get(Review, review_id, options=REVIEW_LOAD_OPTIONS)
    if not review:
        raise AppError("Review not found.", 404)
    return review


def _viewable(db, user: User, review_id: str) -> tuple[Review, Project, Team]:
    review = _get_review(db, review_id)
    project = access.get_project_or_404(db, review.project_id)
    if project.team_id not in access.visible_team_ids(db, user):
        raise AppError("Review not found.", 404)
    return review, project, access.team_of_project(db, project)


def _editable(db, user: User, review_id: str) -> tuple[Review, Project, Team]:
    review, project, team = _viewable(db, user, review_id)
    if not access.can_edit_review(user, team):
        raise AppError("Only the team leader, the guide and the project coordinator can change reviews.", 403)
    return review, project, team


def _apply(db, review: Review, body, team: Team, user: User, creating: bool) -> None:
    grader = access.can_grade_review(user, team)
    if body.marks is not None and not grader:
        raise AppError("Only the faculty guide or the project coordinator can enter marks.", 403)
    if not creating and not grader and body.max_marks != review.max_marks:
        raise AppError("Only the faculty guide or the project coordinator can change the maximum marks.", 403)

    panel_ids = list(dict.fromkeys(p for p in body.panel_ids if p))
    if panel_ids:
        valid = set(db.scalars(select(User.id).where(User.id.in_(panel_ids), User.role.in_(("panel", "faculty")))))
        if len(valid) != len(panel_ids):
            raise AppError("Panel members must be panel or faculty accounts.", 422)

    review.stage = body.stage
    review.status = body.status
    review.meeting_date = body.date
    review.mode = body.mode
    review.venue = body.venue.strip()
    review.panel_ids = panel_ids
    review.external_panel = [n.strip()[:120] for n in body.external_panel if n.strip()]
    review.max_marks = body.max_marks
    review.comments = body.comments.strip()
    review.summary = body.summary.strip()

    # Requirement changes: keep ids of existing rows, give new rows server ids.
    existing = {q.id for q in review.requirement_changes}
    review.requirement_changes.clear()
    db.flush()
    for i, q in enumerate(x for x in body.requirement_changes if x.text.strip()):
        review.requirement_changes.append(
            ReviewRequirement(id=q.id if q.id in existing else new_id("rc"), text=q.text.strip(), done=q.done, position=i)
        )

    if body.marks is not None:
        member_ids = {m.user_id for m in team.members}
        scores: dict[str, float] = {}
        for m in body.marks:
            if m.user_id not in member_ids:
                raise AppError("Marks can only be given to members of the team.", 422)
            if m.score > body.max_marks:
                raise AppError(f"Marks must be between 0 and {body.max_marks:g}.", 422)
            scores[m.user_id] = m.score
        review.marks.clear()
        db.flush()
        review.marks.extend(ReviewMark(user_id=uid, score=score) for uid, score in scores.items())
    elif any(m.score > body.max_marks for m in review.marks):
        raise AppError("Existing marks are higher than the new maximum.", 422)
    review.updated_at = utcnow()


def _ensure_stage_free(db, project_id: str, stage: str, review_id: str | None = None) -> None:
    q = select(Review.id).where(Review.project_id == project_id, Review.stage == stage)
    if review_id:
        q = q.where(Review.id != review_id)
    if db.scalar(q):
        raise AppError(f"{stage} already exists for this project.", 409)


def _notify_all(db, team: Team, actor_id: str, *, title: str, message: str, link: str) -> None:
    """Tell the team, its guide, its panel and coordinators (not the actor)."""
    coordinators = set(db.scalars(select(User.id).where(User.role == "coordinator", User.is_active.is_(True))))
    ids = {m.user_id for m in team.members} | {team.faculty_id} | set(team.panel_ids) | coordinators
    for uid in ids - {actor_id, None}:
        notify(db, user_id=uid, title=title, message=message, type="review", link=link)


# ---------- routes ----------

@router.get("", response_model=list[ReviewOut])
def list_reviews(db: DB, user: CurrentUser):
    project_ids = access.visible_project_ids(db, user)
    if not project_ids:
        return []
    reviews = db.scalars(select(Review).where(Review.project_id.in_(project_ids)).options(*REVIEW_LOAD_OPTIONS).order_by(Review.meeting_date.desc()))
    return [review_out(r) for r in reviews]


@router.get("/{review_id}", response_model=ReviewOut)
def get_review(review_id: str, db: DB, user: CurrentUser):
    return review_out(_viewable(db, user, review_id)[0])


@router.post("", response_model=ReviewOut, status_code=201)
def create_review(body: ReviewCreate, db: DB, user: CurrentUser):
    project = access.get_project_or_404(db, body.project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    if not access.can_edit_review(user, team):
        raise AppError("Only the team leader, the guide and the project coordinator can add reviews.", 403)
    _ensure_stage_free(db, project.id, body.stage)
    review = Review(project_id=project.id, created_by=user.id, created_at=utcnow())
    db.add(review)
    _apply(db, review, body, team, user, creating=True)
    db.flush()
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"added {review.stage} meeting details for “{project.title}”")
    _notify_all(
        db, team, user.id, link=f"reviews/{review.id}",
        title=f"{review.stage} {'recorded' if review.status == 'Completed' else 'scheduled'}",
        message=f"{review.stage} for “{project.title}” on {review.meeting_date.isoformat()}.",
    )
    db.commit()
    return review_out(_get_review(db, review.id))


@router.put("/{review_id}", response_model=ReviewOut)
def update_review(review_id: str, body: ReviewUpdate, db: DB, user: CurrentUser):
    review, project, team = _editable(db, user, review_id)
    _ensure_stage_free(db, project.id, body.stage, review.id)
    was_completed = review.status == "Completed"
    _apply(db, review, body, team, user, creating=False)
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"updated {review.stage} details for “{project.title}”")
    if not was_completed and review.status == "Completed":
        _notify_all(db, team, user.id, link=f"reviews/{review.id}", title=f"{review.stage} completed",
                    message=f"Marks, comments and the summary for {review.stage} of “{project.title}” are available.")
    db.commit()
    return review_out(_get_review(db, review.id))


@router.delete("/{review_id}", response_model=OkResponse)
def delete_review(review_id: str, db: DB, user: CurrentUser):
    review, project, team = _viewable(db, user, review_id)
    if not access.can_grade_review(user, team):
        raise AppError("Only the faculty guide or the project coordinator can delete a review.", 403)
    stage = review.stage
    db.delete(review)
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"deleted {stage} of “{project.title}”")
    db.commit()
    files.delete_task_folder(files.review_folder(review_id))
    return OkResponse(message="Review deleted.")


@router.post("/{review_id}/requirements/{requirement_id}/toggle", response_model=ReviewOut)
def toggle_requirement(review_id: str, requirement_id: str, db: DB, user: CurrentUser):
    review, project, _team = _editable(db, user, review_id)
    req = next((q for q in review.requirement_changes if q.id == requirement_id), None)
    if not req:
        raise AppError("Requirement change not found.", 404)
    req.done = not req.done
    review.updated_at = utcnow()
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"marked a {review.stage} requirement change as {'done' if req.done else 'pending'}")
    db.commit()
    return review_out(_get_review(db, review.id))


@router.post("/{review_id}/attachments", response_model=ReviewOut, status_code=201)
async def add_attachment(review_id: str, db: DB, user: CurrentUser, file: UploadFile = File(...), kind: str = Form(default="Other")):
    review, project, _team = _editable(db, user, review_id)
    if kind not in ATTACHMENT_KINDS:
        raise AppError("Choose a valid file type.", 422)
    name, rel, size, content_type = await files.save_upload(files.review_folder(review.id), file)
    review.attachments.append(ReviewAttachment(name=name, stored_path=rel, size=size, content_type=content_type, kind=kind, uploaded_by=user.id))
    review.updated_at = utcnow()
    log_activity(db, user_id=user.id, project_id=project.id, type="evidence", message=f"attached “{name}” to {review.stage}")
    db.commit()
    return review_out(_get_review(db, review.id))


@router.get("/{review_id}/attachments/{attachment_id}")
def download_attachment(review_id: str, attachment_id: str, db: DB, user: CurrentUser):
    review, _project, _team = _viewable(db, user, review_id)
    att = next((a for a in review.attachments if a.id == attachment_id), None)
    if not att:
        raise AppError("File not found.", 404)
    if not att.stored_path:
        raise AppError("Only the details of this sample file were saved – there is no file to download.", 404)
    path = files.absolute_path(att.stored_path)
    if not path.is_file():
        raise AppError("The file is missing on the server.", 404)
    return FileResponse(path, media_type=att.content_type, filename=att.name, content_disposition_type="inline" if att.content_type == "application/pdf" else "attachment")


@router.delete("/{review_id}/attachments/{attachment_id}", response_model=ReviewOut)
def remove_attachment(review_id: str, attachment_id: str, db: DB, user: CurrentUser):
    review, project, _team = _editable(db, user, review_id)
    att = next((a for a in review.attachments if a.id == attachment_id), None)
    if not att:
        raise AppError("File not found.", 404)
    stored, name = att.stored_path, att.name
    review.attachments.remove(att)
    log_activity(db, user_id=user.id, project_id=project.id, type="evidence", message=f"removed “{name}” from {review.stage}")
    db.commit()
    files.delete_file(stored)
    return review_out(_get_review(db, review.id))
