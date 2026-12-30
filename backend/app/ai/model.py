"""A trained logistic-regression model stored as JSON, evaluated in pure Python.

Logistic regression was chosen on purpose: it is small enough to ship with the API (no scikit-learn or
numpy on the server), it gives calibrated probabilities, and every prediction can be explained by how
much each input pushed the score up.

File format (written by backend/ml/train.py):
  name, version, trained_at, data_kind ("synthetic" | "real" | "mixed"), sources, rows, positive_rate,
  features, mean, scale, coef, intercept, thresholds {medium, high}, metrics
"""
from __future__ import annotations

import json
import math
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

MODEL_DIR = Path(__file__).resolve().parent / "models"
REQUIRED = ("name", "features", "mean", "scale", "coef", "intercept", "thresholds", "data_kind", "trained_at")


@dataclass(frozen=True)
class Prediction:
    probability: float
    level: str  # low | medium | high
    contributions: dict[str, float]  # how much each input raised (+) or lowered (-) the score


class Model:
    def __init__(self, spec: dict):
        missing = [k for k in REQUIRED if k not in spec]
        if missing:
            raise ValueError(f"Model file is missing {', '.join(missing)}")
        n = len(spec["features"])
        if not (len(spec["mean"]) == len(spec["scale"]) == len(spec["coef"]) == n):
            raise ValueError("Model file has mismatched feature lengths")
        self.spec = spec
        self.features: list[str] = spec["features"]

    @property
    def info(self) -> dict:
        s = self.spec
        return {
            "name": s["name"], "version": s.get("version", 1), "trainedAt": s["trained_at"], "dataKind": s["data_kind"],
            "rows": s.get("rows"), "sources": s.get("sources", {}), "positiveRate": s.get("positive_rate"),
            "metrics": s.get("metrics", {}),
        }

    def predict(self, values: dict[str, float]) -> Prediction:
        s = self.spec
        z = s["intercept"]
        contributions = {}
        for name, mean, scale, coef in zip(self.features, s["mean"], s["scale"], s["coef"], strict=True):
            c = coef * (float(values[name]) - mean) / (scale or 1.0)
            contributions[name] = c
            z += c
        p = 1 / (1 + math.exp(-max(-35.0, min(35.0, z))))
        t = s["thresholds"]
        level = "high" if p >= t["high"] else "medium" if p >= t["medium"] else "low"
        return Prediction(probability=p, level=level, contributions=contributions)


@lru_cache
def load(name: str) -> Model | None:
    """The model in app/ai/models/<name>.json, or None if it hasn't been trained."""
    path = MODEL_DIR / f"{name}.json"
    if not path.is_file():
        return None
    return Model(json.loads(path.read_text(encoding="utf-8")))


def top_reasons(pred: Prediction, explain, limit: int = 3, min_push: float = 0.1) -> list[str]:
    """Readable reasons for the inputs that raised the score the most. explain(name) -> str | None."""
    reasons = []
    for name, push in sorted(pred.contributions.items(), key=lambda kv: kv[1], reverse=True):
        if push < min_push or len(reasons) >= limit:
            break
        if (text := explain(name)) and text not in reasons:
            reasons.append(text)
    return reasons
