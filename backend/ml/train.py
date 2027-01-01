"""Train the task delay and project risk models and write them to app/ai/models/*.json.

Examples (run from backend/, with requirements-ml.txt installed):
  python -m ml.train                                    # synthetic data only (the default)
  python -m ml.train --source db                        # real data from the database in backend/.env
  python -m ml.train --source db --source csv:ml/templates/past_projects.csv
  python -m ml.train --source synthetic --source db     # both: real data topped up with synthetic
  python -m ml.train --dry-run                          # train and report, but don't overwrite the models

A model whose sources don't have enough data yet is left unchanged and the other is still trained. Mid-semester,
`--source db` therefore retrains task delay on real tasks alone while project risk (which needs finished projects)
keeps its current file. If neither model has enough data, nothing is written and the command fails.

Each model is tested on projects it never saw (20 % of projects held out), then refitted on all the data.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from app.ai import features as F
from app.ai.consent import MIN_GROUPS, MIN_POSITIVES, MIN_ROWS
from app.ai.model import MODEL_DIR, Model
from ml import dataset as D


def _fit(X, y, seed: int):
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000, random_state=seed))
    model.fit(X, y)
    return model


def _metrics(y_true, p, medium: float) -> dict:
    from sklearn.metrics import (
        brier_score_loss,
        precision_score,
        recall_score,
        roc_auc_score,
    )

    base = sum(y_true) / len(y_true)
    flagged = [int(x >= medium) for x in p]
    return {
        "testRows": len(y_true),
        "auc": round(float(roc_auc_score(y_true, p)), 3) if len(set(y_true)) > 1 else None,
        "brier": round(float(brier_score_loss(y_true, p)), 4),
        "brierBaseline": round(float(brier_score_loss(y_true, [base] * len(y_true))), 4),
        "accuracy": round(sum(int(a == int(b >= 0.5)) for a, b in zip(y_true, p, strict=True)) / len(y_true), 3),
        "precisionAtMedium": round(float(precision_score(y_true, flagged, zero_division=0)), 3),
        "recallAtMedium": round(float(recall_score(y_true, flagged, zero_division=0)), 3),
    }


class NotEnoughData(Exception):
    pass


def train_one(name: str, feature_names: list[str], rows: D.Rows, *, seed: int, data_kind: str, force: bool) -> dict:
    from sklearn.model_selection import GroupShuffleSplit

    positives, groups = sum(rows.y), len(set(rows.groups))
    print(f"\n== {name}: {len(rows.y)} rows, {positives} positive ({positives / max(1, len(rows.y)):.0%}), {groups} projects")
    print("   rows by source:", dict(Counter(rows.source)))
    if (len(rows.y) < MIN_ROWS or positives < MIN_POSITIVES or groups < MIN_GROUPS or positives == len(rows.y)) and not force:
        raise NotEnoughData(
            f"Not enough data to train {name} reliably (need at least {MIN_ROWS} rows, {MIN_POSITIVES} positive and "
            f"{MIN_GROUPS} projects). Collect more data, add --source synthetic, or pass --force."
        )
    split = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=seed)
    train_idx, test_idx = next(split.split(rows.X, rows.y, rows.groups))
    X_tr, y_tr = [rows.X[i] for i in train_idx], [rows.y[i] for i in train_idx]
    X_te, y_te = [rows.X[i] for i in test_idx], [rows.y[i] for i in test_idx]
    rate = sum(rows.y) / len(rows.y)
    kinds = set(rows.source) - {"synthetic"}
    data_kind = "synthetic" if not kinds else "real" if "synthetic" not in rows.source else "mixed"  # this model's own rows
    thresholds = {"medium": round(min(0.45, max(0.2, rate * 1.2)), 3), "high": 0.6}
    held_out = _fit(X_tr, y_tr, seed)
    metrics = _metrics(y_te, [float(p) for p in held_out.predict_proba(X_te)[:, 1]], thresholds["medium"])
    print("   held-out test:", metrics)

    final = _fit(rows.X, rows.y, seed)  # the shipped model uses all the data
    scaler, lr = final.named_steps["standardscaler"], final.named_steps["logisticregression"]
    spec = {
        "name": name, "version": 1, "trained_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"), "data_kind": data_kind,
        "sources": dict(Counter(rows.source)), "rows": len(rows.y), "positive_rate": round(rate, 4),
        "features": feature_names, "mean": [round(float(v), 6) for v in scaler.mean_],
        "scale": [round(float(v), 6) for v in scaler.scale_], "coef": [round(float(v), 6) for v in lr.coef_[0]],
        "intercept": round(float(lr.intercept_[0]), 6), "thresholds": thresholds, "metrics": metrics,
    }
    # The pure-Python evaluator must agree with scikit-learn.
    check = Model(spec)
    for x, p in zip(rows.X[:200], final.predict_proba(rows.X[:200])[:, 1], strict=True):
        assert abs(check.predict(dict(zip(feature_names, x, strict=True))).probability - p) < 1e-4
    print("   weights (standardised, + raises risk):")
    for f, c in sorted(zip(feature_names, spec["coef"], strict=True), key=lambda fc: -abs(fc[1])):
        print(f"     {f:26s} {c:+.3f}")
    return spec


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", action="append", help="synthetic | db | csv:<path> (repeatable; default synthetic)")
    ap.add_argument("--synthetic-projects", type=int, default=300)
    ap.add_argument("--seed", type=int, default=14)
    ap.add_argument("--pass-pct", type=float, default=50, help="final review %% below which a project counts as poor (default 50)")
    ap.add_argument("--out", type=Path, default=MODEL_DIR)
    ap.add_argument("--dry-run", action="store_true", help="report only; don't write model files")
    ap.add_argument("--force", action="store_true", help="train even when there is little data")
    args = ap.parse_args(argv)
    sources = args.source or ["synthetic"]
    pass_pct = args.pass_pct / 100
    cutoff = datetime.now(UTC).replace(tzinfo=None)

    task_parts, project_parts = [], []
    for src in sources:
        if src == "synthetic":
            recs = D.synthetic_records(args.synthetic_projects, args.seed)
            task_parts.append(D.task_rows(recs, "synthetic", cutoff))
            project_parts.append(D.project_rows(recs, "synthetic", pass_pct))
        elif src == "db":
            recs = D.database_records()
            task_parts.append(D.task_rows(recs, "db", cutoff))
            project_parts.append(D.project_rows(recs, "db", pass_pct))
        elif src.startswith("csv:"):
            project_parts.append(D.csv_project_rows(Path(src[4:]), pass_pct))
        else:
            ap.error(f"unknown source '{src}'")
    real = [s for s in sources if s != "synthetic"]
    data_kind = "synthetic" if not real else "real" if "synthetic" not in sources else "mixed"

    specs, skipped = [], []
    parts = [("task_delay", F.TASK_FEATURES, task_parts), ("project_risk", F.PROJECT_FEATURES, project_parts)]
    for name, feats, model_parts in parts:
        if not model_parts or not any(p.y for p in model_parts):
            print(f"\n== {name}: no data for it in these sources – model left unchanged")
            skipped.append(name)
            continue
        try:
            specs.append(train_one(name, feats, D.merge(*model_parts), seed=args.seed, data_kind=data_kind, force=args.force))
        except NotEnoughData as e:
            print(f"   {e}\n   -> {name} left unchanged.")
            skipped.append(name)
    if not specs:
        raise SystemExit("Not enough data to train any model – nothing written. Collect more data, add --source synthetic, or pass --force.")
    if skipped:
        print(f"\nTrained: {', '.join(s['name'] for s in specs)}. Left unchanged: {', '.join(skipped)}.")

    if args.dry_run:
        print("\nDry run: model files not changed.")
        return
    args.out.mkdir(parents=True, exist_ok=True)
    for spec in specs:
        path = args.out / f"{spec['name']}.json"
        path.write_text(json.dumps(spec, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {path}")


if __name__ == "__main__":
    main(sys.argv[1:])
