"""Project review meetings (Review 0 … Final Review).

Who may do what (see services/access.py):
  view                                    – anyone who can see the project (team, guide, panel, coordinator)
  request a review / another date         – the team leader (coordinators and the project's guide are notified)
  schedule, edit details, accept dates,
  delete                                  – the coordinator only
  upload files, tick requirement changes  – the team leader and the coordinator
  marks and comments                      – three separate sections: each panel member their own, the project's
                                            guide the guide section, the coordinator the coordinator section;
                                            the coordinator may correct any section
  withdraw a request that is still open   – the team leader
"""
from fastapi import APIRouter, File, Form, UploadFile
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.errors import AppError
from app.db.base import new_id, utcnow
from app.models import REVIEW_LOAD_OPTIONS, Project, Review, ReviewAttachment, ReviewEvaluation, ReviewRequirement, Team, User
from app.schemas.common import OkResponse
from app.schemas.common import EvaluationSection
from app.schemas.review import (
    AttachmentOut, DateRequestIn, DateRequestOut, DateRequestResolve, EvaluationIn, EvaluationOut, MarkOut,
    RequirementOut, ReviewCreate, ReviewOut, ReviewRequestIn, ReviewUpdate,
)
from app.services import access, files
from app.services.events import log_activity, notify

router = APIRouter(prefix="/reviews", tags=["reviews"])
ATTACHMENT_KINDS = {"Presentation", "Report", "Abstract", "Minutes of meeting", "Other"}


# ---------- helpers ----------

