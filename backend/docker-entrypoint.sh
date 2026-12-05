#!/bin/sh
# Apply database migrations, then start the API.
set -e

echo "Applying database migrations…"
attempt=1
until alembic upgrade head; do
  if [ "$attempt" -ge 20 ]; then
    echo "Database still unavailable after $attempt attempts – giving up." >&2
    exit 1
  fi
  echo "Database not ready yet (attempt $attempt) – retrying in 3s…"
  attempt=$((attempt + 1))
  sleep 3
done

exec uvicorn app.main:app \
  --host 0.0.0.0 --port "${PORT:-8000}" \
  --workers "${WEB_CONCURRENCY:-2}" \
  --proxy-headers --forwarded-allow-ips "${FORWARDED_ALLOW_IPS:-127.0.0.1}" \
  --no-server-header
