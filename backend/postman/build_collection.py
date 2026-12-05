"""Generates TaskNest.postman_collection.json (run: python postman/build_collection.py).

Kept as code so the collection stays readable and easy to extend; the JSON output is what you import into Postman.
"""
import json
from pathlib import Path

HERE = Path(__file__).parent


def req(name, method, path, *, token=None, body=None, form=None, tests=(), prerequest=None):
    headers = [{"key": "Content-Type", "value": "application/json"}] if body is not None else []
    if token:
        headers.append({"key": "Authorization", "value": "Bearer {{" + token + "}}"})
    r = {"method": method, "header": headers, "url": {"raw": "{{baseUrl}}" + path, "host": ["{{baseUrl}}"], "path": [p for p in path.split("?")[0].split("/") if p]}}
    if "?" in path:
        r["url"]["query"] = [dict(zip(("key", "value"), kv.split("="))) for kv in path.split("?")[1].split("&")]
    if body is not None:
        r["body"] = {"mode": "raw", "raw": json.dumps(body, indent=2, ensure_ascii=False), "options": {"raw": {"language": "json"}}}
    if form is not None:
        r["body"] = {"mode": "formdata", "formdata": form}
    item = {"name": name, "request": r, "event": []}
    if tests:
        item["event"].append({"listen": "test", "script": {"type": "text/javascript", "exec": list(tests)}})
    if prerequest:
        item["event"].append({"listen": "prerequest", "script": {"type": "text/javascript", "exec": list(prerequest)}})
    return item


def status(code):
    return f"pm.test('status {code}', () => pm.response.to.have.status({code}));"


def save(var, expr):
    return f"pm.collectionVariables.set('{var}', {expr});"


def login(name, email, var):
    return req(name, "POST", "/auth/login", body={"email": email, "password": "{{demoPassword}}"}, tests=[
        status(200), "const j = pm.response.json();", "pm.test('returns token and user', () => { pm.expect(j.token).to.be.a('string'); pm.expect(j.user.email).to.eql('" + email + "'); });",
        save(var, "j.token"),
    ])


