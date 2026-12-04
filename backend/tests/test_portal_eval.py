"""Fast check of the pathway-match evaluation harness on three DEV profiles."""
import json
from pathlib import Path

from eval.portal import run_eval

HERE = Path(run_eval.__file__).resolve().parent


def test_harness_shape_and_no_ineligible_open():
    dev = json.loads((HERE / "splits.json").read_text())["dev"]
    assert len(dev) == 16 and not set(dev) & set(json.loads((HERE / "splits.json").read_text())["blind"])
    res = run_eval.evaluate(dev[:3], reps=1)
    for k in ("precision_at_10", "ndcg_at_10", "strong_precision_at_10", "coverage_grade2_in_top10", "eligibility", "precision_at_5_by_type",
              "drive_parity", "latency_ms", "n_profiles"):
        assert k in res
    assert res["n_profiles"] == 3 and set(res["precision_at_5_by_type"]) == set(run_eval.OPP_TYPES)
    assert 0.0 <= res["ndcg_at_10"] <= 1.0
    assert res["eligibility"]["ineligible_ranked_as_open"] == 0
    assert res["drive_parity"]["mismatches"] == 0
    assert set(res["latency_ms"]) >= {"median", "p95"}
    json.dumps(res)
