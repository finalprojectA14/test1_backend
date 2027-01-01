# TaskNest API (FastAPI + MySQL)

REST backend for the TaskNest React frontend in the repository root. It replaces the browser-only demo data with a real database, real authentication and server-side rules, without changing the UI.

| Purpose | Technology |
|---|---|
| Web framework | FastAPI, served by Uvicorn |
| Database | MySQL 8 |
| ORM | SQLAlchemy 2 (PyMySQL driver) |
| Migrations | Alembic |
| Validation | Pydantic v2 (camelCase JSON, same shapes as the frontend) |
| Auth | JWT (PyJWT, HS256) + bcrypt password hashing |
| API testing | pytest (71 tests, 97% coverage) and a Postman collection (75 requests, run with Newman) |

## Quick start (local)

Requirements: **Python 3.11+** (developed on 3.13), **MySQL 8**, and Node.js for the frontend.

**1. Create the database and a user** (in the MySQL shell, choose your own password):

```sql
CREATE DATABASE tasknest CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE tasknest_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'tasknest'@'localhost' IDENTIFIED BY 'choose-a-password';
GRANT ALL PRIVILEGES ON tasknest.* TO 'tasknest'@'localhost';
GRANT ALL PRIVILEGES ON tasknest_test.* TO 'tasknest'@'localhost';
```

**2. Install and configure** (from the `backend/` folder):

```bash
python -m venv .venv
```

```bash
source .venv/bin/activate
```

On Windows use `.venv\Scripts\activate` instead.

```bash
pip install -r requirements-dev.txt
```

```bash
cp .env.example .env
```

Edit `.env`: set `DATABASE_URL` with your MySQL password, and set `SECRET_KEY` to a long random string. To generate one:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

**3. Create the tables and load the demo data:**

```bash
alembic upgrade head
```

```bash
python -m app.seed.seed
```

**4. Run the API:**

```bash
uvicorn app.main:app --reload
```

The API is now at http://localhost:8000/api and interactive docs at http://localhost:8000/docs.

**5. Point the frontend at it.** In the repository root, create `.env` with:

```
VITE_API_BASE_URL=http://localhost:8000/api
```

Then run `npm run dev`. The top bar badge changes from **Demo data** to **Live API**.

### Demo accounts

All seeded accounts use the password `demo123` (stored as a bcrypt hash). They are the same as the frontend's demo mode: `aarav@tasknest.edu` (student), `ananya@tasknest.edu` (team leader), `kavitha.rao@tasknest.edu` (faculty), `coordinator@tasknest.edu` (project coordinator), `anil.kumar@tasknest.edu` (review panel), and the others listed in the root README. To restore the demo data, run `python -m app.seed.seed --reset`. This deletes all data, so it asks for confirmation.

### Coordinator, faculty and panel accounts

Public sign-up offers **Student** and **Team Leader** only, so nobody can make themselves staff.

- An administrator creates the first **project coordinator** (and can create faculty accounts) with the script below.
- The coordinator then adds **faculty guides** and **review panel members** in the app (Guides & Panel, `POST /users/staff`). The coordinator sets a **temporary password** for each one and shares it with them; they can change it under *Profile → Change password*.
- For an older guide or panel account (made before temporary passwords) or a forgotten password, the coordinator uses **Reset password** on Guides & Panel (`POST /users/:id/reset-password`). It sets a new temporary password; the old one stops working.
- A team leader can invite a new student from *Add Member* (`POST /teams/:id/members` with `mode: "new"`). The leader sets a **temporary password** the same way and shares it; the student changes it under *Profile*.

```bash
python -m app.scripts.create_user --role coordinator --name "Dr. Jane Doe" --email jane@college.edu --department "Computer Science" --designation "Project Coordinator"
```

`--role` accepts `coordinator`, `faculty`, `panel`, `leader` or `student`. The script prompts for the password, so it never appears in shell history.

## Configuration (`backend/.env`)

