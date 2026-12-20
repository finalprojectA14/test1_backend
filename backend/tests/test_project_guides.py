"""Per-project faculty guides: chosen by the team leader, changeable by the leader and the coordinator."""
import io

COORD, PANEL = "coordinator@tasknest.edu", "anil.kumar@tasknest.edu"
KAVITHA, SURESH = "faculty", "other_faculty"  # u13 (team default guide of Team Alpha) and u14

NEW_PROJECT = {
    "title": "Guide Picker Project", "description": "A project created to test choosing the guide per project.",
    "teamId": "t1", "category": "Web Application", "startDate": "2027-01-01", "endDate": "2027-04-01",
}


def ids(client, h, path="/api/projects"):
    return {x["id"] for x in client.get(path, headers=h).json()}


def titles(client, h):
    return [n["title"] for n in client.get("/api/notifications", headers=h).json()]


def test_leader_chooses_the_guide_when_creating(client, as_user):
    leader, kavitha, suresh = as_user("leader"), as_user(KAVITHA), as_user(SURESH)
    r = client.post("/api/projects", json={**NEW_PROJECT, "guideId": "u14"}, headers=leader)
    assert r.status_code == 201, r.text
    p = r.json()
    assert p["guideId"] == "u14"
    assert client.get(f"/api/projects/{p['id']}", headers=suresh).status_code == 200
    assert p["id"] in ids(client, suresh)
    # The team's default guide does not see a project someone else guides.
    assert client.get(f"/api/projects/{p['id']}", headers=kavitha).status_code == 404
    assert p["id"] not in ids(client, kavitha) and "p1" in ids(client, kavitha)
    assert client.get("/api/notifications", headers=suresh).json()[0]["title"] == "New project to guide"

    # No guide given: the team's default guide.
    r = client.post("/api/projects", json={**NEW_PROJECT, "title": "Default Guide Project"}, headers=leader)
    assert r.status_code == 201 and r.json()["guideId"] == "u13"
    # Only active faculty accounts can guide.
    for bad in ("u1", "u18", "nobody"):
        assert client.post("/api/projects", json={**NEW_PROJECT, "guideId": bad}, headers=leader).status_code == 422


def test_coordinator_and_leader_change_the_guide(client, as_user):
    coord, leader, kavitha, suresh = as_user(COORD), as_user("leader"), as_user(KAVITHA), as_user(SURESH)
    r = client.put("/api/projects/p1/guide", json={"guideId": "u14"}, headers=coord)
    assert r.status_code == 200 and r.json()["guideId"] == "u14"
    assert client.get("/api/projects/p1", headers=kavitha).status_code == 404
    assert client.get("/api/reviews/r2", headers=kavitha).status_code == 404
    assert "p1" in ids(client, suresh) and {"p1", "p4"} <= {r["projectId"] for r in client.get("/api/reviews", headers=suresh).json()}
    assert "Guide changed" in titles(client, kavitha) and "Guide changed" in titles(client, leader)
    assert client.get("/api/notifications", headers=suresh).json()[0]["title"] == "New project to guide"
    assert client.get("/api/activities?projectId=p1", headers=coord).json()[0]["message"].startswith("made Prof. Suresh Menon the guide")

    # The leader changes it back through the project form.
    r = client.put("/api/projects/p1", json={"guideId": "u13"}, headers=leader)
    assert r.status_code == 200 and r.json()["guideId"] == "u13"
    assert client.put("/api/projects/p1", json={"guideId": "u2"}, headers=leader).status_code == 422
    # ...or with the guide endpoint.
    assert client.put("/api/projects/p1/guide", json={"guideId": "u14"}, headers=leader).status_code == 200
    assert client.put("/api/projects/p1/guide", json={"guideId": "u3"}, headers=leader).status_code == 422


def test_who_cannot_change_the_guide(client, as_user):
    body = {"guideId": "u14"}
    assert client.put("/api/projects/p1/guide", json=body, headers=as_user("student")).status_code == 403
    assert client.put("/api/projects/p1/guide", json=body, headers=as_user(KAVITHA)).status_code == 403  # the guide
    assert client.put("/api/projects/p1/guide", json=body, headers=as_user(PANEL)).status_code == 403
    assert client.put("/api/projects/p1/guide", json=body, headers=as_user("other_leader")).status_code == 404
    assert client.put("/api/projects/nope/guide", json=body, headers=as_user(COORD)).status_code == 404
    assert client.get("/api/projects/p1", headers=as_user("student")).json()["guideId"] == "u13"


