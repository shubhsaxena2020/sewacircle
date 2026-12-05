"""Per-flow model cost report from the usage log written by backend/app/llm/client.py.

Usage: python ops/cost_report.py <llm_usage.jsonl> --in-usd-per-mtok A --out-usd-per-mtok B --usd-inr R [--journeys N]
Prices are inputs on purpose (Anthropic list price, an RBI reference rate): nothing here is a built-in guess. Without the three
price arguments it prints tokens only. Calls with unreported tokens are counted separately and add nothing to the totals.
"""
from __future__ import annotations

import argparse
import json
from collections import defaultdict
from pathlib import Path


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("log", type=Path)
    ap.add_argument("--in-usd-per-mtok", type=float)
    ap.add_argument("--out-usd-per-mtok", type=float)
    ap.add_argument("--usd-inr", type=float)
    ap.add_argument("--journeys", type=float, default=1.0, help="divide totals by this to get cost per journey (default 1)")
    a = ap.parse_args()
    priced = None not in (a.in_usd_per_mtok, a.out_usd_per_mtok, a.usd_inr)
    flows: dict[str, dict[str, float]] = defaultdict(lambda: {"calls": 0, "missing": 0, "in": 0, "out": 0})
    for line in a.log.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        r = json.loads(line)
        f = flows[r.get("flow", "?")]
        f["calls"] += 1
        if r.get("input_tokens") is None or r.get("output_tokens") is None:
            f["missing"] += 1
            continue
        f["in"] += r["input_tokens"]
        f["out"] += r["output_tokens"]

    def inr(f: dict[str, float]) -> float:
        return (f["in"] * a.in_usd_per_mtok + f["out"] * a.out_usd_per_mtok) / 1e6 * a.usd_inr

    hdr = f"{'flow':<22}{'calls':>6}{'in tok':>9}{'out tok':>9}" + (f"{'INR':>10}" if priced else "")
    print(hdr)
    tot = {"calls": 0, "missing": 0, "in": 0, "out": 0}
    for name in sorted(flows):
        f = flows[name]
        for k in tot:
            tot[k] += f[k]
        print(f"{name:<22}{int(f['calls']):>6}{int(f['in']):>9}{int(f['out']):>9}" + (f"{inr(f) / a.journeys:>10.3f}" if priced else ""))
    print(f"{'TOTAL':<22}{int(tot['calls']):>6}{int(tot['in']):>9}{int(tot['out']):>9}" + (f"{inr(tot) / a.journeys:>10.3f}" if priced else ""))
    if tot["missing"]:
        print(f"note: {int(tot['missing'])} call(s) reported no usage and are not in the token or rupee totals")
    if not priced:
        print("no price given: pass --in-usd-per-mtok, --out-usd-per-mtok and --usd-inr for rupees")


if __name__ == "__main__":
    main()
