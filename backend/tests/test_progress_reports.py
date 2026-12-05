"""Values match the frontend's src/utils/progress.js for the same seed data (verified with a Node parity script)."""
EXPECTED_P1 = {"total": 13, "completed": 6, "inProgress": 3, "todo": 0, "overdue": 2, "blocked": 2, "pending": 7, "progress": 46}
EXPECTED_P1_CONTRIB = [["u3", 43, 31.6], ["u1", 26, 19.1], ["u10", 25, 18.4], ["u2", 22, 16.2], ["u4", 20, 14.7]]


def test_project_progress_matches_frontend(client, as_user):
    assert client.get("/api/progress/projects/p1", headers=as_user("faculty")).json() == EXPECTED_P1


def test_contribution_matches_frontend(client, as_user):
    rows = client.get("/api/progress/projects/p1/contribution", headers=as_user("leader")).json()
    assert [[r["userId"], r["score"], r["contribution"]] for r in rows] == EXPECTED_P1_CONTRIB
    assert round(sum(r["contribution"] for r in rows)) == 100


def test_completing_task_changes_progress(client, as_user):
    student = as_user("student")
    client.patch("/api/tasks/k5/status", json={"status": "Completed"}, headers=student)
    stats = client.get("/api/progress/projects/p1", headers=student).json()
    assert stats["completed"] == 7 and stats["progress"] == 54


def test_member_progress(client, as_user):
    m = client.get("/api/progress/members/u1", headers=as_user("student")).json()
    assert m["userId"] == "u1" and m["assigned"] >= m["completed"]
    assert client.get("/api/progress/members/u1", headers=as_user("other_faculty")).status_code == 404


def test_summary_report(client, as_user):
    r = client.get("/api/reports/projects/p1/summary", headers=as_user("faculty")).json()
    assert r["teamName"] == "Team Alpha" and r["facultyName"] == "Dr. Kavitha Rao"
    assert r["stats"] == EXPECTED_P1 and len(r["members"]) == 5 and r["weights"]["completed_tasks"] == 10


def test_contribution_csv(client, as_user):
    r = client.get("/api/reports/projects/p1/contribution.csv", headers=as_user("faculty"))
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    lines = r.content.decode("utf-8-sig").splitlines()
    assert lines[0] == "Project,Smart Campus Navigation App"
    assert lines[6].startswith("Rahul Verma,Backend Developer,")