def review_out(r: Review) -> ReviewOut:
    return ReviewOut(
        id=r.id, project_id=r.project_id, stage=r.stage, status=r.status, date=r.meeting_date, mode=r.mode, venue=r.venue or "",
        panel_ids=r.panel_ids or [], external_panel=r.external_panel or [], max_marks=r.max_marks,
        evaluations=[
            EvaluationOut(id=e.id, section=e.section, evaluator_id=e.evaluator_id, comments=e.comments or "",
                          marks=[MarkOut(user_id=m["userId"], score=m["score"]) for m in (e.marks or [])],
                          updated_by=e.updated_by, updated_at=e.updated_at)
            for e in r.evaluations
        ],
        date_request=DateRequestOut(date=r.date_request_date, note=r.date_request_note or "", requested_by=r.date_request_by,
                                    requested_at=r.date_request_at) if r.date_request_date else None,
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
    if not access.can_view_project(db, user, project):
        raise AppError("Review not found.", 404)
    return review, project, access.team_of_project(db, project)


def _coordinator(db, user: User, review_id: str) -> tuple[Review, Project, Team]:
    review, project, team = _viewable(db, user, review_id)
    if not access.can_schedule_review(user):
        raise AppError("Only the project coordinator arranges reviews and changes their details.", 403)
    return review, project, team


def _clear_date_request(review: Review) -> None:
    review.date_request_date = None
    review.date_request_note = ""
    review.date_request_by = None
    review.date_request_at = None


def _apply(db, review: Review, body) -> None:
    panel_ids = list(dict.fromkeys(p for p in body.panel_ids if p))
    if panel_ids:
        valid = set(db.scalars(select(User.id).where(User.id.in_(panel_ids), User.role.in_(("panel", "faculty")))))
        if len(valid) != len(panel_ids):
            raise AppError("Panel members must be panel or faculty accounts.", 422)
    highest = max((m["score"] for e in review.evaluations for m in (e.marks or [])), default=0)
    if highest > body.max_marks:
        raise AppError(f"Marks up to {highest:g} are already entered. Use a maximum of at least {highest:g}.", 422)

    review.stage = body.stage
    review.status = body.status
    review.meeting_date = body.date
    review.mode = body.mode
    review.venue = body.venue.strip()
    review.panel_ids = panel_ids
    review.external_panel = [n.strip()[:120] for n in body.external_panel if n.strip()]
    review.max_marks = body.max_marks
    review.summary = body.summary.strip()

    # Requirement changes: keep ids of existing rows, give new rows server ids.
    existing = {q.id for q in review.requirement_changes}
    review.requirement_changes.clear()
    db.flush()
    for i, q in enumerate(x for x in body.requirement_changes if x.text.strip()):
        review.requirement_changes.append(
            ReviewRequirement(id=q.id if q.id in existing else new_id("rc"), text=q.text.strip(), done=q.done, position=i)
        )
    review.updated_at = utcnow()


def _ensure_stage_free(db, project_id: str, stage: str, review_id: str | None = None) -> None:
    q = select(Review.id).where(Review.project_id == project_id, Review.stage == stage)
    if review_id:
        q = q.where(Review.id != review_id)
    if db.scalar(q):
        raise AppError(f"{stage} already exists for this project.", 409)


def _notify_coordinators_and_guide(db, project: Project, actor_id: str, *, title: str, message: str, link: str) -> None:
    """A date request from the team leader goes to the coordinators and to the project's guide."""
    coordinators = set(db.scalars(select(User.id).where(User.role == "coordinator", User.is_active.is_(True))))
    for uid in (coordinators | {project.guide_id}) - {actor_id, None}:
        notify(db, user_id=uid, title=title, message=message, type="review", link=link)


def _notify_all(db, team: Team, project: Project, actor_id: str, *, title: str, message: str, link: str) -> None:
    """Tell the team, the project's guide, the team's panel and coordinators (not the actor)."""
    coordinators = set(db.scalars(select(User.id).where(User.role == "coordinator", User.is_active.is_(True))))
    ids = {m.user_id for m in team.members} | {project.guide_id} | set(team.panel_ids) | coordinators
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
    """The coordinator schedules a review."""
    project = access.get_project_or_404(db, body.project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    if not access.can_schedule_review(user):
        raise AppError("Only the project coordinator schedules reviews. Team leaders can request one.", 403)
    _ensure_stage_free(db, project.id, body.stage)
    review = Review(project_id=project.id, created_by=user.id, created_at=utcnow())
    db.add(review)
    _apply(db, review, body)
    db.flush()
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"scheduled {review.stage} for “{project.title}”")
    _notify_all(
        db, team, project, user.id, link=f"reviews/{review.id}",
        title=f"{review.stage} {'recorded' if review.status == 'Completed' else 'scheduled'}",
        message=f"{review.stage} for “{project.title}” on {review.meeting_date.isoformat()}.",
    )
    db.commit()
    return review_out(_get_review(db, review.id))


@router.post("/request", response_model=ReviewOut, status_code=201)
def request_review(body: ReviewRequestIn, db: DB, user: CurrentUser):
    """The team leader asks the coordinator for a review on a preferred date."""
    project = access.get_project_or_404(db, body.project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    if not access.can_request_review(user, team):
        raise AppError("Only the team leader can request a review for this project.", 403)
    if body.date < utcnow().date():
        raise AppError("Choose today or a later date.", 422)
    _ensure_stage_free(db, project.id, body.stage)
    now = utcnow()
    review = Review(
        project_id=project.id, stage=body.stage, status="Requested", meeting_date=body.date, mode=body.mode, venue="",
        panel_ids=list(team.panel_ids), external_panel=[], max_marks=10, summary="",
        date_request_date=body.date, date_request_note=body.note.strip(), date_request_by=user.id, date_request_at=now,
        created_by=user.id, created_at=now, updated_at=now,
    )
    db.add(review)
    db.flush()
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"requested {review.stage} for “{project.title}” on {body.date.isoformat()}")
    _notify_coordinators_and_guide(db, project, user.id, link=f"reviews/{review.id}", title=f"{review.stage} requested",
                                   message=f"{user.name} asked for {review.stage} of “{project.title}” on {body.date.isoformat()}.")
    db.commit()
    return review_out(_get_review(db, review.id))


@router.post("/{review_id}/date-request", response_model=ReviewOut)
def request_date(review_id: str, body: DateRequestIn, db: DB, user: CurrentUser):
    """The team leader asks for a different date for a review."""
    review, project, team = _viewable(db, user, review_id)
    if not access.can_request_review(user, team):
        raise AppError("Only the team leader can request a review date.", 403)
    if review.status == "Completed":
        raise AppError("This review is already completed.", 409)
    if body.date < utcnow().date():
        raise AppError("Choose today or a later date.", 422)
    review.date_request_date = body.date
    review.date_request_note = body.note.strip()
    review.date_request_by = user.id
    review.date_request_at = utcnow()
    review.updated_at = utcnow()
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"asked to move {review.stage} of “{project.title}” to {body.date.isoformat()}")
    _notify_coordinators_and_guide(db, project, user.id, link=f"reviews/{review.id}", title=f"New date requested for {review.stage}",
                                   message=f"{user.name} asked to hold {review.stage} of “{project.title}” on {body.date.isoformat()}.")
    db.commit()
    return review_out(_get_review(db, review.id))


