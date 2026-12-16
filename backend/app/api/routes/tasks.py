from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import delete, select

from app.api.deps import DB, CurrentUser
from app.core.errors import AppError
from app.db.base import utcnow
from app.models import Comment, Evidence, Subtask, Task, TaskDependency, Team, User
from app.schemas.common import OkResponse
from app.schemas.task import CommentCreate, EvidenceReview, StatusChange, SubtaskCreate, TaskCreate, TaskOut, TaskUpdate
from app.services import access, files
from app.services.events import leader_of_project, log_activity, name_of, notify
from app.services.progress import unmet_dependencies
from app.services.serializers import one_task_out, task_index, tasks_out

router = APIRouter(prefix="/tasks", tags=["tasks"])
WORKING = {"In Progress", "Completed"}


# ---------- helpers ----------

def _ensure_assignee_in_team(db, team: Team, assignee_id: str) -> None:
    if not access.is_member(team, assignee_id):
        raise AppError("The assignee must be a member of the project's team.", 422)


def _validate_dependencies(db, task_id: str | None, project_id: str, dep_ids: list[str]) -> list[str]:
    deps = list(dict.fromkeys(d for d in dep_ids if d))  # unique, keep order
    if task_id and task_id in deps:
        raise AppError("A task can't depend on itself.", 422)
    if not deps:
        return []
    found = {t.id: t for t in db.scalars(select(Task).where(Task.id.in_(deps)))}
    for d in deps:
        if d not in found:
            raise AppError("A selected dependency no longer exists.", 422)
        if found[d].project_id != project_id:
            raise AppError("Dependencies must be tasks in the same project.", 422)
    if task_id:
        # Reject cycles: walk from each new dependency; reaching task_id means a loop.
        links = db.execute(select(TaskDependency.task_id, TaskDependency.depends_on_id)).all()
        graph: dict[str, list[str]] = {}
        for a, b in links:
            if a != task_id:
                graph.setdefault(a, []).append(b)
        stack, seen = list(deps), set()
        while stack:
            cur = stack.pop()
            if cur == task_id:
                raise AppError("These dependencies would create a loop (tasks waiting on each other).", 422)
            if cur in seen:
                continue
            seen.add(cur)
            stack.extend(graph.get(cur, []))
    return deps


def _check_can_start(db, task: Task, status: str) -> None:
    if status in WORKING:
        unmet = unmet_dependencies(task, task_index(db, [task]))
        if unmet:
            raise AppError(f"Finish “{unmet[0].title}” first – this task depends on it.", 409)


def _apply_status(task: Task, status: str) -> None:
    now = utcnow()
    if status == "Completed" and task.status != "Completed":
        task.completed_at = now
    elif status != "Completed":
        task.completed_at = None
    task.status = status
    task.updated_at = now


def _viewable_task(db, user: User, task_id: str) -> Task:
    task = access.get_task_or_404(db, task_id)
    access.ensure_view_task(db, user, task)
    return task


def _leader_task(db, user: User, task_id: str) -> tuple[Task, Team]:
    task = _viewable_task(db, user, task_id)
    team = access.task_team(db, task)
    access.ensure_team_leader(user, team)
    return task, team


def _get_child(items, child_id: str, label: str):
    item = next((x for x in items if x.id == child_id), None)
    if not item:
        raise AppError(f"{label} not found.", 404)
    return item


# ---------- tasks ----------

@router.get("", response_model=list[TaskOut])
def list_tasks(db: DB, user: CurrentUser):
    tasks = db.scalars(access.visible_task_query(db, user).order_by(Task.created_at.desc())).all()
    return tasks_out(db, list(tasks))


@router.get("/{task_id}", response_model=TaskOut)
def get_task(task_id: str, db: DB, user: CurrentUser):
    return one_task_out(db, _viewable_task(db, user, task_id))


