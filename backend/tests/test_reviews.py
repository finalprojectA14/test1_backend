"""Coordinator, review panel, project reviews and panel suggestions."""
import io

COORD, PANEL, PANEL2 = "coordinator@tasknest.edu", "anil.kumar@tasknest.edu", "meenakshi.iyer@tasknest.edu"


def review_body(**over):
    body = {
        "projectId": "p1", "stage": "Review 3", "status": "Scheduled", "date": "2027-02-10", "mode": "Offline",
        "venue": "Seminar Hall 3", "panelIds": ["u18"], "externalPanel": ["Mr. External"], "maxMarks": 30,
        "summary": "", "requirementChanges": [],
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
    assert len(client.get("/api/reviews", headers=coord).json()) == 9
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

def marks(*pairs):
    return [{"userId": u, "score": n} for u, n in pairs]


TEAM = ("u10", "u1", "u2", "u3", "u4")


def section(review, name, evaluator=None):
    return next((e for e in review["evaluations"] if e["section"] == name and (name != "panel" or e["evaluatorId"] == evaluator)), None)


def test_only_the_coordinator_schedules_reviews(client, as_user):
    leader, faculty, coord = as_user("leader"), as_user("faculty"), as_user(COORD)
    for who in (leader, faculty, as_user(PANEL), as_user("student")):
        assert client.post("/api/reviews", json=review_body(), headers=who).status_code == 403
        assert client.put("/api/reviews/r3", json=review_body(stage="Review 2"), headers=who).status_code == 403
        assert client.delete("/api/reviews/r3", headers=who).status_code == 403
    r = client.post("/api/reviews", json=review_body(requirementChanges=[{"id": "rc-tmp", "text": "Add caching", "done": False}]), headers=coord)
    assert r.status_code == 201, r.text
    rv = r.json()
    assert rv["stage"] == "Review 3" and rv["status"] == "Scheduled" and rv["createdBy"] == "u17" and rv["evaluations"] == []
    assert rv["requirementChanges"][0]["text"] == "Add caching" and rv["requirementChanges"][0]["id"] != "rc-tmp"
    for who in ("faculty", "student", PANEL, "leader"):
        assert client.get("/api/notifications", headers=as_user(who)).json()[0]["title"] == "Review 3 scheduled"
    assert client.post("/api/reviews", json=review_body(), headers=coord).status_code == 409  # one per stage
    r = client.put(f"/api/reviews/{rv['id']}", json=review_body(summary="Updated", requirementChanges=rv["requirementChanges"]), headers=coord)
    assert r.status_code == 200 and r.json()["summary"] == "Updated"
    assert r.json()["requirementChanges"][0]["id"] == rv["requirementChanges"][0]["id"]  # ids are kept
    assert client.put("/api/reviews/r3", json=review_body(stage="Review 1"), headers=coord).status_code == 409
    # Old fields are not accepted as a back door.
    r = client.put(f"/api/reviews/{rv['id']}", json=review_body(marks=marks(("u1", 5)), comments="x"), headers=coord)
    assert r.status_code == 200 and r.json()["evaluations"] == []


def test_leader_requests_review_and_dates(client, as_user):
    leader, faculty, coord = as_user("leader"), as_user("faculty"), as_user(COORD)
    req = {"projectId": "p1", "stage": "Review 3", "date": "2027-03-15", "mode": "Online", "note": "Demo ready."}
    for who in (faculty, as_user("student"), as_user(PANEL), as_user("other_leader")):
        assert client.post("/api/reviews/request", json=req, headers=who).status_code in (403, 404)
    assert client.post("/api/reviews/request", json={**req, "date": "2020-01-01"}, headers=leader).status_code == 422
    r = client.post("/api/reviews/request", json=req, headers=leader)
    assert r.status_code == 201, r.text
    rv = r.json()
    assert rv["status"] == "Requested" and rv["dateRequest"]["date"] == "2027-03-15" and rv["dateRequest"]["requestedBy"] == "u10"
    assert rv["panelIds"] == ["u18", "u19"] and rv["mode"] == "Online"
    for who in (COORD, "faculty"):  # coordinator and the project's guide are told
        assert client.get("/api/notifications", headers=as_user(who)).json()[0]["title"] == "Review 3 requested"
    assert client.post("/api/reviews/request", json=req, headers=leader).status_code == 409
    # No marks while only requested – not even from the coordinator.
    assert client.put(f"/api/reviews/{rv['id']}/evaluations/coordinator", json={"marks": [], "comments": "x"}, headers=coord).status_code == 409
    # The guide can't schedule or accept.
    assert client.post(f"/api/reviews/{rv['id']}/date-request/resolve", json={"accept": True}, headers=faculty).status_code == 403
    # Coordinator schedules it via the editor: the request closes.
    r = client.put(f"/api/reviews/{rv['id']}", json=review_body(date="2027-03-16", venue="Hall 3"), headers=coord)
    assert r.status_code == 200 and r.json()["status"] == "Scheduled" and r.json()["dateRequest"] is None
    assert client.get("/api/notifications", headers=leader).json()[0]["title"] == "Review 3 scheduled"

    # Leader asks to move a scheduled review; coordinator declines, then accepts a second one.
    assert client.post("/api/reviews/r3/date-request", json={"date": "2027-01-20", "note": "Exam"}, headers=faculty).status_code == 403
    r = client.post("/api/reviews/r3/date-request", json={"date": "2027-01-20", "note": "Exam"}, headers=leader)
    assert r.status_code == 200 and r.json()["dateRequest"]["note"] == "Exam"
    assert client.get("/api/notifications", headers=faculty).json()[0]["title"] == "New date requested for Review 2"
    r = client.post("/api/reviews/r3/date-request/resolve", json={"accept": False}, headers=coord)
    assert r.status_code == 200 and r.json()["dateRequest"] is None and r.json()["date"] != "2027-01-20"
    assert client.get("/api/notifications", headers=leader).json()[0]["title"] == "Date request declined"
    assert client.post("/api/reviews/r3/date-request/resolve", json={"accept": True}, headers=coord).status_code == 404
    client.post("/api/reviews/r3/date-request", json={"date": "2027-01-22"}, headers=leader)
    r = client.post("/api/reviews/r3/date-request/resolve", json={"accept": True}, headers=coord)
    assert r.status_code == 200 and r.json()["date"] == "2027-01-22" and r.json()["status"] == "Scheduled"
    assert client.post("/api/reviews/r1/date-request", json={"date": "2027-01-22"}, headers=leader).status_code == 409  # completed


def test_leader_withdraws_only_open_requests(client, as_user):
    leader = as_user("leader")
    rv = client.post("/api/reviews/request", json={"projectId": "p1", "stage": "Final Review", "date": "2027-04-01"}, headers=leader).json()
    assert client.delete("/api/reviews/r3", headers=leader).status_code == 403
    assert client.delete(f"/api/reviews/{rv['id']}", headers=as_user("student")).status_code == 403
    assert client.delete(f"/api/reviews/{rv['id']}", headers=leader).status_code == 200
    assert client.get(f"/api/reviews/{rv['id']}", headers=leader).status_code == 404


def test_three_separate_evaluation_sections(client, as_user):
    panel, panel2, faculty, coord, leader = as_user(PANEL), as_user(PANEL2), as_user("faculty"), as_user(COORD), as_user("leader")
    # Each panel member writes only their own panel evaluation.
    r = client.put("/api/reviews/r3/evaluations/panel/u18", json={"marks": marks(("u10", 25), ("u1", 24)), "comments": "Anil"}, headers=panel)
    assert r.status_code == 200, r.text
    assert section(r.json(), "panel", "u18")["marks"] == marks(("u10", 25), ("u1", 24))
    assert client.put("/api/reviews/r3/evaluations/panel/u18", json={"comments": "hijack"}, headers=panel2).status_code == 403
    assert client.put("/api/reviews/r3/evaluations/panel/u19", json={"marks": marks(("u10", 27)), "comments": "Meenakshi"}, headers=panel2).status_code == 200
    for sec in ("guide", "coordinator"):
        assert client.put(f"/api/reviews/r3/evaluations/{sec}", json={"comments": "no"}, headers=panel).status_code == 403
    # The guide writes only the guide section.
    r = client.put("/api/reviews/r3/evaluations/guide", json={"marks": marks(*((u, 28) for u in TEAM)), "comments": "Guide"}, headers=faculty)
    assert r.status_code == 200 and section(r.json(), "guide")["evaluatorId"] == "u13"
    assert client.put("/api/reviews/r3/evaluations/panel/u18", json={"comments": "no"}, headers=faculty).status_code == 403
    assert client.put("/api/reviews/r3/evaluations/coordinator", json={"comments": "no"}, headers=faculty).status_code == 403
    # The leader and students can't write any section.
    for who in (leader, as_user("student")):
        for path in ("panel/u18", "guide", "coordinator"):
            assert client.put(f"/api/reviews/r3/evaluations/{path}", json={"comments": "no"}, headers=who).status_code == 403
    # The coordinator writes their own section and may correct the others.
    r = client.put("/api/reviews/r3/evaluations/coordinator", json={"marks": marks(("u10", 20)), "comments": "Coord"}, headers=coord)
    assert r.status_code == 200 and section(r.json(), "coordinator")["evaluatorId"] == "u17"
    r = client.put("/api/reviews/r3/evaluations/panel/u18", json={"marks": marks(("u10", 26)), "comments": "Anil (corrected)"}, headers=coord)
    e = section(r.json(), "panel", "u18")
    assert e["evaluatorId"] == "u18" and e["updatedBy"] == "u17" and e["marks"] == marks(("u10", 26))
    # Sections stay separate.
    rv = client.get("/api/reviews/r3", headers=as_user("student")).json()
    assert {(e["section"], e["evaluatorId"]) for e in rv["evaluations"]} == {("panel", "u18"), ("panel", "u19"), ("guide", "u13"), ("coordinator", "u17")}
    assert section(rv, "guide")["marks"][0]["score"] == 28 and section(rv, "panel", "u19")["comments"] == "Meenakshi"
    # Validation.
    assert client.put("/api/reviews/r3/evaluations/guide", json={"marks": marks(("u1", 31))}, headers=faculty).status_code == 422
    assert client.put("/api/reviews/r3/evaluations/guide", json={"marks": marks(("u5", 3))}, headers=faculty).status_code == 422
    assert client.put("/api/reviews/r3/evaluations/panel", json={}, headers=coord).status_code in (404, 405, 422)
    assert client.put("/api/reviews/r3/evaluations/panel/u1", json={}, headers=coord).status_code == 422  # not on the panel
    assert client.put("/api/reviews/r3/evaluations/bogus", json={}, headers=coord).status_code == 422
    # Maximum marks can't drop below marks already given.
    assert client.put("/api/reviews/r3", json=review_body(stage="Review 2", maxMarks=20), headers=coord).status_code == 422
    # Other projects stay hidden.
    assert client.put("/api/reviews/r8/evaluations/guide", json={"comments": "x"}, headers=faculty).status_code == 404
    assert client.put("/api/reviews/r8/evaluations/guide", json={"marks": marks(("u8", 40))}, headers=as_user("other_faculty")).status_code == 200
    assert client.delete("/api/reviews/r8", headers=coord).status_code == 200
    assert client.get("/api/reviews/r8", headers=coord).status_code == 404


def test_sample_reviews_have_three_sections(client, as_user):
    rv = client.get("/api/reviews/r1", headers=as_user("student")).json()
    assert {e["section"] for e in rv["evaluations"]} == {"panel", "guide", "coordinator"}
    assert len([e for e in rv["evaluations"] if e["section"] == "panel"]) == 2
    r9 = client.get("/api/reviews/r9", headers=as_user(COORD)).json()
    assert r9["status"] == "Requested" and r9["dateRequest"]["requestedBy"] == "u11"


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
    assert client.delete(f"/api/reviews/r2/attachments/{att['id']}", headers=as_user("faculty")).status_code == 403
    assert client.post("/api/reviews/r2/attachments", data={"kind": "Report"}, files={"file": ("y.pdf", io.BytesIO(b"%PDF"), "application/pdf")}, headers=as_user("faculty")).status_code == 403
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
