"""Opt-in consent to use one's records for training, and the training data filter."""
from datetime import date, datetime

from ml.dataset import consenting_only


def test_consent_is_opt_in_private_and_self_only(client, as_user):
    student = as_user("student")
    me = client.get("/api/auth/me", headers=student).json()
    assert me["trainingConsent"] is False and me["trainingConsentAt"] is None  # off until the student agrees

    r = client.put(f"/api/users/{me['id']}/training-consent", json={"consent": True}, headers=student)
    assert r.status_code == 200 and r.json()["trainingConsent"] is True and r.json()["trainingConsentAt"]
    assert client.get("/api/auth/me", headers=student).json()["trainingConsent"] is True

    # Nobody else sees it or can change it.
    seen = client.get(f"/api/users/{me['id']}", headers=as_user("coordinator@tasknest.edu")).json()
    assert seen["trainingConsent"] is False and seen["trainingConsentAt"] is None
    listed = {u["id"]: u for u in client.get("/api/users", headers=as_user("leader")).json()}
    assert listed[me["id"]]["trainingConsent"] is False
    assert client.put(f"/api/users/{me['id']}/training-consent", json={"consent": False}, headers=as_user("leader")).status_code == 403

    r = client.put(f"/api/users/{me['id']}/training-consent", json={"consent": False}, headers=student)
    assert r.json()["trainingConsent"] is False  # withdrawn as easily as given
    assert client.put(f"/api/users/{me['id']}/training-consent", json={}, headers=student).status_code == 422


def _records():
    d = date(2026, 1, 5)
    task = lambda tid, pid, who: {"id": tid, "project_id": pid, "assignee_id": who, "priority": "Medium", "deadline": d,
                                  "created_at": datetime(2026, 1, 1),  # noqa: DTZ001
                                  "completed_at": None, "n_subtasks": 0, "dependency_ids": [], "text": ""}
    return {
        "projects": {"p1": {"id": "p1", "team_id": "t1"}, "p2": {"id": "p2", "team_id": "t2"}, "p3": {"id": "p3", "team_id": "t3"}},
        "tasks": [task("a", "p1", "u1"), task("b", "p1", "u2"), task("c", "p1", None), task("d", "p2", "u3"), task("e", "p2", "u4"), task("f", "p1", "gone")],
        "users": {u: {"id": u, "skills": []} for u in ("u1", "u2", "u3", "u4", "gone")},
        "reviews": [{"project_id": "p1"}, {"project_id": "p2"}],
    }


def test_training_uses_only_fully_consenting_teams():
    members = {"t1": {"u1", "u2"}, "t2": {"u3", "u4"}}  # t3 has no members
    consent = {"u1": True, "u2": True, "u3": True, "u4": False, "gone": False}
    kept, skipped = consenting_only(_records(), consent, members)
    assert set(kept["projects"]) == {"p1"} and skipped == 2  # p2: u4 said no; p3: no members
    assert [t["id"] for t in kept["tasks"]] == ["a", "b", "c"]  # "f" belongs to someone who left and didn't agree
    assert set(kept["users"]) == {"u1", "u2"} and kept["reviews"] == [{"project_id": "p1"}]
    none, skipped = consenting_only(_records(), {}, members)
    assert none["projects"] == {} and none["tasks"] == [] and skipped == 3


def test_coordinator_sees_consent_counts_only(client, as_user):
    coord = as_user("coordinator@tasknest.edu")
    assert client.get("/api/ai/training-progress", headers=as_user("leader")).status_code == 403
    assert client.get("/api/ai/training-progress", headers=as_user("faculty")).status_code == 403
    before = client.get("/api/ai/training-progress", headers=coord).json()
    assert before["studentsAgreed"] == 0 and before["students"] > 0 and not any(t["ready"] for t in before["teams"])
    assert before["taskDelay"]["tasks"] == 0 and before["taskDelay"]["need"] == {"tasks": 200, "late": 30, "projects": 20}
    assert before["projectRisk"]["need"] == {"projects": 67, "poor": 10}  # 3 snapshots per completed project
    assert all(set(t) == {"teamId", "name", "members", "agreed", "ready"} for t in before["teams"])  # counts, never who

    team = next(t for t in before["teams"] if t["members"] > 1)
    members = [m["userId"] for m in client.get(f"/api/teams/{team['teamId']}", headers=coord).json()["members"]]
    from app.db.session import SessionLocal
    from app.models import User
    with SessionLocal() as db:
        for uid in members[:-1]:
            db.get(User, uid).training_consent = True
        db.commit()
    partial = next(t for t in client.get("/api/ai/training-progress", headers=coord).json()["teams"] if t["teamId"] == team["teamId"])
    assert partial["agreed"] == len(members) - 1 and not partial["ready"]
    with SessionLocal() as db:
        db.get(User, members[-1]).training_consent = True
        db.commit()
    after = client.get("/api/ai/training-progress", headers=coord).json()
    assert next(t for t in after["teams"] if t["teamId"] == team["teamId"])["ready"]
    assert after["studentsAgreed"] == before["studentsAgreed"] + len(members)
