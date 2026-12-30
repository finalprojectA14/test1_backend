# Writing help (Claude API)

TaskNest can draft text with Claude, Anthropic's AI model. A person always checks and edits the draft before it is saved.

| Button | Where | Who | What it sends |
|---|---|---|---|
| **Draft with AI / Improve with AI** | Create / Edit Task, above Description | Team leader | Project title, tech stack, task title, the current description |
| **Progress summary** | Project page header | Team leader, guide, panel, coordinator | Project title and dates; each task's title, status, deadline, assignee's **first name** |
| **Polish notes with AI** | Review page → your review → Comments | Panel, guide, coordinator | Project title, review stage, the reviewer's rough notes |

No emails, roll numbers, passwords or marks are sent. The buttons appear only on the live site (not in demo
mode) and only after the key is set.

## Turn it on

1. **Create an API key**: sign in at <https://platform.claude.com> (the Claude Console, separate from a claude.ai
   account), add credits under Billing, and create a key under API keys.
2. **Set a spending limit** in the Console (Limits) so the bill can't grow beyond what you expect.
3. **Add the key to Vercel**: Project → Settings → Environment Variables → `ANTHROPIC_API_KEY` = your key
   (Production). Don't put it in the code, in GitHub, or in a chat.
4. **Update the database once** (adds the table for the daily limit), from your Codespace as before:

   ```bash
   cd backend
   source .venv/bin/activate
   alembic upgrade head        # 0005 -> 0006
   ```

5. **Redeploy** (Vercel → Deployments → Redeploy), so the new variable is picked up.

Optional variables: `WRITING_MODEL` (default `claude-opus-5-6`) and `WRITING_DAILY_LIMIT` (default 20 drafts per
person per day).

## Cost

You pay Anthropic per use (prices per million tokens; a token is about ¾ of a word). Rough cost of one draft
with about 1,500 tokens of context in and a few paragraphs out:

| Model (`WRITING_MODEL`) | Price in / out | About per draft | About per 1,000 drafts |
|---|---|---|---|
| `claude-opus-5-6` (default) | $4 / $20 | 1.6¢ | $16 |
| `claude-sonnet-5-6` | $2 / $10 | 0.8¢ | $8 |
| `claude-haiku-5-5` | $0.10 / $0.50 | 0.04¢ | $0.40 |

The model also thinks before it answers, and thinking is billed as output, so real costs can be somewhat higher.
Check the Console's usage page after the first week. The daily limit per person and the Console spending limit
keep it bounded.

## Privacy

- The text listed above goes to Anthropic. Claude Opus 5.6 requires Anthropic's 30-day data retention.
  Include this in the notice you give students and staff.
- Drafts aren't stored by TaskNest unless the person saves them.
- If the model declines a request, the API automatically retries on a fallback model; if that also declines,
  TaskNest asks the person to write it themselves.

## Troubleshooting

| Message | Fix |
|---|---|
| "Writing help isn't set up on this server yet." | `ANTHROPIC_API_KEY` isn't set in Vercel, or you haven't redeployed. |
| "…rejected the server's API key…" | The key is wrong or was revoked: create a new one. |
| "…out of credits…" | Add credits in the Console. |
| "You've used today's 20 AI drafts…" | The per-person daily limit; raise `WRITING_DAILY_LIMIT` if needed. |
| Error 500 on the first draft | The database update (step 4) hasn't been run. |
