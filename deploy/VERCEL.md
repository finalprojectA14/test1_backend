# Hosting TaskNest on Vercel (TiDB Cloud + Vercel Blob)

This puts the whole app on one Vercel URL:

| Part | Where it runs |
|---|---|
| React frontend | Vercel static hosting (built with `npm run build:vercel`) |
| FastAPI backend | One Vercel Python function, `api/index.py`, serving every `/api/*` request |
| MySQL database | **TiDB Cloud Starter** (free, MySQL-compatible, TLS required) |
| Evidence and review files | **Vercel Blob**, a *private* store. Files are only served through the API's permission checks. |

The frontend calls the API on the same origin (`/api`), so the browser needs no CORS setup.

GitHub Pages keeps serving the **demo** version. Nothing about it changes.

## Files used by Vercel

| File | Purpose |
|---|---|
| `vercel.json` | Build command, output folder, the `/api/*` → function rewrite, the single-page-app fallback, asset caching |
| `api/index.py` | Function entry point. Loads `backend/app/main.py`. |
| `requirements.txt` (repo root) | Python packages for the function: runtime only, plus `vercel-blob` |
| `.python-version` | Requests Python 3.13 |
| `.vercelignore` | Keeps local files (`backend/.env`, virtualenv, uploads) out of uploads to Vercel |
| `package.json` → `build:vercel` | Builds the frontend with `VITE_API_BASE_URL=/api` and a 4 MB upload limit |

## Limits to know about

- **Files: 4 MB maximum.** A Vercel function accepts request and response bodies of about 4.5 MB, so set `MAX_UPLOAD_MB=4`. The Vercel build already limits the upload forms to 4 MB. To use another value, set `VITE_MAX_UPLOAD_MB` to the same number.
- **Login rate limiting is per function instance.** It still slows down password guessing, but it isn't one shared counter.
- **Database:** the TiDB Starter free tier is enough for a class project. Check its current quota in the TiDB Cloud console.

---

## Step 1 – Create the TiDB Cloud database

1. Sign up at **tidbcloud.com** and create a **Starter** cluster (free). Pick the region closest to your users.
2. Open the cluster and click **Connect**:
   - Connection type: **Public**.
   - Click **Generate Password** and save the password somewhere safe. It is shown only once.
   - Note the **Host** (e.g. `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`), **Port** (`4000`) and **User** (e.g. `2AbCdEf.root`).
3. Open **SQL Editor** and run:

   ```sql
   CREATE DATABASE tasknest;
   ```

4. Build your connection string. If the password contains special characters such as `@ : / ? #`, URL-encode them first.

   ```
   mysql+pymysql://USER:PASSWORD@HOST:4000/tasknest?charset=utf8mb4
   ```

   This string is a secret. Don't commit it, and don't paste it into chats or issues.

> If your cluster has IP access rules or a firewall, allow all addresses. Vercel functions don't have fixed IP addresses.

## Step 2 – Create the tables and the first coordinator (from your computer)

Use the same commands as local development, but point them at TiDB with TLS switched on.

```bash
git clone https://github.com/finalprojectA14/test1_backend.git
```

```bash
cd test1_backend/backend
```

```bash
python -m venv .venv
```

Activate it (`source .venv/bin/activate` on macOS/Linux, `.venv\Scripts\activate` on Windows). Then:

```bash
pip install -r requirements.txt
```

Create `backend/.env`. The file is git-ignored, so it is never committed:

```
DATABASE_URL=mysql+pymysql://USER:PASSWORD@HOST:4000/tasknest?charset=utf8mb4
DATABASE_SSL=true
SECRET_KEY=any-local-value-at-least-32-characters-long
```

Create the tables:

```bash
alembic upgrade head
```

Create your coordinator account. It asks for the password:

```bash
python -m app.scripts.create_user --role coordinator --name "Your Name" --email you@college.edu
```

The coordinator can then add faculty and panel accounts from **People** in the app. You can also add them with the same script (`--role faculty` / `--role panel`).

*Optional:* to show the demo data (19 sample users with the password `demo123`, plus sample projects, reviews and suggestions), run this on an **empty** database instead:

```bash
python -m app.seed.seed
```

Don't seed demo data into a database real students will use. The demo passwords are public.

## Step 3 – Create the Vercel project