def test_guide_rights_follow_the_project(client, as_user):
    coord, student, kavitha, suresh = as_user(COORD), as_user("student"), as_user(KAVITHA), as_user(SURESH)
    ev = client.post("/api/tasks/k5/evidence", data={"note": "v1"}, files={"file": ("r.pdf", io.BytesIO(b"%PDF-1.4 x"), "application/pdf")}, headers=student).json()["evidence"][-1]
    client.put("/api/projects/p1/guide", json={"guideId": "u14"}, headers=coord)

    # Evidence review, remarks and grading belong to the new guide only.
    approve = {"status": "Approved", "comment": "ok"}
    assert client.patch(f"/api/tasks/k5/evidence/{ev['id']}/review", json=approve, headers=kavitha).status_code == 404
    assert client.patch(f"/api/tasks/k5/evidence/{ev['id']}/review", json=approve, headers=suresh).status_code == 200
    assert client.put("/api/projects/p1", json={"facultyRemarks": "Old guide"}, headers=kavitha).status_code == 404
    assert client.put("/api/projects/p1", json={"facultyRemarks": "New guide"}, headers=suresh).json()["facultyRemarks"] == "New guide"
    marks = [{"userId": u, "score": 20} for u in ("u10", "u1", "u2", "u3", "u4")]
    review = {"projectId": "p1", "stage": "Review 2", "status": "Completed", "date": "2027-02-10", "mode": "Offline", "venue": "",
              "panelIds": [], "externalPanel": [], "maxMarks": 30, "comments": "", "summary": "Done", "requirementChanges": [], "marks": marks}
    assert client.put("/api/reviews/r3", json=review, headers=suresh).status_code == 200
    # The report names the project's guide.
    assert client.get("/api/reports/projects/p1/summary", headers=suresh).json()["facultyName"] == "Prof. Suresh Menon"
    # New evidence notifies the new guide.
    client.post("/api/tasks/k5/evidence", data={"note": "v2"}, files={"file": ("s.pdf", io.BytesIO(b"%PDF-1.4 y"), "application/pdf")}, headers=student)
    assert client.get("/api/notifications", headers=suresh).json()[0]["title"] == "Evidence uploaded"


def test_team_wide_suggestions_follow_the_guide(client, as_user):
    panel, coord = as_user(PANEL), as_user(COORD)
    s = client.post("/api/suggestions", json={"projectId": "p1", "visibility": "team", "text": "Show a live demo."}, headers=panel).json()
    assert s["id"] in ids(client, as_user(KAVITHA), "/api/suggestions")
    client.put("/api/projects/p1/guide", json={"guideId": "u14"}, headers=coord)
    assert s["id"] not in ids(client, as_user(KAVITHA), "/api/suggestions")
    assert s["id"] in ids(client, as_user(SURESH), "/api/suggestions")


def test_new_default_guide_can_move_active_projects(client, as_user):
    leader, coord = as_user("leader"), as_user(COORD)
    # Without the option only the team's default guide changes.
    r = client.put("/api/teams/t1", json={"facultyId": "u14"}, headers=leader)
    assert r.status_code == 200 and r.json()["facultyId"] == "u14"
    assert client.get("/api/projects/p1", headers=leader).json()["guideId"] == "u13"
    # With it, active projects move too; completed ones keep their guide.
    client.put("/api/teams/t1", json={"facultyId": "u13"}, headers=leader)
    client.put("/api/teams/t1", json={"facultyId": "u14", "applyToProjects": True}, headers=leader)
    assert client.get("/api/projects/p1", headers=leader).json()["guideId"] == "u14"
    assert client.get("/api/projects/p3", headers=leader).json()["guideId"] == "u13"
    assert "(“Smart Campus Navigation App”)" in client.get("/api/notifications", headers=as_user(SURESH)).json()[0]["message"]

    r = client.put("/api/teams/t2/staff", json={"facultyId": "u14", "panelIds": ["u18"], "applyToProjects": True}, headers=coord)
    assert r.status_code == 200
    assert client.get("/api/projects/p2", headers=coord).json()["guideId"] == "u14"
    assert "p2" in ids(client, as_user(SURESH))
