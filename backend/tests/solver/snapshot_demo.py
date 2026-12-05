"""Dump the verdict/roster output of every demo drive (default synth pool) as JSON.

Regenerate the golden file from a given checkout:  PYTHONPATH=<that>/backend python snapshot_demo.py out.json
tests/solver/golden_demo_verdicts.json was produced from origin/main a01e315 (before the UNKNOWN / _standby change).
"""
import json
import sys


def snapshot() -> dict:
    from app.data import synth
    from app.solver import api

    vols = synth.make_volunteers()
    out = {}
    for t in synth.make_tasks():
        d = api.build_roster(t, vols).model_dump(mode="json")
        d["metrics"].pop("solve_ms", None)
        out[t.id] = d
    return out


if __name__ == "__main__":
    json.dump(snapshot(), open(sys.argv[1], "w", encoding="utf-8"), sort_keys=True, indent=1, ensure_ascii=False)
