"""Coordinator, review panel, project reviews and panel suggestions."""
import io

COORD, PANEL, PANEL2 = "coordinator@tasknest.edu", "anil.kumar@tasknest.edu", "meenakshi.iyer@tasknest.edu"


def review_body(**over):
    body = {
        "projectId": "p1", "stage": "Review 3", "status": "Scheduled", "date": "2027-02-10", "mode": "Offline",
        "venue": "Seminar Hall 3", "panelIds": ["u18"], "externalPanel": ["Mr. External"], "maxMarks": 30,
        "comments": "", "summary": "", "requirementChanges": [],
    }
    body.update(over)
    return body


# ---------- roles and visibility ----------

def test_coordinator_and_panel_see_the_right_teams(client, as_user):
    coord, panel, panel2 = as_user(COORD), as_user(PANEL), as_user(PANEL2)
    assert {t["id"] for t in client.get("/api/teams", headers=coord).json()} == {"t1", "t2", "t3"}
    teams = client.get("/api/teams", headers=panel).json()
    assert {t["id"] for t in teams} == {"t1", "t2"} and teams[0]["panelIds"]
    assert {p["id"] for p in client.get("/api/projects", headers=panel2).json()} == {"p1", "p3", "p4"}
    assert client.get("/api/projects/p4", headers=panel).status_code == 404
    # Reviews follow project visibility.
    assert {r["projectId"] for r in client.get("/api/reviews", headers=panel).json()} == {"p1", "p2"}
    assert len(client.get("/api/reviews", headers=coord).json()) == 8
    assert {r["projectId"] for r in client.get("/api/reviews", headers=as_user("other_faculty")).json()} == {"p4"}


def test_panel_and_coordinator_cannot_change_work(client, as_user):
    for who in (as_user(PANEL), as_user(COORD)):
        assert client.post("/api/tasks", json={"projectId": "p1", "title": "Nope task", "assigneeId": "u1", "priority": "Low", "deadline": "2027-01-01"}, headers=who).status_code == 403
        assert client.patch("/api/tasks/k5/status", json={"status": "Completed"}, headers=who).status_code == 403
        assert client.put("/api/projects/p1", json={"title": "Changed title"}, headers=who).status_code == 403
    assert client.post("/api/tasks/k5/comments", json={"text": "hi"}, headers=as_user(PANEL)).status_code == 403
    assert client.post("/api/tasks/k5/comments", json={"text": "Coordinator note"}, headers=as_user(COORD)).status_code == 201


