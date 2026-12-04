"""Precision/recall of the scam detector on cases.jsonl.

The 30 cases are HAND-WRITTEN and SYNTHETIC (15 scam-pattern postings, 15 legitimate ones, written by the developer who also wrote
the detector), so the numbers show the detector does what it was written to do on these examples, not how it behaves on real
postings. Run: python -m eval.scam.run   (from backend/)
"""
from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

from app.portal import scamshield

CASES = Path(__file__).with_name("cases.jsonl")


def load() -> list[dict]:
    return [json.loads(l) for l in CASES.read_text(encoding="utf8").splitlines() if l.strip()]


def as_opp(c: dict) -> SimpleNamespace:
    pay = SimpleNamespace(**c["pay"]) if c.get("pay") else None
    return SimpleNamespace(type=c["type"], title=c["title"], summary=c["summary"], keywords=c["keywords"], pay=pay,
                           duration_weeks=None, education_min=c.get("education_min", "none"))


def evaluate() -> dict:
    tp = fp = fn = tn = 0
    wrong = []
    for c in load():
        flagged = scamshield.scan(as_opp(c))["flagged"]
        scam = c["label"] == "scam"
        tp += flagged and scam
        fp += flagged and not scam
        fn += (not flagged) and scam
        tn += (not flagged) and not scam
        if flagged != scam:
            wrong.append(c["id"])
    p = tp / (tp + fp) if tp + fp else 1.0
    r = tp / (tp + fn) if tp + fn else 1.0
    return {"tp": tp, "fp": fp, "fn": fn, "tn": tn, "precision": round(p, 3), "recall": round(r, 3), "wrong": wrong}


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
