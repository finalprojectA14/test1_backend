from datetime import date, timedelta

FUTURE = (date.today() + timedelta(days=10)).isoformat()


def new_task(client, h, **kw):
    body = {"projectId": "p1", "title": "Write unit tests", "description": "Cover the API", "assigneeId": "u1", "priority": "High", "deadline": FUTURE,
            "status": "To Do", "dependencies": [], "subtasks": [{"id": "tmp-1", "title": "Auth tests", "done": False}]}
    body.update(kw)
    return client.post("/api/tasks", json=body, headers=h)


def test_create_task_with_subtasks_notifies_assignee(client, as_user):
    leader, student = as_user("leader"), as_user("student")
    r = new_task(client, leader)
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["subtasks"][0]["title"] == "Auth tests" and t["subtasks"][0]["id"] != "tmp-1"  # client ids ignored
    assert t["createdBy"] == "u10" and t["status"] == "To Do" and t["deadline"] == FUTURE
    assert t["createdAt"].endswith("Z")
    notes = client.get("/api/notifications", headers=student).json()
    assert notes[0]["title"] == "Task assigned" and notes[0]["link"] == f"tasks/{t['id']}"
    acts = client.get("/api/activities", headers=leader).json()
    assert acts[0]["taskId"] == t["id"] and acts[0]["type"] == "task"


def test_assignee_must_be_team_member(client, as_user):
    r = new_task(client, as_user("leader"), assigneeId="u8")  # u8 is in Team Delta
    assert r.status_code == 422 and "member" in r.json()["message"]


def test_validation_errors_have_message(client, as_user):
    r = new_task(client, as_user("leader"), title="ab", priority="Urgent")
    assert r.status_code == 422
    body = r.json()
    assert body["message"] and len(body["errors"]) == 2


def test_update_task_ignores_extra_fields_and_reassigns(client, as_user):
    leader = as_user("leader")
    full = client.get("/api/tasks/k5", headers=leader).json()
    full.update({"title": "Campus map v2", "assigneeId": "u2", "comments": [{"bogus": True}], "evidence": "x"})
    r = client.put("/api/tasks/k5", json=full, headers=leader)
    assert r.status_code == 200, r.text
    assert r.json()["title"] == "Campus map v2" and r.json()["assigneeId"] == "u2"
    assert len(r.json()["comments"]) == len(client.get("/api/tasks/k5", headers=leader).json()["comments"])
    notes = client.get("/api/notifications", headers=as_user("priya")).json()
    assert notes[0]["title"] == "Task assigned"


def test_dependency_rule_blocks_start(client, as_user):
    leader, student = as_user("leader"), as_user("student")
    first = new_task(client, leader, title="Design schema").json()
    second = new_task(client, leader, title="Build API", dependencies=[first["id"]]).json()
    assert second["effectiveStatus"] == "Blocked"
    r = client.patch(f"/api/tasks/{second['id']}/status", json={"status": "In Progress"}, headers=student)
    assert r.status_code == 409 and "Design schema" in r.json()["message"]
    assert client.patch(f"/api/tasks/{first['id']}/status", json={"status": "Completed"}, headers=student).json()["completedAt"]
    r = client.patch(f"/api/tasks/{second['id']}/status", json={"status": "In Progress"}, headers=student)
    assert r.status_code == 200 and r.json()["effectiveStatus"] == "In Progress"


def test_dependency_cycle_and_cross_project_rejected(client, as_user):
    leader = as_user("leader")
    a = new_task(client, leader, title="Task A").json()
    b = new_task(client, leader, title="Task B", dependencies=[a["id"]]).json()
    r = client.put(f"/api/tasks/{a['id']}", json={"dependencies": [b["id"]]}, headers=leader)
    assert r.status_code == 422 and "loop" in r.json()["message"]
    assert client.put(f"/api/tasks/{a['id']}", json={"dependencies": [a["id"]]}, headers=leader).status_code == 422
    r = new_task(client, leader, title="Cross", dependencies=["k30"])  # task from another project
    assert r.status_code == 422


