"""Writing help (/api/ai/write): permissions, the daily limit, the request sent to the Claude API and error handling.

The Claude API is replaced by a local fake server, so the real SDK builds and sends every request.
"""
import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from app.ai import writing
from app.core.config import get_settings


class FakeClaude:
    def __init__(self):
        self.requests = []
        self.status = 200
        self.body = None
        self.stop_reason = "end_turn"
        self.text = "A clear draft."

    def reply(self):
        if self.body is not None:
            return self.status, self.body
        return 200, {"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-6",
                     "content": [{"type": "thinking", "thinking": "", "signature": "s"}, {"type": "text", "text": self.text}],
                     "stop_reason": self.stop_reason, "stop_sequence": None, "usage": {"input_tokens": 50, "output_tokens": 20}}


@pytest.fixture
def claude(monkeypatch):
    fake = FakeClaude()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["content-length"])))
            fake.requests.append({"path": self.path, "body": body, "beta": self.headers.get("anthropic-beta"),
                                  "auth": self.headers.get("authorization")})
            status, out = fake.reply()
            data = json.dumps(out).encode()
            self.send_response(status)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv("ANTHROPIC_BASE_URL", f"http://127.0.0.1:{server.server_port}")
    settings = get_settings()
    monkeypatch.setattr(settings, "anthropic_api_key", "test-key")
    monkeypatch.setattr(settings, "writing_daily_limit", 3)
    writing._client.cache_clear()
    yield fake
    server.shutdown()
    writing._client.cache_clear()


def _write(client, headers, **body):
    return client.post("/api/ai/write", json=body, headers=headers)


def test_off_without_a_key(client, as_user, monkeypatch):
    monkeypatch.setattr(get_settings(), "anthropic_api_key", "")
    leader = as_user("leader")
    assert client.get("/api/ai/status", headers=leader).json()["writing"]["enabled"] is False
    r = _write(client, leader, kind="task_description", projectId="p1", title="Login page")
    assert r.status_code == 503 and "isn't set up" in r.json()["message"]


def test_task_description_request(client, as_user, claude):
    leader = as_user("leader")
    st = client.get("/api/ai/status", headers=leader).json()["writing"]
    assert st == {"enabled": True, "model": "claude-opus-5-6", "dailyLimit": 3}
    r = _write(client, leader, kind="task_description", projectId="p1", title="Login page", text="make login work")
    assert r.status_code == 200, r.text
    assert r.json() == {"text": "A clear draft.", "model": "claude-opus-5-6", "truncated": False, "remainingToday": 2}
    req = claude.requests[-1]
    assert req["path"] == "/v1/messages" and req["auth"] == "Bearer test-key"
    assert req["beta"] == "server-side-fallback-2026-07-01"
    body = req["body"]
    assert body["model"] == "claude-opus-5-6" and body["fallbacks"] == "default" and body["output_config"] == {"effort": "medium"}
    assert "temperature" not in body and "thinking" not in body
    prompt = body["messages"][0]["content"]
    assert "Login page" in prompt and "make login work" in prompt and "<input>" in prompt
    assert "@" not in prompt  # no email addresses are sent


def test_who_can_ask_for_what(client, as_user, claude):
    task = {"kind": "task_description", "projectId": "p1", "title": "Login page"}
    assert _write(client, as_user("student"), **task).status_code == 403
    assert _write(client, as_user("faculty"), **task).status_code == 403
    assert _write(client, as_user("other_leader"), **task).status_code == 404  # another team's project
    assert _write(client, as_user("leader"), **{**task, "title": "x"}).status_code == 422

    summary = {"kind": "progress_summary", "projectId": "p1"}
    assert _write(client, as_user("student"), **summary).status_code == 403
    r = _write(client, as_user("faculty"), **summary)
    assert r.status_code == 200, r.text
    prompt = claude.requests[-1]["body"]["messages"][0]["content"]
    assert "Task list" in prompt and "@" not in prompt

    feedback = {"kind": "review_feedback", "reviewId": "r1", "text": "good demo, weak testing, add unit tests"}
    assert _write(client, as_user("leader"), **feedback).status_code == 403
    assert _write(client, as_user("coordinator@tasknest.edu"), **{**feedback, "text": "short"}).status_code == 422
    assert _write(client, as_user("coordinator@tasknest.edu"), **feedback).status_code == 200
    assert "weak testing" in claude.requests[-1]["body"]["messages"][0]["content"]
    assert _write(client, as_user("other_faculty"), **feedback).status_code == 404  # not their project
    assert _write(client, as_user("leader"), kind="poem", projectId="p1").status_code == 422


def test_daily_limit(client, as_user, claude):
    leader = as_user("leader")
    body = {"kind": "progress_summary", "projectId": "p1"}
    assert [_write(client, leader, **body).json()["remainingToday"] for _ in range(3)] == [2, 1, 0]
    r = _write(client, leader, **body)
    assert r.status_code == 429 and "today's 3 AI drafts" in r.json()["message"]
    assert len(claude.requests) == 3  # the limit is checked before calling the API
    assert _write(client, as_user("faculty"), **body).status_code == 200  # per user


def test_failures_dont_count_and_are_explained(client, as_user, claude):
    leader = as_user("leader")
    body = {"kind": "progress_summary", "projectId": "p1"}
    cases = [
        (401, {"type": "error", "error": {"type": "authentication_error", "message": "invalid x-api-key"}}, 503, "API key"),
        (402, {"type": "error", "error": {"type": "billing_error", "message": "credit balance too low"}}, 503, "out of credits"),
        (404, {"type": "error", "error": {"type": "not_found_error", "message": "model"}}, 503, "WRITING_MODEL"),
        (400, {"type": "error", "error": {"type": "invalid_request_error", "message": "bad"}}, 502, "couldn't write"),
    ]
    for status, out, code, words in cases:
        claude.status, claude.body = status, out
        r = _write(client, leader, **body)
        assert r.status_code == code and words in r.json()["message"], (status, r.json())
    claude.status, claude.body = 200, None
    claude.stop_reason = "refusal"
    r = _write(client, leader, **body)
    assert r.status_code == 422 and "write it yourself" in r.json()["message"]
    claude.stop_reason, claude.text = "max_tokens", "Partial draft"
    r = _write(client, leader, **body)
    assert r.status_code == 200 and r.json()["truncated"] is True
    assert r.json()["remainingToday"] == 2  # only the successful draft counted
