# File uploads on Cloudflare R2

TaskNest can keep evidence files and review attachments in a **Cloudflare R2** bucket. R2's free
allowance includes 10 GB of storage and has no download (egress) fees. Check Cloudflare's current
pricing page for the exact limits.

How it works:

- The API (FastAPI) talks to R2 through R2's S3-compatible API with an access key that only the server knows.
- The bucket stays **private**. Browsers never get a bucket URL: every download still goes through the API's permission checks.
- Files are stored as `tasknest/<task-id>/<random>.<ext>` (or `tasknest/review-<id>/...`). The user's file name is only kept in the database.
- Moving from Vercel Blob needs no copy step: while the Blob store is still connected, files uploaded before the switch are read from Blob, and deleting them deletes them there. New uploads go to R2.

## Step 1 – Create the bucket

1. Sign in at **dash.cloudflare.com** and open **R2 Object Storage** in the sidebar.
   The first time, Cloudflare may ask you to add a payment method to turn on R2. Usage within the free allowance isn't charged.
2. Click **Create bucket**.
3. Name: `tasknest-files` (any name works; you'll enter it in step 3). Location: **Automatic**. Storage class: **Standard**.
4. Click **Create bucket**.
5. Leave **Public access** off (the default). TaskNest doesn't need a public URL or a custom domain, and doesn't need bucket CORS rules.

## Step 2 – Create an access key for the API

1. On the **R2 Object Storage** overview page, copy your **Account ID** (shown on the right). You need it in step 3.
2. Click **Manage API tokens** (also under **{ } API** → **Manage API tokens**), then **Create API token** (an *Account API token* is best: it keeps working if your user changes).
3. Name: `tasknest-api`.
4. Permissions: **Object Read & Write**.
5. Specify bucket(s): **Apply to specific buckets only** → `tasknest-files`.
6. TTL: **Forever** (or a date, if you plan to rotate keys).
7. Click **Create API Token**. Cloudflare shows an **Access Key ID** and a **Secret Access Key**.
   The secret is shown **only once**. Paste both straight into Vercel (step 3); don't put them in a file, a chat or a commit.

## Step 3 – Add the settings to Vercel

In the Vercel project: **Settings → Environment Variables**. Add these for **Production**:

| Name | Value | Sensitive |
|---|---|---|
| `R2_ACCOUNT_ID` | your Account ID from step 2 | no |
| `R2_ACCESS_KEY_ID` | the Access Key ID | yes |
| `R2_SECRET_ACCESS_KEY` | the Secret Access Key | **yes** |
| `R2_BUCKET` | `tasknest-files` | no |

Then **Deployments → ⋯ on the latest deployment → Redeploy**.

You don't need to set `STORAGE_BACKEND`: when all four R2 settings are present, R2 is used automatically.
Keep the Vercel Blob store connected for now, so files uploaded before the switch stay available.

## Step 4 – Check it

1. Open the site, sign in, and upload a small PDF to a task or review. Open it again from the app.
2. In Cloudflare, open the bucket: the file should be listed under `tasknest/…`.
3. Open an older file (uploaded before the switch). It should still open (it comes from Blob).
4. Delete the new file in the app; it disappears from the bucket.

## Running locally (optional)

Uploads normally stay on disk when you run locally (`STORAGE_BACKEND` empty, no R2 settings). To try R2
from your Codespace, put the four `R2_*` settings in `backend/.env` (never commit that file).
`R2_ENDPOINT` can point to any S3-compatible test server instead of Cloudflare.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Log: `STORAGE_BACKEND=r2 needs R2_ACCOUNT_ID …` | One of the four `R2_*` settings is missing for this environment. Add it and redeploy. |
| Upload fails with *The file could not be stored* | Wrong key or secret, the token isn't allowed on this bucket, or the bucket name is wrong. The function log shows the R2 error (for example `AccessDenied`, `NoSuchBucket`, `SignatureDoesNotMatch`). |
| Old files show *The file is missing on the server* | The Blob store was disconnected before those files were copied to R2. Reconnect it. |
| Upload of a file over 4 MB fails | Vercel's request limit (about 4.5 MB) applies to all uploads, R2 or not. |

## Limits

- Each upload is still capped by `MAX_UPLOAD_MB` (4 MB on Vercel).
- Files are read into memory while they are sent, which is fine at this size.