@router.post("/{review_id}/date-request/resolve", response_model=ReviewOut)
def resolve_date_request(review_id: str, body: DateRequestResolve, db: DB, user: CurrentUser):
    """The coordinator accepts (moves the review to the requested date) or declines a date request."""
    review, project, team = _coordinator(db, user, review_id)
    if not review.date_request_date:
        raise AppError("There is no open date request for this review.", 404)
    asked_date, asked_by = review.date_request_date, review.date_request_by
    if body.accept:
        review.meeting_date = asked_date
        if review.status in ("Requested", "Postponed"):
            review.status = "Scheduled"
    _clear_date_request(review)
    review.updated_at = utcnow()
    log_activity(db, user_id=user.id, project_id=project.id, type="review",
                 message=f"{'accepted' if body.accept else 'declined'} the requested date for {review.stage} of “{project.title}”")
    if asked_by:
        if body.accept:
            notify(db, user_id=asked_by, title=f"{review.stage} scheduled", type="review", link=f"reviews/{review.id}",
                   message=f"{review.stage} of “{project.title}” is scheduled for {review.meeting_date.isoformat()}.")
        else:
            notify(db, user_id=asked_by, title="Date request declined", type="review", link=f"reviews/{review.id}",
                   message=f"The coordinator could not hold {review.stage} on {asked_date.isoformat()}. They will arrange another date.")
    if body.accept:
        _notify_all(db, team, project, user.id, link=f"reviews/{review.id}", title=f"{review.stage} scheduled",
                    message=f"{review.stage} for “{project.title}” on {review.meeting_date.isoformat()}.")
    db.commit()
    return review_out(_get_review(db, review.id))


@router.put("/{review_id}", response_model=ReviewOut)
def update_review(review_id: str, body: ReviewUpdate, db: DB, user: CurrentUser):
    review, project, team = _coordinator(db, user, review_id)
    _ensure_stage_free(db, project.id, body.stage, review.id)
    previous = review.status
    _apply(db, review, body)
    if previous == "Requested":
        _clear_date_request(review)
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"updated {review.stage} details for “{project.title}”")
    if previous == "Requested":
        _notify_all(db, team, project, user.id, link=f"reviews/{review.id}", title=f"{review.stage} scheduled",
                    message=f"{review.stage} for “{project.title}” on {review.meeting_date.isoformat()}.")
    elif previous != "Completed" and review.status == "Completed":
        _notify_all(db, team, project, user.id, link=f"reviews/{review.id}", title=f"{review.stage} completed",
                    message=f"Marks and comments for {review.stage} of “{project.title}” can now be entered and viewed.")
    db.commit()
    return review_out(_get_review(db, review.id))


