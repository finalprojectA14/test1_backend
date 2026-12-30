# Deploying TaskNest

Production-ready files are in place, but **nothing is hosted yet**. This guide covers two ways to run TaskNest for real:

- **A. One server with Docker Compose.** Your own VPS or a college server. Everything runs on one machine.
- **B. A hosting platform that deploys Docker images.** For example Railway or Render, with a managed MySQL database.
- **C. Vercel + TiDB Cloud + Cloudflare R2 (or Vercel Blob).** No server to manage. See **[VERCEL.md](VERCEL.md)** and **[CLOUDFLARE_R2.md](CLOUDFLARE_R2.md)**.

GitHub Pages keeps serving the **demo** version until you connect it to a hosted API (see [Connect the GitHub Pages site](#connect-the-github-pages-site-to-a-hosted-api)).

| File | What it is |
|---|---|
| `backend/Dockerfile` | API image. Python 3.13, runs as a non-root user, applies migrations on start, has a health check. |
| `backend/docker-entrypoint.sh` | Waits for MySQL, runs `alembic upgrade head`, then starts Uvicorn with N workers. |
| `deploy/web.Dockerfile` | Builds the React app in live-API mode and serves it with Nginx. |
| `deploy/nginx.conf` | Single-page-app fallback, `/api` proxy, gzip, long caching for built assets, upload size limit. |
| `docker-compose.yml` | MySQL 8 + API + web, with persistent volumes for the database and uploaded files. |
| `.env.deploy.example` | Every setting the stack needs. Copy it to `.env`. |
| `.github/workflows/docker-stack.yml` | On every push: builds the images, starts the stack and runs the Postman collection through Nginx. |

---

## A. One server with Docker Compose

**Requirements:**
- A Linux server with Docker Engine and the Compose plugin.
- About 1 GB of RAM for a class-sized deployment.
- A domain name if you want HTTPS (recommended).

**1. Get the code and create the settings file:**

```bash
git clone https://github.com/finalprojectA14/test1_backend.git tasknest
```

```bash
cd tasknest && cp .env.deploy.example .env
```

**2. Edit `.env`:**
- Set `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD` and `SECRET_KEY` to long random values. To generate one:

  ```bash
  python3 -c "import secrets; print(secrets.token_urlsafe(32))"
  ```

- Set `PUBLIC_URL` to the address users will open, for example `https://tasknest.example.edu`.

Keep `.env` private. It's git-ignored and must never be committed.

**3. Start everything:**

```bash
docker compose up -d --build
```

The first start builds the images and creates the database tables. When `docker compose ps` shows the services as healthy, open `http://<server>:8080`.

**4. Create the first accounts.** Public sign-up offers Student and Team Leader. Faculty accounts are created with this command:

```bash
docker compose exec api python -m app.scripts.create_user --role faculty --name "Dr. Jane Doe" --email jane@college.edu --department "Computer Science" --designation "Professor"
```

It prompts for the password. Students and leaders can sign up themselves, or a team leader can invite them.

> **Demo data:** the seed script refuses to run in production, so real deployments start empty. To set up a demo server with the sample accounts (password `demo123`), set `ENVIRONMENT=staging` in `.env`, run `docker compose up -d`, then run `docker compose exec api python -m app.seed.seed`.

### HTTPS

The stack listens on plain HTTP on `HTTP_PORT` (8080). Put a TLS proxy in front of it. With [Caddy](https://caddyserver.com) on the same server, this `Caddyfile` gets and renews a certificate automatically:

```
tasknest.example.edu {
    reverse_proxy localhost:8080
}
```

Then set `PUBLIC_URL=https://tasknest.example.edu` and run `docker compose up -d`. Only ports 80 and 443 need to be open in the firewall. MySQL and the API aren't published on any port.

### Updating to a new version

```bash
git pull
```

```bash
docker compose up -d --build
```

Database migrations run automatically when the API starts.

### Backups

**Database:**

```bash
docker compose exec -T db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction tasknest' > tasknest-$(date +%F).sql
```

**Uploaded evidence files:**

```bash
docker run --rm -v tasknest_uploads:/data -v "$PWD":/backup alpine tar czf /backup/uploads-$(date +%F).tar.gz -C /data .
```

Run both daily (for example with cron) and copy the files off the server.

To restore the database:

```bash
docker compose exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tasknest' < tasknest-YYYY-MM-DD.sql
```

> `docker compose down -v` **deletes the database and uploads volumes.** Use `docker compose down` (without `-v`) to stop the stack.

---

## B. A hosting platform (Railway, Render or similar)

Most platforms can build `backend/Dockerfile` directly from the GitHub repository.

1. **Database:** create a managed **MySQL 8** database and note its host, port, user, password and database name.
2. **API service:** create a service from this repository with root directory `backend` (Dockerfile build), and set these environment variables:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | `mysql+pymysql://USER:PASSWORD@HOST:PORT/DBNAME?charset=utf8mb4` |
   | `SECRET_KEY` | long random value |
   | `ENVIRONMENT` | `production` |
   | `FRONTEND_URL` | where the frontend is served, e.g. `https://finalprojecta14.github.io/test1_backend` |
   | `CORS_ORIGINS` | the frontend's origin, e.g. `https://finalprojecta14.github.io` |
   | `WEB_CONCURRENCY` | `2` (raise with more CPU) |
   | `FORWARDED_ALLOW_IPS` | `*` **only if** the platform's proxy is the only way to reach the service (true on typical PaaS) |
   | `SMTP_*` | optional, to email password-reset links |

   The image reads `PORT` if the platform sets it.
3. **Uploads need persistent storage.** Attach a persistent volume at `/app/uploads`. Many platforms wipe the container's disk on every deploy, which would lose uploaded evidence.
4. **Health check path:** `/api/health`.
5. **First faculty account:** run `python -m app.scripts.create_user ...` in the platform's shell or console for the service.

## Connect the GitHub Pages site to a hosted API

The Pages workflow now reads an optional repository variable:

1. On GitHub, open **Settings → Secrets and variables → Actions → Variables** and add `VITE_API_BASE_URL`, for example `https://api.example.edu/api`.
2. On the API, set `CORS_ORIGINS=https://finalprojecta14.github.io` and `FRONTEND_URL=https://finalprojecta14.github.io/test1_backend`.
3. Re-run **Build and deploy to GitHub Pages** (Actions tab). The badge on the site changes from **Demo data** to **Live API**.

Delete the variable and re-run the workflow to go back to demo mode.

## Production checklist

- [ ] `SECRET_KEY`, `MYSQL_PASSWORD` and `MYSQL_ROOT_PASSWORD` are unique random values, not the examples.
- [ ] HTTPS in front of the site. `PUBLIC_URL` / `FRONTEND_URL` use `https://`.
- [ ] `ENVIRONMENT=production`. The app refuses to start with the placeholder secret, and `/docs` is turned off.
- [ ] Uploads are stored on a persistent volume, and database and upload backups are scheduled.
- [ ] Faculty accounts created with `create_user`. Demo data is **not** loaded.
- [ ] Optional: `SMTP_*` set so reset links are emailed instead of written to the API log.
- [ ] `CORS_ORIGINS` lists only your frontend's origin, or is empty when the frontend and API share an origin (Docker Compose setup).

## Troubleshooting

| Symptom | Check |
|---|---|
| `api` restarts repeatedly | `docker compose logs api`. A missing or placeholder `SECRET_KEY`, or a wrong `DATABASE_URL`, is the usual cause. |
| Site loads but sign-in fails with a network error | The frontend was built with the wrong `VITE_API_BASE_URL`, or `CORS_ORIGINS` doesn't include the frontend's origin. |
| `429 Too many attempts` | Login rate limit (10 tries per 15 minutes per email and IP). Wait, or restart the API. |
| Uploads fail with `413` | The file is over `MAX_UPLOAD_MB` (10 MB). Nginx allows 12 MB of request body. |
| Reset emails don't arrive | Without `SMTP_HOST` the link is written to `docker compose logs api`. With SMTP, check the logs for "Could not send". |
