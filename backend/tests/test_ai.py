"""Prediction models: features, the JSON model runtime, training, the spreadsheet template and the /api/ai endpoints."""
import json
from datetime import datetime, timedelta

import pytest

from app.ai import features as F
from app.ai import model as M
from app.db.base import utcnow

T0 = datetime(2026, 1, 5, 9, 0)  # noqa: DTZ001  (the app stores naive UTC times)


def _task(tid, who, created, deadline, done=None, deps=(), text="", subs=0, prio="Medium", project="p"):
    return {"id": tid, "project_id": project, "assignee_id": who, "priority": prio, "deadline": deadline, "created_at": created,
            "completed_at": done, "n_subtasks": subs, "dependency_ids": list(deps), "text": text}


# ---------------------------------------------------------------- features

def test_task_features_use_only_what_was_known_at_the_time():
    d = T0.date()
    tasks = [
        _task("a", "s1", T0, d + timedelta(days=3), done=T0 + timedelta(days=2)),           # on time
        _task("b", "s1", T0, d + timedelta(days=3), done=T0 + timedelta(days=6)),           # late
        _task("c", "s1", T0 + timedelta(days=1), d + timedelta(days=20)),                   # still open
        _task("x", "s1", T0 + timedelta(days=10), d + timedelta(days=14), deps=["c", "a"], text="Build the React page", subs=3, prio="High"),
    ]
    ctx = F.Context(tasks=tasks, users={"s1": {"id": "s1", "skills": ["React", "SQL"]}})
    values, facts = F.task_features(tasks[3], ctx, tasks[3]["created_at"])
    assert facts["open_tasks"] == 1 and facts["finished"] == 2 and facts["on_time"] == 1  # a, b finished; c open
    assert values["assignee_on_time_rate"] == pytest.approx((1 + 1.5) / (2 + 2))
    assert values["open_dependencies"] == 1 and values["dependencies"] == 2  # c is open, a is done
    assert values["skill_match"] == 1 and values["priority_high"] == 1 and values["subtasks"] == 3
    assert facts["planned_days"] == 4
    # As of an earlier moment, b wasn't finished yet: it counts as open, not as history.
    _, f2 = F.task_features(tasks[3], ctx, T0 + timedelta(days=3))
    assert f2["finished"] == 1 and f2["open_tasks"] == 2
    # "What if someone else did it" (assignment) and unassigned tasks.
    other, f3 = F.task_features(tasks[3], ctx, T0, assignee_id="s2")
    assert f3["finished"] == 0 and other["assignee_on_time_rate"] == F.DEFAULT_ON_TIME_RATE and other["skill_match"] == 0
    none, _ = F.task_features(tasks[3], ctx, T0, assignee_id=None)
    assert none["unassigned"] == 1
    assert list(values) == F.TASK_FEATURES


def test_labels_and_project_features():
    d = T0.date()
    assert F.is_late(_task("a", "s", T0, d, done=T0)) is False
    assert F.is_late(_task("a", "s", T0, d, done=T0 + timedelta(days=1))) is True
    assert F.is_late(_task("a", "s", T0, d + timedelta(days=9))) is None
    assert F.is_late(_task("a", "s", T0, d), cutoff=T0 + timedelta(days=3)) is True  # never finished
    proj = {"id": "p", "team_size": 2, "start_date": d, "end_date": d + timedelta(days=70), "completed_at": None, "status": "Active"}
    tasks = [
        _task("a", "s", T0, d + timedelta(days=5), done=T0 + timedelta(days=4)),
        _task("b", "s", T0, d + timedelta(days=5), done=T0 + timedelta(days=9)),
        _task("c", "s", T0, d + timedelta(days=6)),
        _task("d", "s", T0 + timedelta(days=40), d + timedelta(days=60)),  # created later: not counted at day 20
    ]
    reviews = [{"project_id": "p", "date": d + timedelta(days=14), "status": "Completed", "pct": 0.6},
               {"project_id": "p", "date": d + timedelta(days=30), "status": "Completed", "pct": 0.2}]
    ctx = F.Context(tasks=tasks, projects={"p": proj}, reviews=reviews)
    v, facts = F.project_features(proj, ctx, T0 + timedelta(days=20))
    assert facts == {"tasks": 3, "done": 2, "due": 3, "late": 2, "overdue_open": 1, "review_pct": 0.6, "reviews": 1}
    assert v["late_ratio"] == pytest.approx(2 / 3) and v["overdue_open_per_member"] == 0.5 and v["elapsed"] == pytest.approx(20 / 70)
    assert F.project_is_poor(proj, ctx) is None
    assert F.project_is_poor({**proj, "completed_at": T0 + timedelta(days=72)}, ctx) is True  # late
    assert F.project_is_poor({**proj, "completed_at": T0 + timedelta(days=60)}, ctx) is True  # avg marks 40 %
    assert F.project_is_poor({**proj, "completed_at": T0 + timedelta(days=60)}, ctx, pass_pct=0.3) is False


