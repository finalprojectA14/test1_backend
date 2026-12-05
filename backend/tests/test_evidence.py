import io


def upload(client, h, task="k5", name="report.pdf", data=b"%PDF-1.4 test", note="v1", link=""):
    files = {"file": (name, io.BytesIO(data), "application/pdf")} if name else None
    return client.post(f"/api/tasks/{task}/evidence", data={"note": note, "link": link}, files=files, headers=h)


def test_upload_download_review_flow(client, as_user):
    student, faculty, leader = as_user("student"), as_user("faculty"), as_user("leader")
    r = upload(client, student)
    assert r.status_code == 201, r.text
    ev = r.json()["evidence"][-1]
    assert ev["name"] == "report.pdf" and ev["size"] == 13 and ev["hasFile"] and ev["reviewStatus"] == "Pending" and ev["uploadedBy"] == "u1"
    for who in (leader, faculty):
        assert client.get("/api/notifications", headers=who).json()[0]["title"] == "Evidence uploaded"
    f = client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=faculty)
    assert f.status_code == 200 and f.content == b"%PDF-1.4 test" and "report.pdf" in f.headers["content-disposition"]
    assert client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=as_user("other_leader")).status_code == 404

    assert client.patch(f"/api/tasks/k5/evidence/{ev['id']}/review", json={"status": "Approved"}, headers=leader).status_code == 403
    assert client.patch(f"/api/tasks/k5/evidence/{ev['id']}/review", json={"status": "Approved"}, headers=as_user("other_faculty")).status_code == 404
    assert client.patch(f"/api/tasks/k5/evidence/{ev['id']}/review", json={"status": "Needs Revision", "comment": " "}, headers=faculty).status_code == 422
    r = client.patch(f"/api/tasks/k5/evidence/{ev['id']}/review", json={"status": "Approved", "comment": "Nice"}, headers=faculty)
    assert r.json()["evidence"][-1]["reviewStatus"] == "Approved" and r.json()["evidence"][-1]["reviewedBy"] == "u13"
    assert client.get("/api/notifications", headers=student).json()[0]["title"] == "Evidence approved"
    # Approved evidence can no longer be removed by the uploader, but the leader can.
    assert client.delete(f"/api/tasks/k5/evidence/{ev['id']}", headers=student).status_code == 403
    assert client.delete(f"/api/tasks/k5/evidence/{ev['id']}", headers=leader).status_code == 200
    assert client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=faculty).status_code == 404


def test_link_evidence(client, as_user):
    r = upload(client, as_user("student"), name=None, link="https://github.com/example/repo")
    assert r.status_code == 201 and r.json()["evidence"][-1]["type"] == "text/uri-list"
    assert upload(client, as_user("student"), name=None, link="javascript:alert(1)").status_code == 422
    assert upload(client, as_user("student"), name=None, link="").status_code == 422


def test_upload_rules(client, as_user):
    student = as_user("student")
    assert upload(client, student, name="virus.exe").status_code == 415
    assert upload(client, student, data=b"x" * (1024 * 1024 + 1)).status_code == 413  # MAX_UPLOAD_MB=1 in tests
    assert upload(client, student, data=b"").status_code == 400
    assert upload(client, as_user("priya")).status_code == 403  # not the assignee of k5


def test_path_traversal_filename_is_neutralised(client, as_user):
    r = upload(client, as_user("student"), name="../../etc/passwd.txt")
    assert r.status_code == 201 and r.json()["evidence"][-1]["name"] == "passwd.txt"
