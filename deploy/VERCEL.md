# Hosting TaskNest on Vercel (TiDB Cloud + Cloudflare R2 or Vercel Blob)

This puts the whole app on one Vercel URL:

| Part | Where it runs |
|---|---|
| React frontend | Vercel static hosting (built with `npm run build:vercel`) |
| FastAPI backend | One Vercel Python function, `api/index.py`, serving every `/api/*` request |
| MySQL database | **TiDB Cloud Starter** (free, MySQL-compatible, TLS required) |
| Evidence and review files | **Cloudflare R2** (private bucket, 10 GB free – see [CLOUDFLARE_R2.md](CLOUDFLARE_R2.md)) or **Vercel Blob** (private store). Files are only served through the API's permission checks. |

The frontend calls the API on the same origin (`/api`), so the browser needs no CORS setup.

GitHub Pages keeps serving the **demo** version. Nothing about it changes.

## Files used by Vercel

| File | Purpose |
|---|---|
| `vercel.json` | Build command, output folder, the `/api/*` → function rewrite, the single-page-app fallback, asset caching |
| `api/index.py` | Function entry point. Loads `backend/app/main.py`. |
| `requirements.txt` (repo root) | Python packages for the function: runtime only, plus `boto3` (R2) and `vercel-blob` |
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
3. Leave **Framework**, **Root Directory** and **Build and Output Settings** as they are. `vercel.json` sets the framework (Vite), the build command and the output folder.
4. Open **Environment Variables** on the same page and add every variable from the table in step 5.
5. Click **Deploy**. When the build finishes, Vercel shows your address, for example `https://test1-backend.vercel.app`. If it differs from what you entered for `FRONTEND_URL` and `CORS_ORIGINS`, fix those two in step 5.

File uploads don't work until step 4 is done; everything else already does.

## Step 4 – File storage

**Recommended: Cloudflare R2** (more free space). Follow [CLOUDFLARE_R2.md](CLOUDFLARE_R2.md), then continue with step 5.

**Or Vercel Blob:**


1. In the project, open **Storage → Create Database → Blob → Continue**.
2. Set access to **Private**. TaskNest stores files with private access; a public store won't work.
3. Create it. Creating it from the project connects it to the project automatically. Keep at least **Production** selected.
4. Go to **Deployments**, open the ⋯ menu on the latest deployment and click **Redeploy**, so the function picks up the connection.

Vercel then adds `BLOB_STORE_ID`, and the function signs in to the store with a short-lived OIDC token that Vercel sends with every request. If you also choose the read-write token option, it adds `BLOB_READ_WRITE_TOKEN`. TaskNest works with either; you don't copy any value yourself.

> OIDC is on by default for new projects (**Settings → Security → Secure backend access with OIDC federation**). If uploads fail with a message about the `x-vercel-oidc-token` header, switch it on, or reconnect the store with the read-write token option.

## Step 5 – Environment variables

You add these on the import page in step 3. To change them later, use **Settings → Environment Variables**, then **Redeploy**. Set them for **Production**:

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

Changes take effect only after a new deployment: **Deployments → ⋯ → Redeploy**.

> **Preview deployments.** Every pull request gets a preview URL. If you give Preview the same `DATABASE_URL`, previews read and write your real data. Either leave the database variables unset for Preview, or create a second TiDB database for it.

## Step 6 – Check that it works

1. Open `https://YOUR-PROJECT.vercel.app/api/health`. It should show `{"status":"ok","database":"up"}`.
   - If it shows `"database":"down"`, check `DATABASE_URL`, check `DATABASE_SSL=true`, and check that the TiDB cluster allows public connections.
2. Open `https://YOUR-PROJECT.vercel.app`. The top bar should say **Live API**, not Demo data. Sign in as the coordinator.
3. Upload a small PDF to a review and open it again. That confirms file storage (R2 or Blob) works.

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
| Log: `STORAGE_BACKEND=blob needs a connected Blob store` | Connect the Blob store to the project (step 4) and redeploy. |
| Upload says *File uploads need cloud storage on Vercel* | Neither R2 nor a Blob store is configured for this environment (Production / Preview). Add the `R2_*` settings (or connect Blob) and redeploy. |
| Log: `STORAGE_BACKEND=r2 needs …` / R2 upload errors | See the troubleshooting table in [CLOUDFLARE_R2.md](CLOUDFLARE_R2.md). |
| Upload fails with *The file could not be stored* | Check the Blob store is **Private** and connected, and that OIDC is on (step 4). The function log shows the exact error. |
| Upload fails with `413` or a Vercel *payload too large* page | The file is over 4 MB. |
| `/api/health` says `"database":"down"` | Wrong `DATABASE_URL` or password, `DATABASE_SSL` not `true`, or TiDB blocks the connection. |
| A table or column is missing | Run `alembic upgrade head` against TiDB (step 2). |
| A page reload gives 404 | `vercel.json` is missing from the deployed commit. |

## What was tested, and what wasn't

Tested in this repository:
- The full backend test suite (77 tests) passes on MySQL 8 and on **TiDB 8.5** (a local TiDB server in Docker), including running every migration from scratch. Seeding also works on TiDB.
- TLS: with `DATABASE_SSL=true` the connection is encrypted and the server certificate and host name are verified. An untrusted certificate is refused.
- The Cloudflare R2 code path is tested with real S3 API requests against a local S3-compatible server (moto): upload, download with permission checks, delete, folder delete, missing files, storage errors, and reading files left in Vercel Blob after the switch.
- The Vercel Blob code path is tested against an in-memory stand-in for the Blob service: upload, download (with permission checks), delete, deleting a whole task or review folder, missing files, and service errors.
- Vercel's default OIDC connection: with the real `vercel-blob` SDK, a request carrying the `x-vercel-oidc-token` header resolves to OIDC credentials for the store in `BLOB_STORE_ID`.
- The Vercel build (`npm run build:vercel`) was served with `api/index.py` installed from the root `requirements.txt` only. The 41-step live-API browser test passed through same-origin `/api`. A 4.5 MB upload was refused and a 3 MB upload accepted.

Not tested, because it needs your accounts: a real Vercel deployment, a real TiDB Cloud cluster, a real R2 bucket and a real Blob store. Step 6 checks all three.
