def test_create_team_makes_creator_leader(client, as_user):
    h = as_user("other_leader")
    r = client.post("/api/teams", json={"name": "Team Gamma", "description": "New", "facultyId": "u14"}, headers=h)
    assert r.status_code == 201, r.text
    team = r.json()
    assert team["leaderId"] == "u12" and team["members"][0] == {**team["members"][0], "userId": "u12", "role": "Team Leader"}
    assert client.post("/api/teams", json={"name": "Bad Guide", "facultyId": "u1"}, headers=h).status_code == 422


def test_member_management(client, as_user):
    leader = as_user("leader")
    r = client.post("/api/teams/t1/members", json={"mode": "existing", "userId": "u15", "role": "Developer"}, headers=leader)
    assert r.status_code == 201 and any(m["userId"] == "u15" for m in r.json()["members"])
    assert client.post("/api/teams/t1/members", json={"mode": "existing", "userId": "u15", "role": "Developer"}, headers=leader).status_code == 409
    assert client.post("/api/teams/t1/members", json={"mode": "existing", "userId": "u13", "role": "Developer"}, headers=leader).status_code == 422  # faculty
    assert client.get("/api/notifications", headers=as_user("ishaan@tasknest.edu")).json()[0]["title"] == "Added to a team"
    r = client.patch("/api/teams/t1/members/u15", json={"role": "Tester / QA"}, headers=leader)
    assert next(m for m in r.json()["members"] if m["userId"] == "u15")["role"] == "Tester / QA"
    assert client.delete("/api/teams/t1/members/u10", headers=leader).status_code == 400  # leader
    r = client.delete("/api/teams/t1/members/u15", headers=leader)
    assert r.status_code == 200 and all(m["userId"] != "u15" for m in r.json()["members"])


def test_add_existing_member_ignores_blank_invite_fields(client, as_user):
    """The Add member form sends the unused "invite" fields as empty strings; that must not be an error."""
    leader = as_user("leader")
    body = {"mode": "existing", "userId": "u15", "name": "", "email": "", "department": "", "role": "Developer"}
    r = client.post("/api/teams/t1/members", json=body, headers=leader)
    assert r.status_code == 201, r.text
    assert any(m["userId"] == "u15" for m in r.json()["members"])
    # Blank fields in "new" mode are still rejected with a clear message.
    r = client.post("/api/teams/t1/members", json={"mode": "new", "name": "", "email": "", "role": "Developer"}, headers=leader)
    assert r.status_code == 422 and "full name and email" in r.text


def test_invite_new_member_creates_passwordless_student(client, as_user):
    leader = as_user("leader")
    r = client.post("/api/teams/t1/members", json={"mode": "new", "name": "Zoya Khan", "email": "zoya@tasknest.edu", "department": "CS", "role": "Developer"}, headers=leader)
    assert r.status_code == 201, r.text
    # No password was set, so sign-in fails until the student uses "Forgot password".
    assert client.post("/api/auth/login", json={"email": "zoya@tasknest.edu", "password": "demo123"}).status_code == 401
    dup = client.post("/api/teams/t1/members", json={"mode": "new", "name": "Again", "email": "zoya@tasknest.edu", "role": "Developer"}, headers=leader)
    assert dup.status_code == 409


def test_update_team(client, as_user):
    leader = as_user("leader")
    r = client.put("/api/teams/t1", json={"name": "Team Alpha+", "facultyId": "u14"}, headers=leader)
    assert r.status_code == 200 and r.json()["facultyId"] == "u14"
    assert client.put("/api/teams/t1", json={"name": "Nope"}, headers=as_user("student")).status_code == 403