def test_coordinator_assigns_staff_and_creates_accounts(client, as_user):
    coord = as_user(COORD)
    r = client.put("/api/teams/t2/staff", json={"facultyId": "u14", "panelIds": ["u18", "u19"]}, headers=coord)
    assert r.status_code == 200 and r.json()["facultyId"] == "u14" and r.json()["panelIds"] == ["u18", "u19"]
    assert client.get("/api/notifications", headers=as_user(PANEL2)).json()[0]["title"] == "Added to a review panel"
    assert "t2" in {t["id"] for t in client.get("/api/teams", headers=as_user(PANEL2)).json()}
    assert client.put("/api/teams/t2/staff", json={"facultyId": "u1", "panelIds": []}, headers=coord).status_code == 422
    assert client.put("/api/teams/t2/staff", json={"facultyId": "u13", "panelIds": ["u2"]}, headers=coord).status_code == 422
    assert client.put("/api/teams/t2/staff", json={"facultyId": "u13", "panelIds": []}, headers=as_user("faculty")).status_code == 403

    r = client.post("/api/users/staff", json={"role": "panel", "name": "Dr. New Panelist", "email": "new.panel@tasknest.edu", "password": "temp1234"}, headers=coord)
    assert r.status_code == 201 and r.json()["role"] == "panel"
    assert "password" not in r.json() and "passwordHash" not in r.json()
    # The new account signs in with the temporary password, then changes it.
    login = client.post("/api/auth/login", json={"email": "new.panel@tasknest.edu", "password": "temp1234"})
    assert login.status_code == 200 and login.json()["user"]["role"] == "panel"
    new_id, new_auth = login.json()["user"]["id"], {"Authorization": f"Bearer {login.json()['token']}"}
    assert client.post(f"/api/users/{new_id}/password", json={"current": "temp1234", "next": "mine5678"}, headers=new_auth).status_code == 200
    assert client.post("/api/auth/login", json={"email": "new.panel@tasknest.edu", "password": "temp1234"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "new.panel@tasknest.edu", "password": "mine5678"}).status_code == 200
    # A temporary password is required and must mix letters and numbers.
    assert client.post("/api/users/staff", json={"role": "faculty", "name": "No Password", "email": "np@tasknest.edu"}, headers=coord).status_code == 422
    assert client.post("/api/users/staff", json={"role": "faculty", "name": "Weak Password", "email": "wp@tasknest.edu", "password": "abcdefgh"}, headers=coord).status_code == 422
    assert client.post("/api/users/staff", json={"role": "panel", "name": "Dup Person", "email": "NEW.panel@tasknest.edu", "password": "temp1234"}, headers=coord).status_code == 409
    assert client.post("/api/users/staff", json={"role": "coordinator", "name": "Sneaky One", "email": "x@tasknest.edu", "password": "temp1234"}, headers=coord).status_code == 422
    assert client.post("/api/users/staff", json={"role": "panel", "name": "Sneaky One", "email": "y@tasknest.edu", "password": "temp1234"}, headers=as_user("faculty")).status_code == 403
    # Public signup still can't create staff roles.
    assert client.post("/api/auth/register", json={"name": "Fake Coord", "email": "fake@x.edu", "password": "abc123", "role": "coordinator", "department": "CS"}).status_code == 422


# ---------- reviews ----------

def test_leader_adds_review_but_cannot_grade(client, as_user):
    leader = as_user("leader")
    r = client.post("/api/reviews", json=review_body(requirementChanges=[{"id": "rc-tmp", "text": "Add caching", "done": False}]), headers=leader)
    assert r.status_code == 201, r.text
    rv = r.json()
    assert rv["stage"] == "Review 3" and rv["date"] == "2027-02-10" and rv["createdBy"] == "u10" and rv["panelIds"] == ["u18"]
    assert rv["requirementChanges"][0]["text"] == "Add caching" and rv["requirementChanges"][0]["id"] != "rc-tmp"
    # Everyone involved is told.
    for who in ("faculty", "student", PANEL, COORD):
        assert client.get("/api/notifications", headers=as_user(who)).json()[0]["title"] == "Review 3 scheduled"
    assert client.post("/api/reviews", json=review_body(), headers=leader).status_code == 409  # one per stage
    assert client.post("/api/reviews", json=review_body(stage="Final Review", marks=[{"userId": "u1", "score": 5}]), headers=leader).status_code == 403
    assert client.put(f"/api/reviews/{rv['id']}", json=review_body(maxMarks=50), headers=leader).status_code == 403
    assert client.delete(f"/api/reviews/{rv['id']}", headers=leader).status_code == 403
    r = client.put(f"/api/reviews/{rv['id']}", json=review_body(summary="Updated by leader", requirementChanges=rv["requirementChanges"]), headers=leader)
    assert r.status_code == 200 and r.json()["summary"] == "Updated by leader"
    assert r.json()["requirementChanges"][0]["id"] == rv["requirementChanges"][0]["id"]  # ids are kept


