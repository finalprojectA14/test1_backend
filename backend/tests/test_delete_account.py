"""Permanent self-service account deletion, and handing over team leadership first."""
from sqlalchemy import func, select

from app.db.session import SessionLocal
from app.models import Comment, Notification, Project, Task, Team, TeamMember, User


def _me(client, headers):
    return client.get("/api/auth/me", headers=headers).json()


def test_delete_needs_password_and_exact_phrase(client, as_user):
    student = as_user("student")
    me = _me(client, student)
    check = client.get(f"/api/users/{me['id']}/delete-check", headers=student).json()
    assert check == {"blockers": [], "phrase": f"delete {me['email']}"}
    url = f"/api/users/{me['id']}/delete"
    assert client.post(url, json={"password": "wrong1", "confirmation": check["phrase"]}, headers=student).status_code == 400
    assert client.post(url, json={"password": "demo123", "confirmation": "delete my account"}, headers=student).status_code == 422
    assert client.post(url, json={"password": "demo123", "confirmation": check["phrase"]}, headers=as_user("leader")).status_code == 403
    assert _me(client, student)["id"] == me["id"]  # nothing happened yet

    with SessionLocal() as db:
        tasks_before = db.scalar(select(func.count()).select_from(Task))
        assigned = db.scalar(select(func.count()).select_from(Task).where(Task.assignee_id == me["id"]))
        comments = db.scalar(select(func.count()).select_from(Comment).where(Comment.user_id == me["id"]))
    assert assigned > 0
    r = client.post(url, json={"password": "demo123", "confirmation": f"  DELETE {me['email'].upper()} "}, headers=student)
    assert r.status_code == 200

    with SessionLocal() as db:
        assert db.get(User, me["id"]) is None
        assert db.scalar(select(func.count()).select_from(TeamMember).where(TeamMember.user_id == me["id"])) == 0
        assert db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == me["id"])) == 0
        assert db.scalar(select(func.count()).select_from(Task)) == tasks_before  # the team's work stays…
        assert db.scalar(select(func.count()).select_from(Task).where(Task.assignee_id.is_(None))) >= assigned  # …unassigned
        assert db.scalar(select(func.count()).select_from(Comment).where(Comment.user_id.is_(None))) >= comments
    # Gone for good: the old session and the password no longer work.
    assert client.get("/api/auth/me", headers=student).status_code == 401
    assert client.post("/api/auth/login", json={"email": me["email"], "password": "demo123"}).status_code == 401
    # Other people's pages still load.
    leader = as_user("leader")
    assert client.get("/api/tasks", headers=leader).status_code == 200
    assert client.get("/api/teams", headers=leader).status_code == 200


def test_leader_hands_over_before_deleting(client, as_user):
    leader = as_user("leader")
    me = _me(client, leader)
    check = client.get(f"/api/users/{me['id']}/delete-check", headers=leader).json()
    assert check["blockers"] and "Make leader" in check["blockers"][0]
    assert client.post(f"/api/users/{me['id']}/delete", json={"password": "demo123", "confirmation": check["phrase"]}, headers=leader).status_code == 409

    with SessionLocal() as db:
        team = db.scalar(select(Team).where(Team.leader_id == me["id"]))
        team_id = team.id
        member = next(m for m in team.members if m.user_id != me["id"])
        new_id, new_role = member.user_id, member.role
    assert client.post(f"/api/teams/{team_id}/leader", json={"userId": new_id}, headers=as_user("faculty")).status_code in (403, 404)
    r = client.post(f"/api/teams/{team_id}/leader", json={"userId": new_id}, headers=leader)
    assert r.status_code == 200 and r.json()["leaderId"] == new_id
    roles = {m["userId"]: m["role"] for m in r.json()["members"]}
    assert roles[new_id] == "Team Leader" and roles[me["id"]] == new_role
    with SessionLocal() as db:
        assert db.get(User, new_id).role == "leader" and db.get(User, me["id"]).role == "student"

    assert client.get(f"/api/users/{me['id']}/delete-check", headers=leader).json()["blockers"] == []
    assert client.post(f"/api/users/{me['id']}/delete", json={"password": "demo123", "confirmation": check["phrase"]}, headers=leader).status_code == 200


def test_guides_and_last_coordinator_are_protected(client, as_user):
    faculty = as_user("faculty")
    me = _me(client, faculty)
    blockers = client.get(f"/api/users/{me['id']}/delete-check", headers=faculty).json()["blockers"]
    assert blockers and "guide" in blockers[0]
    with SessionLocal() as db:
        assert db.scalar(select(Project.id).where(Project.guide_id == me["id"]).limit(1))

    coord = as_user("coordinator@tasknest.edu")
    c = _me(client, coord)
    assert any("only coordinator" in b for b in client.get(f"/api/users/{c['id']}/delete-check", headers=coord).json()["blockers"])