| Variable | Default | Notes |
|---|---|---|
| `ENVIRONMENT` | `development` | Set `production` to disable `/docs`. The app refuses to start in production with the placeholder secret. |
| `DATABASE_URL` | local `tasknest` DB | `mysql+pymysql://user:password@host:3306/tasknest?charset=utf8mb4` |
| `SECRET_KEY` | placeholder | Signs JWTs. At least 32 characters of random text. Never commit it. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `480` | Session length. After it expires the frontend signs the user out automatically. |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:4173` | Comma-separated list of frontend origins allowed to call the API. |
| `UPLOAD_DIR` | `uploads` | Evidence and review files are stored here, relative to `backend/`. |
| `MAX_UPLOAD_MB` | `10` | Maximum evidence and review file size. Use `4` on Vercel. |
| `DATABASE_SSL` | `false` | `true` connects with TLS and verifies the server certificate and host name. Required for TiDB Cloud. |
| `DATABASE_SSL_CA` | empty | Optional CA bundle file for `DATABASE_SSL`. Empty = the system's trusted CAs. |
| `STORAGE_BACKEND` | auto | `local` (files in `UPLOAD_DIR`), `r2` (Cloudflare R2 bucket) or `blob` (private Vercel Blob store). Empty = `r2` when the four `R2_*` settings are set, else `blob` when a Blob store is connected, else `local`. |
| `R2_ACCOUNT_ID` | empty | Cloudflare account ID (builds the endpoint `https://<id>.r2.cloudflarestorage.com`). See `deploy/CLOUDFLARE_R2.md`. |
| `R2_ACCESS_KEY_ID` | empty | R2 API token access key (Object Read & Write on the bucket). Secret. |
| `R2_SECRET_ACCESS_KEY` | empty | R2 API token secret. Secret. |
| `R2_BUCKET` | empty | Bucket name, e.g. `tasknest-files`. |
| `R2_ENDPOINT` | empty | Optional: another S3-compatible endpoint instead of Cloudflare (local testing). |
| `R2_PREFIX` | `tasknest` | Folder inside the bucket. |
| `BLOB_STORE_ID` | empty | Set by Vercel when a Blob store is connected (OIDC sign-in, the default). |
| `BLOB_READ_WRITE_TOKEN` | empty | Set by Vercel if you connect with the read-write token option. Secret. |
| `BLOB_PREFIX` | `tasknest` | Folder inside the Blob store. |
| `FRONTEND_URL` | `http://localhost:5173` | Used to build password-reset links. |
| `BCRYPT_ROUNDS` | `12` | Lowered only in tests to make them faster. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS` | empty / `587` | Optional. When `SMTP_HOST` is set, password-reset links are emailed (Python's built-in `smtplib`); otherwise they are written to the server log. |

## Endpoints

All paths are under `/api`. Every endpoint except login, register, forgot-password, reset-password and health needs `Authorization: Bearer <token>`.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/register`, `GET /auth/me`, `POST /auth/forgot-password`, `POST /auth/reset-password` |
| Users | `GET /users`, `GET /users/:id`, `PUT /users/:id`, `POST /users/:id/password` |
| Teams | `GET /teams`, `GET /teams/:id`, `POST /teams`, `PUT /teams/:id`, `POST /teams/:id/members`, `PATCH /teams/:id/members/:userId`, `DELETE /teams/:id/members/:userId` |
| Projects | `GET /projects`, `GET /projects/:id`, `POST /projects` (optional `guideId`; default = the team's default guide), `PUT /projects/:id` (partial), `PUT /projects/:id/guide`, `DELETE /projects/:id` |
| Tasks | `GET /tasks`, `GET /tasks/:id`, `POST /tasks`, `PUT /tasks/:id` (partial), `DELETE /tasks/:id`, `PATCH /tasks/:id/status` |
| Subtasks | `POST /tasks/:id/subtasks`, `PATCH /tasks/:id/subtasks/:sid/toggle`, `DELETE /tasks/:id/subtasks/:sid` |
| Comments | `POST /tasks/:id/comments` |
| Evidence | `POST /tasks/:id/evidence` (multipart: `file`, `note`, `link`), `GET /tasks/:id/evidence/:eid/file`, `PATCH /tasks/:id/evidence/:eid/review`, `DELETE /tasks/:id/evidence/:eid` |
| Notifications | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `DELETE /notifications/:id` |
| Activity history | `GET /activities?projectId=&userId=&type=&from=&to=` |
| Progress | `GET /progress/projects/:id`, `GET /progress/projects/:id/contribution`, `GET /progress/members/:id` |
| Reports | `GET /reports/projects/:id/summary` (JSON), `GET /reports/projects/:id/contribution.csv` |
| Coordinator | `PUT /teams/:id/staff` (guide + review panel), `POST /users/staff` (add a faculty or panel account), `POST /users/:id/reset-password` (new temporary password for a faculty or panel account) |
| Project reviews | `GET /reviews`, `GET /reviews/:id`, `POST /reviews` (coordinator schedules), `PUT /reviews/:id`, `DELETE /reviews/:id`, `POST /reviews/:id/requirements/:rcId/toggle` |
| Review requests | `POST /reviews/request` (leader requests a review), `POST /reviews/:id/date-request` (leader asks for another date), `POST /reviews/:id/date-request/resolve` `{accept}` (coordinator) |
| Review sections | `PUT /reviews/:id/evaluations/panel/:panelMemberId`, `PUT /reviews/:id/evaluations/guide`, `PUT /reviews/:id/evaluations/coordinator` – body `{marks: [{userId, score}], comments}` |
| Review files | `POST /reviews/:id/attachments` (multipart: `file`, `kind`), `GET /reviews/:id/attachments/:aid`, `DELETE /reviews/:id/attachments/:aid` |
| Panel suggestions | `GET /suggestions`, `POST /suggestions`, `PATCH /suggestions/:id/acknowledge`, `DELETE /suggestions/:id` |
| Health | `GET /health` |

Errors always come back as `{ "message": "...", "errors"?: [...] }`, which the frontend shows as a toast or form error.

## Rules enforced by the server

**Visibility**
- Faculty see the projects they guide (each project has its own guide), and the teams they are the default guide of.
- Leaders see the teams they lead or belong to.
- Students see the teams they belong to.
- The project coordinator sees every team.
- Review panel members see the teams whose panel they sit on.
- Everyone also sees tasks assigned to them.
- Anything outside that scope returns `404`, so its existence isn't revealed.

**Who can do what**

| Action | Who |
|---|---|
| Create or edit teams and members, projects and tasks; add or remove subtasks | The team leader |
| Change a task's status, tick subtasks, upload evidence | The assignee or the team leader |
| Review evidence (feedback is required for "Needs Revision") | The project's guide |
| Add faculty remarks to a project (faculty can't change anything else) | The project's guide |
| Choose or change a project's guide | The team leader, the coordinator |
| Comment on a task | Anyone who can see the task, except review panel members |
| Assign a team's default guide and review panel; add faculty and panel accounts | The project coordinator |
| Request a review or another review date (the coordinators and the project's guide are notified); withdraw a request that is still open | The team leader |
| Schedule a review, accept or decline a date, edit details (date, venue, panel, maximum marks, requirement changes, summary), delete | The project coordinator |
| Add review files, tick off requirement changes | The team leader, the coordinator (a file can be removed by whoever uploaded it, or the coordinator) |
| Panel members review – marks and comments | Each panel member on the review, for their own entry only |
| Guide review – marks and comments | The project's guide |
| Coordinator review – marks and comments; correct any section if needed | The project coordinator |
| Send a panel suggestion | A review panel member of that team |
| Mark a suggestion as addressed | Its recipient (for team-wide ones, the team leader) |
| Remove evidence | The uploader, until it's approved; the team leader at any time |

**Reviews and suggestions**
- One review per stage per project: Review 0, 1, 2, 3 and Final Review (`409` for a duplicate).
- Every review has three separate sections – panel members (one entry per panel member), guide and coordinator – each with its own marks and comments. There is no combined total.
- Marks go only to team members and must be between 0 and the review's maximum (the same maximum for each section). The maximum can't be set below marks already given.
- No marks can be entered while a review is only *Requested*.
- Review files use the same storage and limits as evidence (`UPLOAD_DIR/review-<id>/`, `MAX_UPLOAD_MB`, allowed file types).
- Panel members can't change tasks, projects or review details, or comment on tasks; they only write their own panel review and send suggestions.
- Private suggestions (to the leader or one member) are returned only to their author and recipient – not even to the guide or the coordinator. Team-wide ones go to the team, its guide, its panel and coordinators.

**Tasks**
- A task can't move to In Progress or Completed while any of its dependencies is unfinished (`409`).
- Dependencies must be in the same project and can't form a loop.
- The assignee must be a member of the project's team.
- *Overdue* and *Blocked* are calculated, not stored. Each task in a response includes an `effectiveStatus` field.

**Privacy and side effects**
- Other users' phone numbers are hidden.
- Every action records an activity entry and sends notifications, the same ones demo mode produced.

**Progress and contribution**
- Calculated with the same formulas as `src/utils/progress.js`: completed × 10 + subtasks × 2 + evidence × 3 + comments × 1.
- A parity check against the frontend code gave identical numbers for all four demo projects.

## Security notes

- Passwords are hashed with bcrypt (12 rounds) and never returned by the API.
- Login gives the same error and similar timing for unknown emails and wrong passwords.
- Forgot-password returns the same response whether or not the email exists.
- Reset tokens are random, stored only as SHA-256 hashes, single-use, and expire after 30 minutes.
- **Reset emails:** sent over SMTP when `SMTP_HOST` is configured; otherwise the link is written to the server log.
- **Rate limiting:** login is limited to 10 attempts per email and IP and 50 per IP every 15 minutes; forgot-password to 5 per IP per hour (`429` with `Retry-After`). Limits are kept in memory per worker process.
- **Headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and HSTS in production. Unexpected errors return a generic `500` message; details go only to the server log.
- **Evidence uploads:**
  - Extensions must be on an allow-list.
  - The size limit is checked while streaming the upload.
  - Files are stored under random names in `UPLOAD_DIR/<task_id>/`. The user's filename is never used as a path.
  - Downloads require authentication and are sent as attachments with `nosniff`.
- CSV reports escape cells that start with `= + - @`, to block spreadsheet formula injection.
- No secrets are committed. `backend/.env` and `backend/uploads/` are git-ignored, and only `.env.example` with placeholders is tracked.

## Testing

**pytest** runs against the separate `tasknest_test` database. It applies the Alembic migrations, then reloads the demo data before every test:

```bash
pytest
```

Set `TEST_DATABASE_URL` if your test database URL differs from the default in `tests/conftest.py`. GitHub Actions runs the same suite with a MySQL 8 service container (`.github/workflows/backend-tests.yml`).

**Postman:** import `postman/TaskNest.postman_collection.json` and `postman/TaskNest.local.postman_environment.json`, start the API on fresh demo data, then run the collection. Or run it from the command line with Newman, from the `backend/` folder:

```bash
npx newman run postman/TaskNest.postman_collection.json -e postman/TaskNest.local.postman_environment.json --working-dir postman
```

The collection is generated from `postman/build_collection.py`. Edit that file and run `python postman/build_collection.py` to regenerate it.

## Deployment

Docker images, Docker Compose (MySQL + API + Nginx) and a step-by-step guide are in [`../deploy/DEPLOYMENT.md`](../deploy/DEPLOYMENT.md).

## Performance

Measured locally on 4 CPUs with MySQL 8 and the demo data (the load generator shared the same CPUs):

| Check | Result |
|---|---|
| Queries for `GET /api/tasks` | 8, constant for any number of tasks (was 84–120 before batched loading) |
| Queries for project contribution | 11 (was 59) |
| 2,000 mixed requests, 20 concurrent, 1 worker | about 140 req/s, p95 200 ms, 0 errors |
| Same with `--workers 4` | about 280 req/s, p95 158 ms, 0 errors |

JSON responses over 1 KB are gzip-compressed. Timestamps are stored with microsecond precision (migration `0002`), so events created in the same second keep their order.

## Project structure

```
backend/
├── app/
│   ├── main.py            FastAPI app, CORS, routers, health
│   ├── core/              config (settings), security (JWT, bcrypt), errors
│   ├── db/                engine/session, declarative base
│   ├── models/            SQLAlchemy models (13 tables)
│   ├── schemas/           Pydantic request/response models (camelCase)
│   ├── api/deps.py        current user from the Bearer token, role guards
│   ├── api/routes/        auth, users, teams, projects, tasks, notifications, activities, progress, reports,
│   │                      reviews, suggestions
│   ├── services/          access rules, activity/notifications, progress formulas, file storage, serializers
│   ├── seed/              demo data (exported from the frontend's mockData.js) + loader
│   └── scripts/           create_user (coordinator / faculty accounts)
├── alembic/               migrations (0001 initial schema, 0002 microsecond timestamps, 0003 reviews & panels, 0004 per-project guides, 0005 review sections & date requests)
├── postman/               collection, environment, fixture file
├── tests/                 pytest suite
├── requirements.txt       runtime dependencies (pinned)
└── requirements-dev.txt   + pytest, httpx
```

The demo seed (`app/seed/seed_data.json`) is generated from the frontend's sample data with `node backend/app/seed/export_seed.mjs`, run from the repository root. Dates are shifted at load time so deadlines stay relative to today.

## Prediction models

Task delay risk, project risk and suggested assignees come from small models trained in `backend/ml`
(scikit-learn, offline) and shipped as JSON in `app/ai/models`. The API evaluates them in plain Python.
Endpoints (signed in; results limited to what the user can see):

| Endpoint | Who | Returns |
|---|---|---|
| `GET /ai/status` | everyone | Which models are loaded, training data kind (`synthetic` / `real` / `mixed`), test scores |
| `GET /ai/task-risk[?projectId=]` | everyone | Open tasks: `probability` (0–100), `level` (`low` / `medium` / `high` / `overdue`), `reasons` |
| `GET /ai/project-risk` | everyone | Active projects: `probability`, `level`, `reasons` |
| `POST /ai/assignee-suggestions` | team leader | Team members ranked by `onTimeProbability` for a draft task |

Training, data sources and the past-projects template: see [`ml/README.md`](ml/README.md).

### Writing help

`POST /ai/write` asks Claude (Anthropic API, `anthropic` SDK) for a draft: `kind` is `task_description`
(team leader), `progress_summary` (team leader and staff) or `review_feedback` (staff). Off unless
`ANTHROPIC_API_KEY` is set; limited to `WRITING_DAILY_LIMIT` drafts per user per day. `GET /ai/status` reports
`writing.enabled`. Setup, cost and privacy: [`deploy/WRITING_HELP.md`](../deploy/WRITING_HELP.md).

### Training consent

`PUT /users/:id/training-consent` (`{"consent": true|false}`, own account only) records a student's opt-in to
having their finished project records used to retrain the prediction models. It is private (others always see
`false`). `python -m ml.train --source db` uses only projects whose whole team opted in. Migration `0007`.
`GET /ai/training-progress` (coordinator only) returns consent counts per team (never who agreed) and how much
usable real training data there is for each model.

### Deleting an account

Anyone can permanently delete their own account under Profile → Password → Delete account. It needs their password
and the typed phrase `delete <their email>` (`GET /users/:id/delete-check`, then `POST /users/:id/delete`).
The user row is removed; their notifications, reset links, memberships and AI usage are deleted, and shared work
(tasks, comments, reviews, evidence) stays with the project without their name. Refused until a team leader hands
the team over (`POST /teams/:id/leader`, Team page → Make leader), a guide is replaced by the coordinator, or
another coordinator exists.

The coordinator can also remove other people's accounts from People (`GET /users/:id/remove-check`,
`POST /users/:id/remove`): it needs the coordinator's own password and the typed phrase `delete <their email>`.
For each team the person leads, the coordinator picks the member who takes over (`newLeaders`); guides must be
replaced first (Teams & Panels, or the project page). The coordinator can also hand over a team directly
(`POST /teams/:id/leader`). Their own account is deleted from Profile instead.