def test_guide_grades_and_others_are_view_only(client, as_user):
    faculty = as_user("faculty")
    marks = [{"userId": u, "score": s} for u, s in (("u10", 28), ("u1", 21), ("u2", 22), ("u3", 23), ("u4", 24))]
    r = client.put("/api/reviews/r3", json=review_body(stage="Review 2", status="Completed", marks=marks, summary="Cleared"), headers=faculty)
    assert r.status_code == 200, r.text
    assert sorted(m["score"] for m in r.json()["marks"]) == [21, 22, 23, 24, 28]
    assert client.get("/api/notifications", headers=as_user("student")).json()[0]["title"] == "Review 2 completed"
    assert client.put("/api/reviews/r3", json=review_body(stage="Review 2", marks=[{"userId": "u1", "score": 31}]), headers=faculty).status_code == 422
    assert client.put("/api/reviews/r3", json=review_body(stage="Review 2", marks=[{"userId": "u5", "score": 3}]), headers=faculty).status_code == 422
    assert client.put("/api/reviews/r3", json=review_body(stage="Review 1"), headers=faculty).status_code == 409
    # Leader keeps the marks when editing other details.
    r = client.put("/api/reviews/r3", json=review_body(stage="Review 2", status="Completed", summary="Leader edit"), headers=as_user("leader"))
    assert r.status_code == 200 and len(r.json()["marks"]) == 5

    for who in ("student", PANEL):
        h = as_user(who)
        assert client.get("/api/reviews/r3", headers=h).status_code == 200
        assert client.put("/api/reviews/r3", json=review_body(stage="Review 2"), headers=h).status_code == 403
        assert client.post("/api/reviews/r2/requirements/rc3/toggle", headers=h).status_code == 403
    assert client.get("/api/reviews/r3", headers=as_user("other_faculty")).status_code == 404
    assert client.put("/api/reviews/r8", json=review_body(projectId="p4", stage="Final Review"), headers=faculty).status_code == 404
    # The other team's guide grades their own review; coordinator can delete any.
    assert client.put("/api/reviews/r8", json=review_body(stage="Final Review", maxMarks=50, marks=[{"userId": "u8", "score": 40}]), headers=as_user("other_faculty")).status_code == 200
    assert client.delete("/api/reviews/r8", headers=as_user(COORD)).status_code == 200
    assert client.get("/api/reviews/r8", headers=as_user(COORD)).status_code == 404


def test_requirement_toggle_and_attachments(client, as_user):
    leader, student = as_user("leader"), as_user("student")
    r = client.post("/api/reviews/r2/requirements/rc3/toggle", headers=leader)
    assert r.status_code == 200 and next(q for q in r.json()["requirementChanges"] if q["id"] == "rc3")["done"] is True

    files = {"file": ("review-slides.pdf", io.BytesIO(b"%PDF-1.4 review"), "application/pdf")}
    r = client.post("/api/reviews/r2/attachments", data={"kind": "Presentation"}, files=files, headers=leader)
    assert r.status_code == 201, r.text
    att = r.json()["attachments"][-1]
    assert att["name"] == "review-slides.pdf" and att["stored"] and att["kind"] == "Presentation" and att["size"] == 15
    f = client.get(f"/api/reviews/r2/attachments/{att['id']}", headers=as_user(PANEL))
    assert f.status_code == 200 and f.content == b"%PDF-1.4 review"
    assert client.get(f"/api/reviews/r2/attachments/{att['id']}", headers=as_user("other_leader")).status_code == 404
    assert client.get("/api/reviews/r2/attachments/ra3", headers=student).status_code == 404  # sample: details only
    files = {"file": ("x.pdf", io.BytesIO(b"%PDF"), "application/pdf")}
    assert client.post("/api/reviews/r2/attachments", data={"kind": "Report"}, files=files, headers=student).status_code == 403
    assert client.post("/api/reviews/r2/attachments", data={"kind": "Bogus"}, files={"file": ("x.pdf", io.BytesIO(b"%PDF"), "application/pdf")}, headers=leader).status_code == 422
    assert client.post("/api/reviews/r2/attachments", data={"kind": "Other"}, files={"file": ("x.exe", io.BytesIO(b"MZ"), "application/octet-stream")}, headers=leader).status_code == 415
    r = client.delete(f"/api/reviews/r2/attachments/{att['id']}", headers=leader)
    assert r.status_code == 200 and all(a["id"] != att["id"] for a in r.json()["attachments"])
    assert client.get(f"/api/reviews/r2/attachments/{att['id']}", headers=leader).status_code == 404


