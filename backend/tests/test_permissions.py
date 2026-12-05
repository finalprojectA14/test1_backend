def ids(resp):
    return {x["id"] for x in resp.json()}


def test_role_scoped_lists(client, as_user):
    leader, faculty, other_faculty, student = as_user("leader"), as_user("faculty"), as_user("other_faculty"), as_user("student")
    assert ids(client.get("/api/teams", headers=leader)) == {"t1"}
    assert ids(client.get("/api/teams", headers=faculty)) == {"t1", "t2"}
    assert ids(client.get("/api/teams", headers=other_faculty)) == {"t3"}
    assert ids(client.get("/api/projects", headers=student)) == {"p1", "p3"}
    tasks = client.get("/api/tasks", headers=student).json()
    assert tasks and {t["projectId"] for t in tasks} <= {"p1", "p3"}


def test_cannot_read_other_teams_resources(client, as_user):
    h = as_user("other_leader")  # Team Delta
    assert client.get("/api/projects/p1", headers=h).status_code == 404
    assert client.get("/api/tasks/k5", headers=h).status_code == 404
    assert client.get("/api/teams/t1", headers=h).status_code == 404
    assert client.get("/api/progress/projects/p1", headers=h).status_code == 404
    assert client.get("/api/reports/projects/p1/summary", headers=h).status_code == 404
    assert client.post("/api/tasks/k5/comments", json={"text": "hi"}, headers=h).status_code == 404


def test_student_cannot_manage(client, as_user):
    h = as_user("student")
    assert client.post("/api/teams", json={"name": "My Team", "facultyId": "u13"}, headers=h).status_code == 403
    assert client.post("/api/projects", json={"title": "Proj", "description": "x" * 30, "teamId": "t1", "category": "Web", "startDate": "2026-01-01", "endDate": "2026-02-01"}, headers=h).status_code == 403
    assert client.delete("/api/tasks/k5", headers=h).status_code == 403
    assert client.put("/api/tasks/k5", json={"title": "Hacked"}, headers=h).status_code == 403
    assert client.post("/api/tasks/k5/subtasks", json={"title": "Sneaky"}, headers=h).status_code == 403
    assert client.post("/api/teams/t1/members", json={"mode": "existing", "userId": "u15", "role": "Developer"}, headers=h).status_code == 403


def test_other_leader_cannot_edit_foreign_project(client, as_user):
    h = as_user("other_leader")
    assert client.put("/api/projects/p1", json={"title": "Taken over"}, headers=h).status_code == 404
    assert client.post("/api/projects", json={"title": "Proj X", "description": "x" * 30, "teamId": "t1", "category": "Web", "startDate": "2026-01-01", "endDate": "2026-02-01"}, headers=h).status_code == 403


def test_faculty_can_only_write_remarks(client, as_user):
    h = as_user("faculty")
    r = client.put("/api/projects/p1", json={"facultyRemarks": "Great progress"}, headers=h)
    assert r.status_code == 200 and r.json()["facultyRemarks"] == "Great progress"
    assert client.put("/api/projects/p1", json={"title": "Faculty edit"}, headers=h).status_code == 403
    assert client.delete("/api/projects/p1", headers=h).status_code == 403


def test_leader_cannot_write_faculty_remarks(client, as_user):
    h = as_user("leader")
    r = client.put("/api/projects/p1", json={"facultyRemarks": "self praise", "category": "Mobile"}, headers=h)
    assert r.status_code == 200 and r.json()["facultyRemarks"] != "self praise"


def test_notifications_are_private(client, as_user):
    student, priya = as_user("student"), as_user("priya")
    mine = client.get("/api/notifications", headers=student).json()
    assert mine and all(n["userId"] == "u1" for n in mine)
    nid = mine[0]["id"]
    assert client.patch(f"/api/notifications/{nid}/read", headers=priya).status_code == 404
    assert client.delete(f"/api/notifications/{nid}", headers=priya).status_code == 404
    assert client.patch(f"/api/notifications/{nid}/read", headers=student).json()["read"] is True
    assert client.post("/api/notifications/read-all", headers=student).status_code == 200
    assert all(n["read"] for n in client.get("/api/notifications", headers=student).json())
    assert client.delete(f"/api/notifications/{nid}", headers=student).status_code == 200


def test_activities_scoped(client, as_user):
    acts = client.get("/api/activities", headers=as_user("other_faculty")).json()
    assert acts and all(a["projectId"] in (None, "p4") for a in acts)
    by_type = client.get("/api/activities", params={"projectId": "p1", "type": "comment"}, headers=as_user("leader")).json()
    assert by_type and all(a["type"] == "comment" and a["projectId"] == "p1" for a in by_type)
