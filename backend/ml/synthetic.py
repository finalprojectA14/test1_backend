"""Synthetic (made-up but realistic) project history, used until real college data is available.

It simulates teams working through projects. Whether a task finishes late depends on the same things the
model looks at – how tight the plan is, the student's workload and reliability, skill match, unfinished
dependencies, priority and project difficulty – plus random noise. The records have exactly the shape of
the real database records (see app/ai/features.py), so training code can't tell the two apart.

Nothing here describes real people. Student ids look like "syn-s0001".
"""
from __future__ import annotations

import math
import random
from datetime import date, datetime, timedelta

SKILLS = ["react", "python", "database", "api", "ui design", "testing", "machine learning", "iot", "android", "documentation", "cloud", "security"]
CATEGORIES = ["Web", "Mobile", "IoT", "Data", "Security"]
TOPICS = {
    "react": "Build the React {x} screen", "python": "Write the Python {x} script", "database": "Design the database tables for {x}",
    "api": "Implement the {x} API endpoints", "ui design": "Create UI design mockups for {x}", "testing": "Write testing cases for {x}",
    "machine learning": "Train the machine learning model for {x}", "iot": "Wire the IoT sensor for {x}",
    "android": "Build the Android {x} view", "documentation": "Write documentation for {x}", "cloud": "Deploy {x} to the cloud",
    "security": "Add security checks to {x}",
}
THINGS = ["login", "dashboard", "reports", "search", "payments", "profile", "notifications", "upload", "chat", "analytics"]


def _clip(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


def generate(n_projects: int = 300, seed: int = 14) -> dict:
    """Returns {"tasks", "users", "projects", "reviews"} as plain records."""
    rng = random.Random(seed)
    tasks, users, projects, reviews = [], {}, {}, []
    sid = 0
    for p_i in range(n_projects):
        pid = f"syn-p{p_i:04d}"
        team_size = rng.randint(3, 5)
        team = []
        for _ in range(team_size):
            sid += 1
            uid = f"syn-s{sid:04d}"
            users[uid] = {"id": uid, "skills": rng.sample(SKILLS, rng.randint(2, 4))}
            team.append({"id": uid, "reliability": rng.gauss(0, 1)})
        difficulty = rng.gauss(0, 1)
        weeks = rng.randint(10, 16)
        start = date(2023, 1, 9) + timedelta(days=rng.randint(0, 900))
        end = start + timedelta(weeks=weeks)
        span = (end - start).days
        n_tasks = int(team_size * rng.uniform(6, 10))
        created_times = sorted(rng.uniform(0, 0.85 * span) for _ in range(n_tasks))
        proj_tasks: list[dict] = []
        for k, offset in enumerate(created_times):
            created = datetime.combine(start, datetime.min.time()) + timedelta(days=offset, hours=rng.uniform(9, 18))
            priority = rng.choices(["Low", "Medium", "High"], weights=[2, 5, 3])[0]
            planned = max(1, round(math.exp(rng.gauss(math.log(8), 0.55))))
            deadline = min(created.date() + timedelta(days=planned), end)
            planned = max(0, (deadline - created.date()).days)
            topic = rng.choice(SKILLS)
            text = TOPICS[topic].format(x=rng.choice(THINGS))
            n_sub = rng.choice([0, 0, 1, 2, 3, 3, 4, 5, 6])
            deps = []
            if proj_tasks and rng.random() < 0.3:
                deps = [t["id"] for t in rng.sample(proj_tasks[-6:], min(len(proj_tasks[-6:]), rng.randint(1, 2)))]
            # The leader usually picks someone with the right skill.
            unassigned = rng.random() < 0.04
            if unassigned:
                who = None
            else:
                skilled = [m for m in team if topic in users[m["id"]]["skills"]]
                who = rng.choice(skilled) if skilled and rng.random() < 0.6 else rng.choice(team)
            workload = sum(1 for t in proj_tasks if t["assignee_id"] == (who or {}).get("id") and
                           (t["completed_at"] is None or t["completed_at"] > created)) if who else 0
            open_deps = sum(1 for d in deps if (dt := next(t for t in proj_tasks if t["id"] == d))["completed_at"] is None
                            or dt["completed_at"] > created)
            match = bool(who) and topic in users[who["id"]]["skills"]
            log_factor = (-0.50 + 0.22 * difficulty - (0.32 * who["reliability"] if who else -0.35) + 0.07 * workload
                          + 0.035 * n_sub + 0.18 * open_deps - (0.22 if match else 0)
                          + {"Low": 0.18, "Medium": 0.0, "High": -0.12}[priority] + rng.gauss(0, 0.33))
            days = planned * math.exp(log_factor) + max(0.0, rng.gauss(0.8, 1.0))
            done = created + timedelta(days=days)
            for d in deps:  # can't finish before what it depends on
                dt = next(t for t in proj_tasks if t["id"] == d)
                if dt["completed_at"] is not None:
                    done = max(done, dt["completed_at"] + timedelta(hours=rng.uniform(4, 30)))
            abandoned = done.date() > end + timedelta(days=21)
            proj_tasks.append({
                "id": f"{pid}-k{k:03d}", "project_id": pid, "assignee_id": who["id"] if who else None, "priority": priority,
                "deadline": deadline, "created_at": created, "completed_at": None if abandoned else done,
                "n_subtasks": n_sub, "dependency_ids": deps, "text": text,
            })
        tasks.extend(proj_tasks)

        # Reviews at 25 / 50 / 75 / 100 % of the project. Marks follow the team's reliability and lateness so far.
        reliability = sum(m["reliability"] for m in team) / team_size
        for i, frac in enumerate((0.25, 0.5, 0.75, 1.0)):
            day = start + timedelta(days=round(span * frac))
            due = [t for t in proj_tasks if t["deadline"] < day]
            late = sum(1 for t in due if t["completed_at"] is None or t["completed_at"].date() > t["deadline"])
            late_ratio = late / len(due) if due else 0.0
            pct = _clip(0.80 + 0.07 * reliability - 0.06 * difficulty - 0.35 * late_ratio + rng.gauss(0, 0.08), 0.1, 1.0)
            reviews.append({"project_id": pid, "date": day, "status": "Completed", "pct": round(pct, 3), "stage": f"Review {i}"})

        # Teams usually rush to submit on time; they slip when work was abandoned or most tasks ran late.
        abandoned_any = any(t["completed_at"] is None for t in proj_tasks)
        overall_late = sum(1 for t in proj_tasks if t["completed_at"] is None or t["completed_at"].date() > t["deadline"]) / len(proj_tasks)
        end_dt = datetime.combine(end, datetime.min.time())
        if abandoned_any or overall_late + rng.gauss(0, 0.08) > 0.45:
            completed = end_dt + timedelta(days=rng.randint(5, 35))
        else:
            completed = end_dt - timedelta(days=rng.uniform(0, 7))
        projects[pid] = {"id": pid, "team_size": team_size, "start_date": start, "end_date": end, "completed_at": completed,
                         "status": "Completed", "difficulty": difficulty}
    return {"tasks": tasks, "users": users, "projects": projects, "reviews": reviews}