# ---------------------------------------------------------------- model runtime

def _spec(**over):
    spec = {"name": "t", "features": ["a", "b"], "mean": [0, 1], "scale": [1, 2], "coef": [2.0, -1.0], "intercept": -0.5,
            "thresholds": {"medium": 0.3, "high": 0.6}, "data_kind": "synthetic", "trained_at": "2026-01-01T00:00:00Z"}
    return {**spec, **over}


def test_json_model_predicts_and_explains():
    m = M.Model(_spec())
    p = m.predict({"a": 1, "b": 3})  # z = -0.5 + 2*1 - 1*(3-1)/2 = 0.5
    assert p.probability == pytest.approx(1 / (1 + 2.718281828 ** -0.5), rel=1e-6) and p.level == "high"
    assert p.contributions == {"a": 2.0, "b": -1.0}
    assert M.top_reasons(p, lambda n: "same") == ["same"]  # duplicates removed, negatives ignored
    assert M.Model(_spec(intercept=-5)).predict({"a": 0, "b": 1}).level == "low"
    with pytest.raises(ValueError):
        M.Model(_spec(coef=[1.0]))
    with pytest.raises(ValueError):
        M.Model({k: v for k, v in _spec().items() if k != "thresholds"})


def test_shipped_models_load():
    for name, feats in (("task_delay", F.TASK_FEATURES), ("project_risk", F.PROJECT_FEATURES)):
        spec = json.loads((M.MODEL_DIR / f"{name}.json").read_text())
        m = M.Model(spec)
        assert m.features == feats, f"{name}: retrain after changing features (python -m ml.train)"
        assert spec["data_kind"] in ("synthetic", "real", "mixed") and spec["metrics"]["auc"] > 0.6


# ---------------------------------------------------------------- training and the spreadsheet template

def test_training_pipeline(tmp_path, capsys):
    pytest.importorskip("sklearn")
    from ml import train

    train.main(["--synthetic-projects", "70", "--out", str(tmp_path)])  # parity with scikit-learn is asserted inside
    for name in ("task_delay", "project_risk"):
        spec = json.loads((tmp_path / f"{name}.json").read_text())
        assert spec["data_kind"] == "synthetic" and spec["sources"] == {"synthetic": spec["rows"]}
        M.Model(spec)
    assert "held-out test" in capsys.readouterr().out
    with pytest.raises(SystemExit, match="Not enough data"):
        train.main(["--synthetic-projects", "3", "--dry-run"])


def test_training_skips_a_model_without_enough_data(tmp_path, capsys):
    """Mid-semester: plenty of finished tasks but few finished projects -> task delay retrains, project risk is kept."""
    pytest.importorskip("sklearn")
    from ml import train

    (tmp_path / "project_risk.json").write_text("kept")
    train.main(["--synthetic-projects", "25", "--out", str(tmp_path)])
    out = capsys.readouterr().out
    assert "Left unchanged: project_risk" in out
    assert json.loads((tmp_path / "task_delay.json").read_text())["name"] == "task_delay"
    assert (tmp_path / "project_risk.json").read_text() == "kept"


def test_past_projects_spreadsheet(tmp_path):
    from ml import dataset as D

    rows = [",".join(D.CSV_COLUMNS), "#EXAMPLE,2024-25,Web,4,2024-07-15,2024-11-15,2024-11-12,18,11,12,2,1,72,78"]
    for i in range(25):
        late = i % 3 == 0
        rows.append(f"P{i:03d},2024-25,Web,{3 + i % 3},2024-07-15,2024-11-15,{'2024-12-01' if late else '2024-11-10'},"
                    f"{'' if i % 5 == 0 else 20},{'' if i % 5 == 0 else 12},{'' if i % 5 == 0 else 10},{'' if i % 5 == 0 else i % 4},,"
                    f"{'' if i % 4 == 0 else 60 + i},{45 if i % 7 == 0 else 70}")
    path = tmp_path / "past.csv"
    path.write_text("\n".join(rows) + "\n", encoding="utf-8")
    out = D.csv_project_rows(path, pass_pct=0.5)
    assert len(out.y) == 25 and len(set(out.groups)) == 25  # the #EXAMPLE row is skipped
    assert sum(out.y) == sum(1 for i in range(25) if i % 3 == 0 or i % 7 == 0)
    first = dict(zip(F.PROJECT_FEATURES, out.X[0], strict=True))
    assert first["has_task_data"] == 0 and first["has_review"] == 0 and first["elapsed"] == 0.5
    path.write_text(rows[0] + "\nP1,2024-25,Web,4,15/07/2024,2024-11-15,2024-11-12,,,,,,,70\n", encoding="utf-8")
    with pytest.raises(ValueError, match="Line 2: start_date"):
        D.csv_project_rows(path, 0.5)
    path.write_text("project_code,team_size\nP1,4\n", encoding="utf-8")
    with pytest.raises(ValueError, match="missing the column"):
        D.csv_project_rows(path, 0.5)
    # The template itself has only example rows.
    template = M.MODEL_DIR.parents[2] / "ml" / "templates" / "past_projects.csv"
    assert D.csv_project_rows(template, 0.5).y == []