1. Sign in at **vercel.com** with GitHub and click **Add New… → Project**.
2. Import **finalprojectA14/test1_backend**. If it isn't listed, allow Vercel access to the repository in the GitHub prompt.
3. Leave the settings as they are. `vercel.json` sets the framework (Vite), the build command and the output folder. Don't click Deploy yet; first add the environment variables in step 5.

## Step 4 – Create the Blob store

1. In the project, open **Storage → Create → Blob**.
2. Choose **Private** access. TaskNest stores files with private access; a public store won't work.
3. Connect it to the project for **Production** (and Preview if you use preview deployments).

Vercel adds `BLOB_READ_WRITE_TOKEN` to the project automatically. You don't copy it anywhere.

## Step 5 – Environment variables

Under **Settings → Environment Variables**, add these for **Production**:

| Name | Value |
|---|---|
| `ENVIRONMENT` | `production` |
| `DATABASE_URL` | your TiDB string from step 1 |
| `DATABASE_SSL` | `true` |
| `SECRET_KEY` | a new random value. Generate it with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Don't reuse your local one. |
| `MAX_UPLOAD_MB` | `4` |
| `FRONTEND_URL` | `https://YOUR-PROJECT.vercel.app` (used in password-reset links) |
| `CORS_ORIGINS` | `https://YOUR-PROJECT.vercel.app` |

Optional: the `SMTP_*` settings from `backend/.env.example`, to email password-reset links. Without them, the links only appear in the function logs.

Then go to **Deployments** and deploy (or **Redeploy** if a first deployment already ran).

> **Preview deployments.** Every pull request gets a preview URL. If you give Preview the same `DATABASE_URL`, previews read and write your real data. Either leave the database variables unset for Preview, or create a second TiDB database for it.

## Step 6 – Check that it works

1. Open `https://YOUR-PROJECT.vercel.app/api/health`. It should show `{"status":"ok","database":"up"}`.
   - If it shows `"database":"down"`, check `DATABASE_URL`, check `DATABASE_SSL=true`, and check that the TiDB cluster allows public connections.
2. Open `https://YOUR-PROJECT.vercel.app`. The top bar should say **Live API**, not Demo data. Sign in as the coordinator.
3. Upload a small PDF to a review and open it again. That confirms the Blob store is connected.

## Updating

Every push to `main` redeploys automatically.

If a change adds a database migration (a new file in `backend/alembic/versions/`), run it **before** merging. From `backend/` with your TiDB `.env`:

```bash
alembic upgrade head
```

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `/api/...` returns 500 and the function log says `SECRET_KEY must be at least 32 characters` | `SECRET_KEY` is missing or too short. |
| Log: `Refusing to start in production with the placeholder SECRET_KEY` | Set your own `SECRET_KEY`. |
| Log: `STORAGE_BACKEND=blob needs BLOB_READ_WRITE_TOKEN` | Connect the Blob store to the project (step 4) and redeploy. |
| Upload says *File uploads need Vercel Blob storage* | `BLOB_READ_WRITE_TOKEN` isn't set for this environment (Production / Preview). |
| Upload fails with *The file could not be stored* | Check the Blob store is **Private** and connected, then check the function logs. |
| Upload fails with `413` or a Vercel *payload too large* page | The file is over 4 MB. |
| `/api/health` says `"database":"down"` | Wrong `DATABASE_URL` or password, `DATABASE_SSL` not `true`, or TiDB blocks the connection. |
| A table or column is missing | Run `alembic upgrade head` against TiDB (step 2). |
| A page reload gives 404 | `vercel.json` is missing from the deployed commit. |

## What was tested, and what wasn't

Tested in this repository:
- The full backend test suite (77 tests) passes on MySQL 8 and on **TiDB 8.5** (a local TiDB server in Docker), including running every migration from scratch. Seeding also works on TiDB.
- TLS: with `DATABASE_SSL=true` the connection is encrypted and the server certificate and host name are verified. An untrusted certificate is refused.
- The Vercel Blob code path is tested against an in-memory stand-in for the Blob service: upload, download (with permission checks), delete, deleting a whole task or review folder, missing files, and service errors.
- The Vercel build (`npm run build:vercel`) was served with `api/index.py` installed from the root `requirements.txt` only. The 41-step live-API browser test passed through same-origin `/api`. A 4.5 MB upload was refused and a 3 MB upload accepted.

Not tested, because it needs your accounts: a real Vercel deployment, a real TiDB Cloud cluster, and a real Blob store. Step 6 checks all three.