@router.post("", response_model=TaskOut, status_code=201)
def create_task(body: TaskCreate, db: DB, user: CurrentUser):
    project = access.get_project_or_404(db, body.project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    access.ensure_team_leader(user, team)
    _ensure_assignee_in_team(db, team, body.assignee_id)
    deps = _validate_dependencies(db, None, project.id, body.dependencies)
    now = utcnow()
    task = Task(
        project_id=project.id, title=body.title.strip(), description=body.description.strip(), assignee_id=body.assignee_id,
        created_by=user.id, priority=body.priority, deadline=body.deadline, status="To Do", created_at=now, updated_at=now,
    )
    task.dependency_links = [TaskDependency(depends_on_id=d) for d in deps]
    task.subtasks = [Subtask(title=s.title.strip(), done=s.done, position=i) for i, s in enumerate(body.subtasks)]
    db.add(task)
    db.flush()
    if body.status != "To Do":
        _check_can_start(db, task, body.status)
        _apply_status(task, body.status)
    log_activity(db, user_id=user.id, project_id=project.id, task_id=task.id, type="task", message=f"created task “{task.title}”")
    if task.assignee_id != user.id:
        notify(db, user_id=task.assignee_id, title="Task assigned", message=f"You were assigned “{task.title}”.", type="assign", link=f"tasks/{task.id}")
    db.commit()
    return one_task_out(db, task)


@router.put("/{task_id}", response_model=TaskOut)
def update_task(task_id: str, body: TaskUpdate, db: DB, user: CurrentUser):
    task, team = _leader_task(db, user, task_id)
    changes = body.model_dump(exclude_unset=True)
    old_assignee = task.assignee_id
    for field in ("title", "description"):
        if changes.get(field) is not None:
            setattr(task, field, changes[field].strip())
    for field in ("priority", "deadline"):
        if changes.get(field) is not None:
            setattr(task, field, changes[field])
    if changes.get("assignee_id"):
        _ensure_assignee_in_team(db, team, changes["assignee_id"])
        task.assignee_id = changes["assignee_id"]
    if changes.get("dependencies") is not None:
        deps = _validate_dependencies(db, task.id, task.project_id, changes["dependencies"])
        current = set(task.dependency_ids)
        for link in list(task.dependency_links):
            if link.depends_on_id not in deps:
                task.dependency_links.remove(link)
        for d in deps:
            if d not in current:
                task.dependency_links.append(TaskDependency(depends_on_id=d))
    status = changes.get("status")
    # The client may echo back the computed "Overdue" status; it's derived, not stored.
    if status and status != "Overdue" and status != task.status:
        _check_can_start(db, task, status)
        _apply_status(task, status)
    task.updated_at = utcnow()
    log_activity(db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="task", message=f"edited task “{task.title}”")
    if task.assignee_id != old_assignee and task.assignee_id:
        log_activity(db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="assign", message=f"assigned “{task.title}” to {name_of(db, task.assignee_id)}")
        notify(db, user_id=task.assignee_id, title="Task assigned", message=f"You were assigned “{task.title}”.", type="assign", link=f"tasks/{task.id}")
    db.commit()
    return one_task_out(db, task)


@router.delete("/{task_id}", response_model=OkResponse)
def delete_task(task_id: str, db: DB, user: CurrentUser):
    task, _ = _leader_task(db, user, task_id)
    project_id, title = task.project_id, task.title
    # Remove this task from other tasks' dependency lists, then the task (children cascade in the DB).
    db.execute(delete(TaskDependency).where((TaskDependency.depends_on_id == task_id) | (TaskDependency.task_id == task_id)))
    db.execute(delete(Task).where(Task.id == task_id))
    log_activity(db, user_id=user.id, project_id=project_id, type="task", message=f"deleted task “{title}”")
    db.commit()
    files.delete_task_folder(task_id)
    return OkResponse(message="Task deleted.")


@router.patch("/{task_id}/status", response_model=TaskOut)
def change_status(task_id: str, body: StatusChange, db: DB, user: CurrentUser):
    task = _viewable_task(db, user, task_id)
    access.ensure_assignee_or_leader(db, user, task)
    _check_can_start(db, task, body.status)
    _apply_status(task, body.status)
    status = body.status
    log_activity(
        db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="complete" if status == "Completed" else "status",
        message=f"completed “{task.title}”" if status == "Completed" else f"moved “{task.title}” to {status}",
    )
    leader = leader_of_project(db, task.project_id)
    if leader and leader != user.id:
        notify(db, user_id=leader, title=f"Task {status.lower()}", message=f"{user.name} moved “{task.title}” to {status}.",
               type="complete" if status == "Completed" else "status", link=f"tasks/{task.id}")
    if task.assignee_id and task.assignee_id != user.id:
        notify(db, user_id=task.assignee_id, title="Task status changed", message=f"“{task.title}” is now {status}.", type="status", link=f"tasks/{task.id}")
    db.commit()
    return one_task_out(db, task)


# ---------- subtasks ----------

@router.post("/{task_id}/subtasks", response_model=TaskOut, status_code=201)
def add_subtask(task_id: str, body: SubtaskCreate, db: DB, user: CurrentUser):
    task, _ = _leader_task(db, user, task_id)
    title = body.title.strip()
    position = max((s.position for s in task.subtasks), default=-1) + 1
    task.subtasks.append(Subtask(title=title, position=position))
    task.updated_at = utcnow()
    log_activity(db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="subtask", message=f"added subtask “{title}” to “{task.title}”")
    db.commit()
    return one_task_out(db, task)


@router.patch("/{task_id}/subtasks/{subtask_id}/toggle", response_model=TaskOut)
def toggle_subtask(task_id: str, subtask_id: str, db: DB, user: CurrentUser):
    task = _viewable_task(db, user, task_id)
    access.ensure_assignee_or_leader(db, user, task)
    sub = _get_child(task.subtasks, subtask_id, "Subtask")
    sub.done = not sub.done
    task.updated_at = utcnow()
    log_activity(db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="subtask",
                 message=f"{'completed' if sub.done else 'reopened'} subtask “{sub.title}”")
    db.commit()
    return one_task_out(db, task)


@router.delete("/{task_id}/subtasks/{subtask_id}", response_model=TaskOut)
def remove_subtask(task_id: str, subtask_id: str, db: DB, user: CurrentUser):
    task, _ = _leader_task(db, user, task_id)
    sub = _get_child(task.subtasks, subtask_id, "Subtask")
    task.subtasks.remove(sub)
    task.updated_at = utcnow()
    db.commit()
    return one_task_out(db, task)


# ---------- comments ----------

@router.post("/{task_id}/comments", response_model=TaskOut, status_code=201)
def add_comment(task_id: str, body: CommentCreate, db: DB, user: CurrentUser):
    task = _viewable_task(db, user, task_id)
    if user.role == "panel":
        raise AppError("Review panel members have view-only access. Send a suggestion instead.", 403)
    text = body.text.strip()
    if not text:
        raise AppError("Write a comment first.", 422)
    task.comments.append(Comment(user_id=user.id, text=text))
    log_activity(db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="comment", message=f"commented on “{task.title}”")
    for to in {task.assignee_id, leader_of_project(db, task.project_id)} - {user.id, None}:
        notify(db, user_id=to, title="New comment", message=f"{user.name} commented on “{task.title}”.", type="comment", link=f"tasks/{task.id}")
    db.commit()
    return one_task_out(db, task)


# ---------- evidence ----------

@router.post("/{task_id}/evidence", response_model=TaskOut, status_code=201)
async def upload_evidence(
    task_id: str, db: DB, user: CurrentUser,
    file: UploadFile | None = File(default=None), note: str = Form(default="", max_length=300), link: str = Form(default="", max_length=500),
):
    task = _viewable_task(db, user, task_id)
    team = access.ensure_assignee_or_leader(db, user, task)
    link = link.strip()
    if file is not None and not file.filename:
        file = None
    if not file and not link:
        raise AppError("Attach a file or add a link.", 422)
    if link and not (link.startswith("http://") or link.startswith("https://")):
        raise AppError("Links must start with http:// or https://", 422)
    if file:
        name, rel, size, content_type = await files.save_upload(task.id, file)
    else:
        name, rel, size, content_type = link[:255], None, 0, "text/uri-list"
    ev = Evidence(task_id=task.id, uploaded_by=user.id, name=name, stored_path=rel, size=size, content_type=content_type, note=note.strip(), link=link)
    task.evidence.append(ev)
    log_activity(db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="evidence", message=f"uploaded evidence “{name}”")
    for to in {team.leader_id, team.faculty_id} - {user.id, None}:
        notify(db, user_id=to, title="Evidence uploaded", message=f"{user.name} uploaded “{name}” for “{task.title}”.", type="evidence", link=f"tasks/{task.id}")
    try:
        db.commit()
    except Exception:
        files.delete_file(rel)
        raise
    return one_task_out(db, task)


@router.get("/{task_id}/evidence/{evidence_id}/file")
def download_evidence(task_id: str, evidence_id: str, db: DB, user: CurrentUser):
    task = _viewable_task(db, user, task_id)
    ev = _get_child(task.evidence, evidence_id, "Evidence")
    if not ev.stored_path:
        raise AppError("This evidence is a link, not a file.", 404)
    path = files.absolute_path(ev.stored_path)
    if not path.is_file():
        raise AppError("The file is missing on the server.", 404)
    return FileResponse(path, media_type=ev.content_type, filename=ev.name, headers={"X-Content-Type-Options": "nosniff"})


@router.patch("/{task_id}/evidence/{evidence_id}/review", response_model=TaskOut)
def review_evidence(task_id: str, evidence_id: str, body: EvidenceReview, db: DB, user: CurrentUser):
    task = _viewable_task(db, user, task_id)
    team = access.task_team(db, task)
    if user.role != "faculty" or team.faculty_id != user.id:
        raise AppError("Only the team's faculty guide can review evidence.", 403)
    ev = _get_child(task.evidence, evidence_id, "Evidence")
    comment = body.comment.strip()
    if body.status == "Needs Revision" and not comment:
        raise AppError("Explain what needs to change.", 422)
    ev.review_status, ev.review_comment, ev.reviewed_by, ev.reviewed_at = body.status, comment, user.id, utcnow()
    log_activity(db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="review", message=f"marked evidence “{ev.name}” as {body.status}")
    notify(
        db, user_id=ev.uploaded_by, title="Evidence approved" if body.status == "Approved" else "Evidence needs revision",
        message=f"{user.name}: {comment or f'“{ev.name}” was marked {body.status}.'}", type="review", link=f"tasks/{task.id}",
    )
    db.commit()
    return one_task_out(db, task)


@router.delete("/{task_id}/evidence/{evidence_id}", response_model=TaskOut)
def remove_evidence(task_id: str, evidence_id: str, db: DB, user: CurrentUser):
    task = _viewable_task(db, user, task_id)
    team = access.task_team(db, task)
    ev = _get_child(task.evidence, evidence_id, "Evidence")
    own_unapproved = ev.uploaded_by == user.id and ev.review_status != "Approved"
    if not (own_unapproved or access.is_team_leader(user, team)):
        raise AppError("You can remove only your own evidence that hasn't been approved.", 403)
    rel, name = ev.stored_path, ev.name
    task.evidence.remove(ev)
    log_activity(db, user_id=user.id, project_id=task.project_id, task_id=task.id, type="evidence", message=f"removed evidence “{name}”")
    db.commit()
    files.delete_file(rel)
    return one_task_out(db, task)