def _save_evaluation(db, user: User, review_id: str, section: str, panel_member_id: str | None, body: EvaluationIn) -> ReviewOut:
    review, project, team = _viewable(db, user, review_id)
    if not access.can_edit_evaluation(user, review, project, section, panel_member_id):
        if review.status == "Requested":
            raise AppError("Marks and comments can be entered once the coordinator schedules this review.", 409)
        raise AppError("You can only change your own marks and comments.", 403)
    if section == "panel" and panel_member_id not in (review.panel_ids or []) and not any(e.slot == panel_member_id for e in review.evaluations):
        raise AppError("This person is not on the panel of this review.", 422)
    member_ids = {m.user_id for m in team.members}
    scores: dict[str, float] = {}
    for m in body.marks:
        if m.user_id not in member_ids:
            raise AppError("Marks can only be given to members of the team.", 422)
        if m.score > review.max_marks:
            raise AppError(f"Marks must be between 0 and {review.max_marks:g}.", 422)
        scores[m.user_id] = m.score
    slot = panel_member_id if section == "panel" else section
    current = next((e for e in review.evaluations if e.slot == slot), None)
    if section == "panel":
        evaluator = panel_member_id
    elif section == "guide":
        evaluator = project.guide_id
    else:
        evaluator = user.id if user.role == "coordinator" else (current.evaluator_id if current else None)
    if current is None:
        current = ReviewEvaluation(section=section, slot=slot)
        review.evaluations.append(current)
    current.evaluator_id = evaluator
    current.marks = [{"userId": uid, "score": score} for uid, score in scores.items()]
    current.comments = body.comments.strip()
    current.updated_by = user.id
    current.updated_at = utcnow()
    review.updated_at = utcnow()
    who = "panel review" if section == "panel" else f"{section} review"
    if section == "panel" and panel_member_id != user.id:
        member = db.get(User, panel_member_id)
        who = f"panel review of {member.name if member else 'a panel member'}"
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"saved the {who} for {review.stage} of “{project.title}”")
    db.commit()
    return review_out(_get_review(db, review.id))


@router.put("/{review_id}/evaluations/panel/{panel_member_id}", response_model=ReviewOut)
def save_panel_evaluation(review_id: str, panel_member_id: str, body: EvaluationIn, db: DB, user: CurrentUser):
    return _save_evaluation(db, user, review_id, "panel", panel_member_id, body)


@router.put("/{review_id}/evaluations/{section}", response_model=ReviewOut)
def save_evaluation(review_id: str, section: EvaluationSection, body: EvaluationIn, db: DB, user: CurrentUser):
    if section == "panel":
        raise AppError("Panel evaluations belong to one panel member: use /evaluations/panel/{panelMemberId}.", 422)
    return _save_evaluation(db, user, review_id, section, None, body)


@router.delete("/{review_id}", response_model=OkResponse)
def delete_review(review_id: str, db: DB, user: CurrentUser):
    review, project, team = _viewable(db, user, review_id)
    withdraw = review.status == "Requested" and access.can_request_review(user, team)
    if not access.can_schedule_review(user) and not withdraw:
        raise AppError("Only the project coordinator can delete a review.", 403)
    stage = review.stage
    db.delete(review)
    verb = "deleted" if access.can_schedule_review(user) else "withdrew the request for"
    log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"{verb} {stage} of “{project.title}”")
    db.commit()
    files.delete_task_folder(files.review_folder(review_id))
    return OkResponse(message="Review deleted." if verb == "deleted" else "Request withdrawn.")


@router.post("/{review_id}/requirements/{requirement_id}/toggle", response_model=ReviewOut)
def toggle_requirement(review_id: str, requirement_id: str, db: DB, user: CurrentUser):
    review, project, team = _viewable(db, user, review_id)
    if not access.can_toggle_requirement(user, team):
        raise AppError("Only the team leader ticks off requirement changes.", 403)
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
    review, project, team = _viewable(db, user, review_id)
    if not access.can_upload_review_file(user, team):
        raise AppError("Only the team leader and the coordinator add review files.", 403)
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
    return files.file_response(att.stored_path, filename=att.name, media_type=att.content_type, inline=att.content_type == "application/pdf")


@router.delete("/{review_id}/attachments/{attachment_id}", response_model=ReviewOut)
def remove_attachment(review_id: str, attachment_id: str, db: DB, user: CurrentUser):
    review, project, _team = _viewable(db, user, review_id)
    att = next((a for a in review.attachments if a.id == attachment_id), None)
    if not att:
        raise AppError("File not found.", 404)
    if user.role != "coordinator" and att.uploaded_by != user.id:
        raise AppError("Only the person who uploaded a file, or the coordinator, can remove it.", 403)
    stored, name = att.stored_path, att.name
    review.attachments.remove(att)
    log_activity(db, user_id=user.id, project_id=project.id, type="evidence", message=f"removed “{name}” from {review.stage}")
    db.commit()
    files.delete_file(stored)
    return review_out(_get_review(db, review.id))