# ---------------------------------------------------------------- API

def test_status_and_task_risk(client, as_user):
    st = client.get("/api/ai/status", headers=as_user("student")).json()
    assert st["models"]["taskDelay"]["dataKind"] in ("synthetic", "real", "mixed")
    assert client.get("/api/ai/status").status_code == 401
    leader = client.get("/api/ai/task-risk", headers=as_user("leader")).json()
    ids = {r["taskId"] for r in leader}
    assert ids and all(0 <= r["probability"] <= 100 and r["level"] in ("low", "medium", "high", "overdue") for r in leader)
    # Only open tasks of visible projects; another team's leader sees none of them.
    other = {r["taskId"] for r in client.get("/api/ai/task-risk", headers=as_user("other_leader")).json()}
    assert ids.isdisjoint(other)
    only_p1 = client.get("/api/ai/task-risk?projectId=p1", headers=as_user("leader")).json()
    assert {r["taskId"] for r in only_p1} <= ids
    assert all(r["level"] != "low" or r["reasons"] == [] for r in leader)
    assert any(r["level"] == "overdue" and r["reasons"][0].startswith("Past its deadline") for r in leader)


def test_students_never_see_a_classmates_track_record(client, as_user, monkeypatch):
    from app.ai import service

    real = service.explain_task
    seen = []
    monkeypatch.setattr(service, "explain_task", lambda facts, show_track_record: seen.append((facts["assignee_id"], show_track_record)) or real(facts, show_track_record=show_track_record))
    # Force every prediction to "high" so reasons are produced.
    monkeypatch.setattr(service, "_model", lambda name: M.Model(_spec(features=F.TASK_FEATURES, mean=[0] * 11, scale=[1] * 11, coef=[0.0] * 6 + [0.0, 0.0, 0.0, -3.0, 0.0], intercept=5.0)))
    student = as_user("student")
    me = client.get("/api/auth/me", headers=student).json()["id"]
    out = client.get("/api/ai/task-risk", headers=student).json()
    assert out
    assert all(show == (who == me) for who, show in seen)
    assert seen and any(not show for _, show in seen)  # there were classmates' tasks
    assert all("past tasks on time" not in " ".join(r["reasons"]) for r, (who, _) in zip(out, seen, strict=False) if who != me)


def test_project_risk_scope(client, as_user):
    coord = {r["projectId"] for r in client.get("/api/ai/project-risk", headers=as_user("coordinator@tasknest.edu")).json()}
    faculty = {r["projectId"] for r in client.get("/api/ai/project-risk", headers=as_user("faculty")).json()}
    student = {r["projectId"] for r in client.get("/api/ai/project-risk", headers=as_user("student")).json()}
    assert faculty <= coord and student <= coord and len(coord) > len(student)


def test_assignee_suggestions(client, as_user):
    body = {"projectId": "p1", "deadline": (utcnow().date() + timedelta(days=7)).isoformat(), "priority": "High", "title": "Build the React dashboard"}
    r = client.post("/api/ai/assignee-suggestions", json=body, headers=as_user("leader"))
    assert r.status_code == 200, r.text
    ranked = r.json()
    team = client.get("/api/teams/t1", headers=as_user("leader")).json()
    assert {x["userId"] for x in ranked} == {m["userId"] for m in team["members"]}
    assert [x["onTimeProbability"] for x in ranked] == sorted((x["onTimeProbability"] for x in ranked), reverse=True)
    for who in ("student", "faculty", "other_leader"):
        assert client.post("/api/ai/assignee-suggestions", json=body, headers=as_user(who)).status_code in (403, 404), who
    assert client.post("/api/ai/assignee-suggestions", json={**body, "priority": "Urgent"}, headers=as_user("leader")).status_code == 422
    assert client.post("/api/ai/assignee-suggestions", json={**body, "priority": "Critical"}, headers=as_user("leader")).status_code == 200


def test_untrained_model_gives_clear_503(client, as_user, monkeypatch):
    from app.ai import service

    monkeypatch.setattr(service, "load", lambda name: None)
    r = client.get("/api/ai/task-risk", headers=as_user("leader"))
    assert r.status_code == 503 and "hasn't been trained" in r.json()["message"]
    assert client.get("/api/ai/status", headers=as_user("leader")).json()["models"] == {"taskDelay": None, "projectRisk": None}