def test_status_change_permissions_and_notifications(client, as_user):
    priya, student, leader = as_user("priya"), as_user("student"), as_user("leader")
    assert client.patch("/api/tasks/k5/status", json={"status": "Completed"}, headers=priya).status_code == 403  # not assignee
    assert client.patch("/api/tasks/k5/status", json={"status": "Overdue"}, headers=student).status_code == 422  # derived, not settable
    r = client.patch("/api/tasks/k5/status", json={"status": "Completed"}, headers=student)
    assert r.status_code == 200 and r.json()["status"] == "Completed"
    notes = client.get("/api/notifications", headers=leader).json()
    assert notes[0]["type"] == "complete" and "Aarav" in notes[0]["message"]


def test_subtasks(client, as_user):
    leader, student = as_user("leader"), as_user("student")
    t = client.post("/api/tasks/k5/subtasks", json={"title": "Write docs"}, headers=leader).json()
    sid = t["subtasks"][-1]["id"]
    assert t["subtasks"][-1]["title"] == "Write docs"
    assert client.patch(f"/api/tasks/k5/subtasks/{sid}/toggle", headers=student).json()["subtasks"][-1]["done"] is True
    assert client.patch(f"/api/tasks/k5/subtasks/{sid}/toggle", headers=as_user("priya")).status_code == 403
    assert client.delete(f"/api/tasks/k5/subtasks/{sid}", headers=student).status_code == 403
    assert all(s["id"] != sid for s in client.delete(f"/api/tasks/k5/subtasks/{sid}", headers=leader).json()["subtasks"])
    assert client.patch("/api/tasks/k5/subtasks/nope/toggle", headers=leader).status_code == 404


def test_comments_notify_assignee_and_leader(client, as_user):
    faculty = as_user("faculty")
    r = client.post("/api/tasks/k5/comments", json={"text": "  Looks good  "}, headers=faculty)
    assert r.status_code == 201 and r.json()["comments"][-1]["text"] == "Looks good"
    for who in ("student", "leader"):
        assert client.get("/api/notifications", headers=as_user(who)).json()[0]["title"] == "New comment"


def test_delete_task_removes_it_from_dependencies(client, as_user):
    leader = as_user("leader")
    a = new_task(client, leader, title="Base work").json()
    b = new_task(client, leader, title="Follow up", dependencies=[a["id"]]).json()
    assert client.delete(f"/api/tasks/{a['id']}", headers=leader).status_code == 200
    assert client.get(f"/api/tasks/{a['id']}", headers=leader).status_code == 404
    assert client.get(f"/api/tasks/{b['id']}", headers=leader).json()["dependencies"] == []


def test_overdue_is_computed(client, as_user):
    leader = as_user("leader")
    past = (date.today() - timedelta(days=2)).isoformat()
    t = new_task(client, leader, deadline=past).json()
    assert t["status"] == "To Do" and t["effectiveStatus"] == "Overdue"


def test_project_lifecycle(client, as_user):
    leader, faculty = as_user("leader"), as_user("faculty")
    body = {"title": "Attendance Tracker", "description": "A tool to track attendance in labs and lectures.", "teamId": "t1", "category": "Web Application",
            "status": "Active", "startDate": "2026-01-01", "endDate": "2026-05-01", "techStack": ["React", " "], "objectives": ["Track"]}
    assert client.post("/api/projects", json={**body, "endDate": "2025-12-01"}, headers=leader).status_code == 422
    p = client.post("/api/projects", json=body, headers=leader).json()
    assert p["techStack"] == ["React"] and p["createdBy"] == "u10"
    assert client.get("/api/notifications", headers=faculty).json()[0]["title"] == "New project to guide"
    done = client.put(f"/api/projects/{p['id']}", json={"status": "Completed"}, headers=leader).json()
    assert done["completedAt"] and done["status"] == "Completed"
    assert client.get("/api/notifications", headers=faculty).json()[0]["title"] == "Project completed"
    new_task(client, leader, projectId=p["id"])
    assert client.delete(f"/api/projects/{p['id']}", headers=leader).status_code == 200
    assert client.get(f"/api/projects/{p['id']}", headers=leader).status_code == 404
    assert all(t["projectId"] != p["id"] for t in client.get("/api/tasks", headers=leader).json())