# ---------- suggestions ----------

def test_suggestion_visibility(client, as_user):
    leader, student, rahul, faculty, coord = as_user("leader"), as_user("student"), as_user("rahul@tasknest.edu"), as_user("faculty"), as_user(COORD)
    ids = lambda h: {s["id"] for s in client.get("/api/suggestions", headers=h).json()}  # noqa: E731
    assert ids(leader) == {"sg1", "sg2"}            # team-wide + private to the leader
    assert ids(rahul) == {"sg1", "sg3"}             # team-wide + private to Rahul
    assert ids(student) == {"sg1"}
    assert ids(faculty) == {"sg1"}                  # private ones stay private, even from the guide
    assert ids(coord) == {"sg1"}
    assert ids(as_user(PANEL)) == {"sg1", "sg2", "sg4"}  # their own
    assert ids(as_user(PANEL2)) == {"sg1", "sg3"}


def test_panel_sends_suggestions(client, as_user):
    panel = as_user(PANEL)
    r = client.post("/api/suggestions", json={"projectId": "p1", "visibility": "member", "recipientId": "u2", "text": "Attach the audit checklist."}, headers=panel)
    assert r.status_code == 201 and r.json()["recipientId"] == "u2"
    sid = r.json()["id"]
    priya = as_user("priya")
    assert client.get("/api/notifications", headers=priya).json()[0]["title"] == "Panel suggestion"
    assert sid not in {s["id"] for s in client.get("/api/suggestions", headers=as_user("student")).json()}
    r = client.post("/api/suggestions", json={"projectId": "p1", "visibility": "leader", "text": "Leader only"}, headers=panel)
    assert r.json()["recipientId"] == "u10"
    assert client.post("/api/suggestions", json={"projectId": "p1", "visibility": "member", "recipientId": "u5", "text": "Wrong team"}, headers=panel).status_code == 422
    assert client.post("/api/suggestions", json={"projectId": "p4", "visibility": "team", "text": "Not my panel"}, headers=panel).status_code == 403
    assert client.post("/api/suggestions", json={"projectId": "p1", "visibility": "team", "text": "Guide tries"}, headers=as_user("faculty")).status_code == 403

    # Only the recipient marks it addressed; the author is told.
    assert client.patch(f"/api/suggestions/{sid}/acknowledge", headers=as_user("leader")).status_code == 404
    r = client.patch(f"/api/suggestions/{sid}/acknowledge", headers=priya)
    assert r.status_code == 200 and r.json()["acknowledged"] is True
    assert client.get("/api/notifications", headers=panel).json()[0]["title"] == "Suggestion addressed"
    assert client.patch("/api/suggestions/sg1/acknowledge", headers=as_user("student")).status_code == 403
    assert client.patch("/api/suggestions/sg1/acknowledge", headers=as_user("leader")).status_code == 200
    assert client.delete(f"/api/suggestions/{sid}", headers=priya).status_code == 403
    assert client.delete(f"/api/suggestions/{sid}", headers=panel).status_code == 200


def test_deleting_a_project_removes_its_reviews_and_suggestions(client, as_user):
    assert client.delete("/api/projects/p1", headers=as_user("leader")).status_code == 200
    coord = as_user(COORD)
    assert all(r["projectId"] != "p1" for r in client.get("/api/reviews", headers=coord).json())
    assert all(s["projectId"] != "p1" for s in client.get("/api/suggestions", headers=as_user(PANEL)).json())
