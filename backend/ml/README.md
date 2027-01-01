# Prediction models

TaskNest has three prediction features, all built on models trained here:

| Feature | Model | Where it shows |
|---|---|---|
| **Task delay risk**: chance an open task misses its deadline | `task_delay` | Task list badges (medium / high), task details card |
| **Project risk**: chance a project finishes late or with weak review marks | `project_risk` | Dashboards (leader, guide, coordinator, panel) |
| **Suggested assignees**: who is most likely to finish a new task on time | `task_delay` (asked "what if this person did it?") | Create Task form (team leader) |

Predictions appear only with the live API (not in demo mode). Everyone gets predictions only for tasks and
projects they can already see. Students never see a classmate's on-time record in the reasons.

## How it works

- **Inputs** (`app/ai/features.py`) are computed *as of a moment*, using only what was known then:
  - tasks: planned days, priority, subtasks, dependencies (and how many are unfinished), the assignee's open tasks, past on-time rate and history size, and whether the task text mentions the assignee's skills;
  - projects: planned length, team size, time elapsed, share of tasks done, share of due tasks that were late, overdue tasks per member, review marks so far.
- **Model**: logistic regression (scikit-learn), standardised inputs. It's small, gives probabilities, and each
  prediction can be explained by which inputs pushed it up – those become the reasons shown in the app.
- **Deployment**: training writes `app/ai/models/task_delay.json` and `project_risk.json`. The API evaluates them
  in plain Python, so the server needs neither scikit-learn nor numpy (the Vercel function stays small).
- **Testing**: 20 % of projects are held out, never seen in training; the scores below come from them. Then the
  model is refitted on all the data before it's saved.

## Setup (Codespace or your computer)

```bash
cd backend
source .venv/bin/activate
pip install -r requirements-ml.txt
```

## Train

```bash
python -m ml.train                         # synthetic data (default)
python -m ml.train --dry-run               # report only; don't change the model files
```

Data sources (repeat `--source` to combine them):

| Source | What it is |
|---|---|
| `synthetic` | Made-up but realistic history (`ml/synthetic.py`), for building and testing before real data exists. |
| `db` | Real data from the database in `backend/.env` (`DATABASE_URL`): finished tasks and projects of teams whose **every member opted in** (Profile → Privacy). Other projects are left out; the report says how many. |
| `csv:<path>` | Past projects from the department, in the template `ml/templates/past_projects.csv` (project risk only). See `ml/templates/README.md`. |

Examples:

```bash
python -m ml.train --source db --dry-run                                     # real data only
python -m ml.train --source db --source csv:/path/to/past_projects.csv        # real + past records
python -m ml.train --source synthetic --source db                            # real topped up with synthetic ("mixed")
```

Training refuses to save a model with too little data (under 200 rows, 30 positive cases or 20 projects).
`--force` overrides that – not recommended. `--pass-pct 50` sets the final-review mark below which a project
counts as poor.

After training, commit the two JSON files and push. The next deployment uses them: no database change, no
new server packages. The app shows which data a model was trained on (*"trained on sample data"* until real
data is used).

## Training during the semester

Running projects already teach the **task delay** model: every finished task, and every open task past its
deadline, has a known outcome. The **project risk** model needs projects marked Completed with final reviews.

- A model whose sources don't have enough data is **left unchanged** and the other one is still trained.
  So mid-semester `python -m ml.train --source db` retrains task delay on your real tasks alone and keeps the
  current project risk file. If neither model has enough, nothing is written.
- The coordinator dashboard's **Model training data** card shows how many students and teams have agreed
  (counts only, never names) and how close each model is to enough real data.
- After training, commit `backend/app/ai/models/*.json` and push to main; Vercel redeploys with the new models.

## Reading the report

For each model the script prints:

- **auc** – how well it ranks risky above safe cases (0.5 = guessing, 1.0 = perfect). Above 0.7 is useful.
- **brier** vs **brierBaseline** – probability error, against always predicting the average rate. Lower than the baseline means it learned something.
- **precisionAtMedium / recallAtMedium** – of the items shown as medium-or-high risk, how many really were late; and how many of the late ones were caught.
- **weights** – which inputs matter most and in which direction.

Current models (synthetic data, held-out test): task delay AUC ≈ 0.79, project risk AUC ≈ 0.88.
**These numbers only show the pipeline works**: the synthetic data follows rules written in
`ml/synthetic.py`, so a model can learn them. Real accuracy is only known after training on real data.

## Real data: privacy

- Get written permission from the college and tell students what is recorded and why (see the data plan).
- Training on database records is **opt-in**: a student agrees under Profile → Privacy and can withdraw at any time.
  A project is used only if every member of its team agreed, because its inputs mix all members' work.
- The models never need names: training uses only the numeric inputs above. Don't put names, roll numbers or
  emails into the spreadsheet.
- Retrain regularly (e.g. each semester) and check the report before committing new model files.
