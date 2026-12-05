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
| API testing | pytest (62 tests, 96% coverage) and a Postman collection (56 requests, run with Newman) |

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

All seeded accounts use the password `demo123` (stored as a bcrypt hash). They are the same as the frontend's demo mode: `aarav@tasknest.edu` (student), `ananya@tasknest.edu` (team leader), `kavitha.rao@tasknest.edu` (faculty), and the others listed in the root README. To restore the demo data, run `python -m app.seed.seed --reset`. This deletes all data, so it asks for confirmation.

### Faculty accounts

Public sign-up offers **Student** and **Team Leader** only, so nobody can make themselves a faculty guide. An administrator creates faculty accounts:

```bash
python -m app.scripts.create_user --role faculty --name "Dr. Jane Doe" --email jane@college.edu --department "Computer Science" --designation "Professor"
```

The script prompts for the password, so it never appears in shell history.

## Configuration (`backend/.env`)

| Variable | Default | Notes |
|---|---|---|
| `ENVIRONMENT` | `development` | Set `production` to disable `/docs`. The app refuses to start in production with the placeholder secret. |
| `DATABASE_URL` | local `tasknest` DB | `mysql+pymysql://user:password@host:3306/tasknest?charset=utf8mb4` |
| `SECRET_KEY` | placeholder | Signs JWTs. At least 32 characters of random text. Never commit it. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `480` | Session length. After it expires the frontend signs the user out automatically. |
| `CORS_ORIGINS` | `http://localhost:5173,http://localhost:4173` | Comma-separated list of frontend origins allowed to call the API. |
| `UPLOAD_DIR` | `uploads` | Evidence files are stored here, relative to `backend/`. |
| `MAX_UPLOAD_MB` | `10` | Maximum evidence file size. |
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
| Projects | `GET /projects`, `GET /projects/:id`, `POST /projects`, `PUT /projects/:id` (partial), `DELETE /projects/:id` |
| Tasks | `GET /tasks`, `GET /tasks/:id`, `POST /tasks`, `PUT /tasks/:id` (partial), `DELETE /tasks/:id`, `PATCH /tasks/:id/status` |
| Subtasks | `POST /tasks/:id/subtasks`, `PATCH /tasks/:id/subtasks/:sid/toggle`, `DELETE /tasks/:id/subtasks/:sid` |
| Comments | `POST /tasks/:id/comments` |
| Evidence | `POST /tasks/:id/evidence` (multipart: `file`, `note`, `link`), `GET /tasks/:id/evidence/:eid/file`, `PATCH /tasks/:id/evidence/:eid/review`, `DELETE /tasks/:id/evidence/:eid` |
| Notifications | `GET /notifications`, `PATCH /notifications/:id/read`, `POST /notifications/read-all`, `DELETE /notifications/:id` |
| Activity history | `GET /activities?projectId=&userId=&type=&from=&to=` |
| Progress | `GET /progress/projects/:id`, `GET /progress/projects/:id/contribution`, `GET /progress/members/:id` |
| Reports | `GET /reports/projects/:id/summary` (JSON), `GET /reports/projects/:id/contribution.csv` |
| Health | `GET /health` |

Errors always come back as `{ "message": "...", "errors"?: [...] }`, which the frontend shows as a toast or form error.

## Rules enforced by the server

**Visibility**
- Faculty see the teams they guide.
- Leaders see the teams they lead or belong to.
- Students see the teams they belong to.
- Everyone also sees tasks assigned to them.
- Anything outside that scope returns `404`, so its existence isn't revealed.

**Who can do what**

| Action | Who |
|---|---|
| Create or edit teams and members, projects and tasks; add or remove subtasks | The team leader |
| Change a task's status, tick subtasks, upload evidence | The assignee or the team leader |
| Review evidence (feedback is required for "Needs Revision") | The team's faculty guide |
| Add faculty remarks to a project (faculty can't change anything else) | The team's faculty guide |
| Comment on a task | Anyone who can see the task |
| Remove evidence | The uploader, until it's approved; the team leader at any time |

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
│   ├── api/routes/        auth, users, teams, projects, tasks, notifications, activities, progress, reports
│   ├── services/          access rules, activity/notifications, progress formulas, file storage, serializers
│   ├── seed/              demo data (exported from the frontend's mockData.js) + loader
│   └── scripts/           create_user (faculty accounts)
├── alembic/               migrations (0001 initial schema, 0002 microsecond timestamps)
├── postman/               collection, environment, fixture file
├── tests/                 pytest suite
├── requirements.txt       runtime dependencies (pinned)
└── requirements-dev.txt   + pytest, httpx
```

The demo seed (`app/seed/seed_data.json`) is generated from the frontend's sample data with `node backend/app/seed/export_seed.mjs`, run from the repository root. Dates are shifted at load time so deadlines stay relative to today.
