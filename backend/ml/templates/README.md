# Past projects template (`past_projects.csv`)

Use this spreadsheet to collect **finished projects from earlier batches** (department records). It trains
the **project risk** model. Task-level history comes from TaskNest itself, so it isn't needed here.

Open `past_projects.csv` in Excel, Google Sheets or LibreOffice, fill **one row per finished project**,
and save it as **CSV (UTF-8)**. Delete the two `#EXAMPLE` rows (rows whose code starts with `#` are ignored anyway).

## Before you start

- Get written permission from the department (HOD) to use these records.
- **No personal data.** Don't enter student names, roll numbers, emails, phone numbers, guide names or project titles.
  Give each project a code instead, e.g. `P2024-017`. Keep any list that links codes to real projects separate and private.
- Store the filled file in college-approved storage and share it only with the people training the model.

## Columns

| Column | Required | Format | Meaning |
|---|---|---|---|
| `project_code` | yes | text | Your anonymous code, e.g. `P2024-017`. Must be unique. |
| `academic_year` | no | `2024-25` | For your reference. |
| `category` | no | text | Web, Mobile, IoT, Data, Security… (for your reference). |
| `team_size` | yes | number | Students in the team. |
| `start_date` | yes | `YYYY-MM-DD` | When the project started. |
| `planned_end_date` | yes | `YYYY-MM-DD` | The official submission deadline. |
| `actual_completion_date` | yes | `YYYY-MM-DD` | When it was actually submitted / completed. |
| `tasks_created_by_midpoint` | no | number | Tasks planned by the middle of the project (if records exist). |
| `tasks_done_by_midpoint` | no | number | …of those, finished by the middle. |
| `tasks_due_by_midpoint` | no | number | Tasks whose deadline had passed by the middle. |
| `tasks_late_by_midpoint` | no | number | …of those, finished late or not finished. |
| `overdue_open_at_midpoint` | no | number | Overdue tasks still open at the middle. |
| `midpoint_review_pct` | no | `0`–`100` | Average marks (%) of the reviews held by the middle (e.g. Review 1). |
| `final_review_pct` | yes | `0`–`100` | Average marks (%) in the final review. |

Leave optional cells **empty** when the record doesn't exist (don't write 0 – 0 means "none").
Percentages are plain numbers: `72`, not `0.72` (a trailing `%` is fine).

A project counts as **poor** for training if it was submitted after `planned_end_date`, or its
`final_review_pct` is below the pass mark (50 by default; change it with `--pass-pct`).

## How much is enough

At least **20 projects**, ideally **100 or more** (2–3 batches), with at least **30 poor** ones. With fewer,
training stops and says so. You can add the CSV alongside synthetic or TaskNest data meanwhile.

## Train with it

From `backend/` (see `ml/README.md` for setup):

```bash
python -m ml.train --source csv:ml/templates/past_projects.csv --dry-run
```

Check the report (rows read, test scores), then run again without `--dry-run` to update the model.
Combine sources by repeating `--source`, e.g. `--source db --source csv:path/to/file.csv`.
