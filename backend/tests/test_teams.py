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


def test_invite_new_member_with_temporary_password(client, as_user):
    leader = as_user("leader")
    body = {"mode": "new", "name": "Zoya Khan", "email": "zoya@tasknest.edu", "department": "CS", "role": "Developer"}
    # A temporary password is required and must mix letters and numbers.
    for bad in (None, "", "abcdefgh", "12345678", "ab1"):
        r = client.post("/api/teams/t1/members", json={**body, "password": bad}, headers=leader)
        assert r.status_code == 422 and "temporary password" in r.text, bad
    r = client.post("/api/teams/t1/members", json={**body, "password": " temp1234 "}, headers=leader)
    assert r.status_code == 201, r.text
    assert "password" not in r.text.lower()
    # The student signs in with it (spaces trimmed), is told to change it, and can change it.
    login = client.post("/api/auth/login", json={"email": "zoya@tasknest.edu", "password": "temp1234"})
    assert login.status_code == 200 and login.json()["user"]["role"] == "student"
    uid, auth = login.json()["user"]["id"], {"Authorization": f"Bearer {login.json()['token']}"}
    assert "temporary password" in client.get("/api/notifications", headers=auth).json()[0]["message"]
    assert client.post(f"/api/users/{uid}/password", json={"current": "temp1234", "next": "mine5678"}, headers=auth).status_code == 200
    assert client.post("/api/auth/login", json={"email": "zoya@tasknest.edu", "password": "temp1234"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "zoya@tasknest.edu", "password": "mine5678"}).status_code == 200
    dup = client.post("/api/teams/t1/members", json={**body, "name": "Again", "password": "temp1234"}, headers=leader)
    assert dup.status_code == 409
    # Adding an existing student ignores any password sent along.
    r = client.post("/api/teams/t1/members", json={"mode": "existing", "userId": "u15", "password": "x", "role": "Developer"}, headers=leader)
    assert r.status_code == 201


def test_update_team(client, as_user):
    leader = as_user("leader")
    r = client.put("/api/teams/t1", json={"name": "Team Alpha+", "facultyId": "u14"}, headers=leader)
    assert r.status_code == 200 and r.json()["facultyId"] == "u14"
    assert client.put("/api/teams/t1", json={"name": "Nope"}, headers=as_user("student")).status_code == 403
