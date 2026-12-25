"""Coordinator resets the password of an older faculty guide / panel account."""

COORD = "coordinator@tasknest.edu"


def _login(client, email, password):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_coordinator_resets_staff_password(client, as_user):
    coord = as_user(COORD)
    # Weak or missing passwords are refused.
    for bad in ("", "ab1", "abcdefgh", "12345678"):
        r = client.post("/api/users/u18/reset-password", json={"password": bad}, headers=coord)
        assert r.status_code == 422, bad
    r = client.post("/api/users/u18/reset-password", json={"password": " fresh2026 "}, headers=coord)
    assert r.status_code == 200, r.text
    assert "fresh" not in r.text
    # The old password stops working, the new one (trimmed) works, and they are told to change it.
    assert _login(client, "anil.kumar@tasknest.edu", "demo123").status_code == 401
    login = _login(client, "anil.kumar@tasknest.edu", "fresh2026")
    assert login.status_code == 200
    auth = {"Authorization": f"Bearer {login.json()['token']}"}
    assert any(n["title"] == "Password reset" for n in client.get("/api/notifications", headers=auth).json())
    # Faculty guides too.
    assert client.post("/api/users/u13/reset-password", json={"password": "guide2026"}, headers=coord).status_code == 200
    assert _login(client, "kavitha.rao@tasknest.edu", "guide2026").status_code == 200


def test_reset_password_is_coordinator_only_and_staff_only(client, as_user):
    coord = as_user(COORD)
    body = {"password": "fresh2026"}
    # Only the coordinator may reset.
    for who in ("leader", "student", "faculty", "anil.kumar@tasknest.edu"):
        assert client.post("/api/users/u19/reset-password", json=body, headers=as_user(who)).status_code == 403, who
    # Students, leaders and the coordinator account itself are not reset this way.
    for target in ("u1", "u11", "u17"):
        assert client.post(f"/api/users/{target}/reset-password", json=body, headers=coord).status_code == 403, target
    assert client.post("/api/users/nope/reset-password", json=body, headers=coord).status_code == 404
    assert _login(client, "meenakshi.iyer@tasknest.edu", "demo123").status_code == 200