def test_panel_member_can_delete(client, as_user):
    panel = as_user("anil.kumar@tasknest.edu")
    me = _me(client, panel)
    phrase = client.get(f"/api/users/{me['id']}/delete-check", headers=panel).json()["phrase"]
    assert client.post(f"/api/users/{me['id']}/delete", json={"password": "demo123", "confirmation": phrase}, headers=panel).status_code == 200
    assert client.get("/api/reviews", headers=as_user("coordinator@tasknest.edu")).status_code == 200


# ---------------------------------------------------------------- coordinator removes someone else

def _remove(client, coord, target_id, phrase, **extra):
    return client.post(f"/api/users/{target_id}/remove", json={"password": "demo123", "confirmation": phrase, **extra}, headers=coord)


def test_coordinator_removes_a_student_and_others_cannot(client, as_user):
    coord = as_user("coordinator@tasknest.edu")
    target = _me(client, as_user("student"))
    check = client.get(f"/api/users/{target['id']}/remove-check", headers=coord).json()
    assert check["blockers"] == [] and check["phrase"] == f"delete {target['email']}" and check["openTasks"] >= 0
    for who in ("leader", "faculty", "priya"):
        assert client.get(f"/api/users/{target['id']}/remove-check", headers=as_user(who)).status_code == 403
        assert _remove(client, as_user(who), target["id"], check["phrase"]).status_code == 403
    assert client.post(f"/api/users/{target['id']}/remove", json={"password": "wrong1", "confirmation": check["phrase"]}, headers=coord).status_code == 400
    assert _remove(client, coord, target["id"], "delete someone").status_code == 422
    me = _me(client, coord)
    assert _remove(client, coord, me["id"], f"delete {me['email']}").status_code == 400  # not yourself, use Profile

    assert _remove(client, coord, target["id"], check["phrase"]).status_code == 200
    with SessionLocal() as db:
        assert db.get(User, target["id"]) is None
    assert client.post("/api/auth/login", json={"email": target["email"], "password": "demo123"}).status_code == 401
    assert _remove(client, coord, target["id"], check["phrase"]).status_code == 404


def test_coordinator_picks_new_leader_when_removing_a_leader(client, as_user):
    coord = as_user("coordinator@tasknest.edu")
    target = _me(client, as_user("leader"))
    check = client.get(f"/api/users/{target['id']}/remove-check", headers=coord).json()
    lead = [b for b in check["blockers"] if b["kind"] == "lead"]
    assert lead and lead[0]["members"]
    team_id, new_id = lead[0]["teamId"], lead[0]["members"][0]
    assert _remove(client, coord, target["id"], check["phrase"]).status_code == 409  # no new leader chosen
    assert _remove(client, coord, target["id"], check["phrase"], newLeaders={team_id: "nobody"}).status_code == 404
    with SessionLocal() as db:
        assert db.get(User, target["id"]) is not None  # a failed attempt changes nothing
        assert db.get(Team, team_id).leader_id == target["id"]

    assert _remove(client, coord, target["id"], check["phrase"], newLeaders={team_id: new_id}).status_code == 200
    with SessionLocal() as db:
        team = db.get(Team, team_id)
        assert team.leader_id == new_id and db.get(User, new_id).role == "leader"
        assert db.get(User, target["id"]) is None
        assert db.scalar(select(func.count()).select_from(Notification).where(Notification.user_id == new_id, Notification.title == "You are now the team leader")) == 1


def test_coordinator_must_replace_a_guide_first(client, as_user):
    coord = as_user("coordinator@tasknest.edu")
    target = _me(client, as_user("faculty"))
    check = client.get(f"/api/users/{target['id']}/remove-check", headers=coord).json()
    assert check["blockers"] and all(b["kind"] == "guide" for b in check["blockers"])
    assert _remove(client, coord, target["id"], check["phrase"]).status_code == 409

    # Replace the guide everywhere, then removal works.
    other = _me(client, as_user("other_faculty"))
    for b in check["blockers"]:
        if "projectId" in b:
            assert client.put(f"/api/projects/{b['projectId']}/guide", json={"guideId": other["id"]}, headers=coord).status_code == 200
        else:
            team = client.get(f"/api/teams/{b['teamId']}", headers=coord).json()
            r = client.put(f"/api/teams/{b['teamId']}/staff", json={"facultyId": other["id"], "panelIds": [p for p in team["panelIds"] if p != target["id"]]}, headers=coord)
            assert r.status_code == 200, r.text
    assert client.get(f"/api/users/{target['id']}/remove-check", headers=coord).json()["blockers"] == []
    assert _remove(client, coord, target["id"], check["phrase"]).status_code == 200


def test_coordinator_can_hand_over_leadership_directly(client, as_user):
    coord = as_user("coordinator@tasknest.edu")
    leader = _me(client, as_user("leader"))
    with SessionLocal() as db:
        team = db.scalar(select(Team).where(Team.leader_id == leader["id"]))
        team_id, new_id = team.id, next(m.user_id for m in team.members if m.user_id != leader["id"])
    assert client.post(f"/api/teams/{team_id}/leader", json={"userId": new_id}, headers=as_user("faculty")).status_code in (403, 404)
    assert client.post(f"/api/teams/{team_id}/leader", json={"userId": new_id}, headers=coord).json()["leaderId"] == new_id