FUTURE = "{{futureDate}}"
folders = [
    ("0. Health", [req("Health check", "GET", "/health", tests=[status(200), "pm.test('database up', () => pm.expect(pm.response.json().database).to.eql('up'));"])]),
    ("1. Auth", [
        login("Login – team leader", "ananya@tasknest.edu", "leaderToken"),
        login("Login – student", "aarav@tasknest.edu", "studentToken"),
        login("Login – faculty", "kavitha.rao@tasknest.edu", "facultyToken"),
        req("Login – wrong password (401)", "POST", "/auth/login", body={"email": "ananya@tasknest.edu", "password": "wrong-password"}, tests=[
            status(401), "pm.test('error message', () => pm.expect(pm.response.json().message).to.include('incorrect'));"]),
        req("Register – new student", "POST", "/auth/register", body={"name": "Postman Student", "email": "postman.{{$timestamp}}@example.edu", "password": "abc12345", "role": "student", "department": "Computer Science", "rollNo": "PM-01"},
            tests=[status(201), "pm.test('role student', () => pm.expect(pm.response.json().user.role).to.eql('student'));"]),
        req("Register – faculty not allowed (422)", "POST", "/auth/register", body={"name": "Fake Faculty", "email": "fake.{{$timestamp}}@example.edu", "password": "abc12345", "role": "faculty", "department": "CS"}, tests=[status(422)]),
        req("Current user (me)", "GET", "/auth/me", token="leaderToken", tests=[status(200), "pm.test('is leader', () => pm.expect(pm.response.json().role).to.eql('leader'));"]),
        req("No token (401)", "GET", "/tasks", tests=[status(401)]),
        req("Forgot password", "POST", "/auth/forgot-password", body={"email": "aarav@tasknest.edu"}, tests=[status(200)]),
    ]),
    ("2. Users", [
        req("List users", "GET", "/users", token="studentToken", tests=[status(200), "pm.test('has users', () => pm.expect(pm.response.json().length).to.be.above(5));",
            "pm.test('others\\' phone hidden', () => { const u = pm.response.json().find(x => x.id === 'u2'); pm.expect(u.phone).to.eql(''); });"]),
        req("Update own profile", "PUT", "/users/u1", token="studentToken", body={"name": "Aarav Sharma", "email": "aarav@tasknest.edu", "phone": "+91 98450 11201", "department": "Computer Science", "rollNo": "CS21-014", "designation": "", "bio": "Front-end enthusiast.", "skills": ["React", "JavaScript", "Figma"]}, tests=[status(200)]),
        req("Update someone else's profile (403)", "PUT", "/users/u2", token="studentToken", body={"name": "Priya Nair", "email": "priya@tasknest.edu"}, tests=[status(403)]),
    ]),
    ("3. Teams", [
        req("List teams (leader)", "GET", "/teams", token="leaderToken", tests=[status(200), "pm.test('Team Alpha', () => pm.expect(pm.response.json()[0].id).to.eql('t1'));"]),
        req("Get team", "GET", "/teams/t1", token="leaderToken", tests=[status(200)]),
        req("Add existing student", "POST", "/teams/t1/members", token="leaderToken", body={"mode": "existing", "userId": "u15", "role": "Developer"}, tests=[status(201)]),
        req("Change member role", "PATCH", "/teams/t1/members/u15", token="leaderToken", body={"role": "Tester / QA"}, tests=[status(200)]),
        req("Remove member", "DELETE", "/teams/t1/members/u15", token="leaderToken", tests=[status(200)]),
        req("Student cannot add members (403)", "POST", "/teams/t1/members", token="studentToken", body={"mode": "existing", "userId": "u15", "role": "Developer"}, tests=[status(403)]),
    ]),
    ("4. Projects", [
        req("List projects", "GET", "/projects", token="leaderToken", tests=[status(200)]),
        req("Create project", "POST", "/projects", token="leaderToken", body={"title": "Postman Test Project", "description": "Project created by the Postman collection to exercise the API.", "teamId": "t1", "category": "Web Application", "status": "Active", "startDate": "2026-01-01", "endDate": "2027-06-30", "techStack": ["FastAPI", "React"], "objectives": ["Test every endpoint"]},
            tests=[status(201), save("projectId", "pm.response.json().id")]),
        req("Get project", "GET", "/projects/{{projectId}}", token="studentToken", tests=[status(200)]),
        req("Update project", "PUT", "/projects/{{projectId}}", token="leaderToken", body={"category": "Research"}, tests=[status(200), "pm.test('updated', () => pm.expect(pm.response.json().category).to.eql('Research'));"]),
        req("Faculty adds remarks", "PUT", "/projects/{{projectId}}", token="facultyToken", body={"facultyRemarks": "Good start."}, tests=[status(200)]),
        req("Faculty cannot edit title (403)", "PUT", "/projects/{{projectId}}", token="facultyToken", body={"title": "Changed by faculty"}, tests=[status(403)]),
    ]),
    ("5. Tasks", [
        req("Create task", "POST", "/tasks", token="leaderToken", body={"projectId": "{{projectId}}", "title": "Design database", "description": "ER diagram and tables", "assigneeId": "u1", "priority": "High", "deadline": FUTURE, "status": "To Do", "dependencies": [], "subtasks": [{"title": "ER diagram", "done": False}]},
            tests=[status(201), save("taskId", "pm.response.json().id"), save("subtaskId", "pm.response.json().subtasks[0].id")]),
        req("Create dependent task", "POST", "/tasks", token="leaderToken", body={"projectId": "{{projectId}}", "title": "Build API", "assigneeId": "u1", "priority": "Medium", "deadline": FUTURE, "dependencies": ["{{taskId}}"]},
            tests=[status(201), save("task2Id", "pm.response.json().id"), "pm.test('blocked', () => pm.expect(pm.response.json().effectiveStatus).to.eql('Blocked'));"]),
        req("Start blocked task (409)", "PATCH", "/tasks/{{task2Id}}/status", token="studentToken", body={"status": "In Progress"}, tests=[status(409)]),
        req("List tasks", "GET", "/tasks", token="studentToken", tests=[status(200)]),
        req("Get task", "GET", "/tasks/{{taskId}}", token="studentToken", tests=[status(200)]),
        req("Update task", "PUT", "/tasks/{{taskId}}", token="leaderToken", body={"title": "Design database schema", "priority": "Critical"}, tests=[status(200)]),
        req("Add subtask", "POST", "/tasks/{{taskId}}/subtasks", token="leaderToken", body={"title": "Normalise tables"}, tests=[status(201)]),
        req("Toggle subtask (assignee)", "PATCH", "/tasks/{{taskId}}/subtasks/{{subtaskId}}/toggle", token="studentToken", tests=[status(200)]),
        req("Change status – In Progress", "PATCH", "/tasks/{{taskId}}/status", token="studentToken", body={"status": "In Progress"}, tests=[status(200)]),
        req("Add comment", "POST", "/tasks/{{taskId}}/comments", token="studentToken", body={"text": "Started on the ER diagram."}, tests=[status(201)]),
        req("Upload evidence – file", "POST", "/tasks/{{taskId}}/evidence", token="studentToken", form=[
            {"key": "file", "type": "file", "src": "fixtures/sample-evidence.txt"}, {"key": "note", "value": "First draft", "type": "text"}, {"key": "link", "value": "", "type": "text"}],
            tests=[status(201), "const ev = pm.response.json().evidence; " + save("evidenceId", "ev[ev.length - 1].id")]),
        req("Upload evidence – link", "POST", "/tasks/{{taskId}}/evidence", token="studentToken", form=[
            {"key": "note", "value": "Repository", "type": "text"}, {"key": "link", "value": "https://github.com/example/tasknest", "type": "text"}], tests=[status(201)]),
        req("Download evidence file", "GET", "/tasks/{{taskId}}/evidence/{{evidenceId}}/file", token="facultyToken", tests=[status(200)]),
        req("Review evidence (faculty)", "PATCH", "/tasks/{{taskId}}/evidence/{{evidenceId}}/review", token="facultyToken", body={"status": "Approved", "comment": "Looks good."}, tests=[status(200)]),
        req("Leader cannot review (403)", "PATCH", "/tasks/{{taskId}}/evidence/{{evidenceId}}/review", token="leaderToken", body={"status": "Approved"}, tests=[status(403)]),
        req("Complete task", "PATCH", "/tasks/{{taskId}}/status", token="studentToken", body={"status": "Completed"}, tests=[status(200)]),
        req("Dependent task can start now", "PATCH", "/tasks/{{task2Id}}/status", token="studentToken", body={"status": "In Progress"}, tests=[status(200)]),
        req("Student cannot delete task (403)", "DELETE", "/tasks/{{task2Id}}", token="studentToken", tests=[status(403)]),
    ]),
    ("6. Progress & reports", [
        req("Project progress", "GET", "/progress/projects/{{projectId}}", token="leaderToken", tests=[status(200), "pm.test('50% done', () => pm.expect(pm.response.json().progress).to.eql(50));"]),
        req("Project contribution", "GET", "/progress/projects/{{projectId}}/contribution", token="leaderToken", tests=[status(200)]),
        req("Member progress", "GET", "/progress/members/u1", token="studentToken", tests=[status(200)]),
        req("Final summary report", "GET", "/reports/projects/{{projectId}}/summary", token="facultyToken", tests=[status(200)]),
        req("Contribution CSV", "GET", "/reports/projects/{{projectId}}/contribution.csv", token="facultyToken", tests=[status(200), "pm.test('csv', () => pm.expect(pm.response.headers.get('Content-Type')).to.include('text/csv'));"]),
    ]),
    ("7. Notifications & activity", [
        req("List notifications", "GET", "/notifications", token="leaderToken", tests=[status(200), "const n = pm.response.json(); if (n.length) " + save("notificationId", "n[0].id")]),
        req("Mark notification read", "PATCH", "/notifications/{{notificationId}}/read", token="leaderToken", tests=[status(200)]),
        req("Mark all read", "POST", "/notifications/read-all", token="leaderToken", tests=[status(200)]),
        req("Activity history (filtered)", "GET", "/activities?projectId={{projectId}}", token="leaderToken", tests=[status(200), "pm.test('has entries', () => pm.expect(pm.response.json().length).to.be.above(3));"]),
    ]),
    ("8. Cleanup", [
        req("Remove evidence (leader)", "DELETE", "/tasks/{{taskId}}/evidence/{{evidenceId}}", token="leaderToken", tests=[status(200)]),
        req("Delete task", "DELETE", "/tasks/{{task2Id}}", token="leaderToken", tests=[status(200)]),
        req("Delete project", "DELETE", "/projects/{{projectId}}", token="leaderToken", tests=[status(200)]),
        req("Deleted project is gone (404)", "GET", "/projects/{{projectId}}", token="leaderToken", tests=[status(404)]),
    ]),
]

collection = {
    "info": {"name": "TaskNest API", "description": "End-to-end checks for every TaskNest endpoint. Requires the demo data (python -m app.seed.seed).",
             "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
    "event": [{"listen": "prerequest", "script": {"type": "text/javascript", "exec": [
        "const d = new Date(Date.now() + 14 * 864e5); pm.collectionVariables.set('futureDate', d.toISOString().slice(0, 10));"]}}],
    "variable": [{"key": k, "value": ""} for k in ("leaderToken", "studentToken", "facultyToken", "projectId", "taskId", "task2Id", "subtaskId", "evidenceId", "notificationId", "futureDate")],
    "item": [{"name": n, "item": items} for n, items in folders],
}
environment = {
    "name": "TaskNest – local",
    "values": [{"key": "baseUrl", "value": "http://localhost:8000/api", "enabled": True}, {"key": "demoPassword", "value": "demo123", "enabled": True}],
}
(HERE / "TaskNest.postman_collection.json").write_text(json.dumps(collection, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
(HERE / "TaskNest.local.postman_environment.json").write_text(json.dumps(environment, indent=2) + "\n", encoding="utf-8")
print("Wrote", sum(len(i) for _, i in folders), "requests")
