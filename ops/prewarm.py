"""Pre-warm the AI answer cache with the exact demo inputs, through the real API.

Run it on the stage laptop BEFORE going on, with the backend already running in SEWA_LLM_MODE=record (ops\\start.ps1 does that
when .env says so). It starts nothing. A new input is a live model call (a few seconds); a repeated input is a cache hit
(under a second), so after one pass the stage run waits on nothing. Safe to run twice: the second pass should show every
AI call as saved.

Inputs: ops/demo-inputs.json (the same text the demo script uses). Usage:
    python ops/prewarm.py [--api http://127.0.0.1:8010] [--inputs ops/demo-inputs.json] [--reset] [--live-probe] [--json-out FILE]
--reset calls POST /api/demo/reset at the end, which removes the cards, postings and profile this script created (the cache stays).
--live-probe first sends one input that can never be in the cache, so it proves the model answers NOW (the demo inputs may all be saved).
--json-out writes the result rows to FILE for ops\\start.ps1 -Stage.
Standard library only. All data is synthetic.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE_DIR = ROOT / "backend" / "data" / "llm_cache"
SAFETY_SKILLS = {"first_aid", "disaster_response", "driving_transport"}   # same set as frontend/src/Console.tsx
TIMEOUT_S = 180


class Api:
    def __init__(self, base: str) -> None:
        self.base = base.rstrip("/")

    def call(self, method: str, path: str, body: object = None, role: str = "organiser") -> object:
        headers = {"X-Demo-Role": role}
        token = os.environ.get("SEWA_OPERATOR_TOKEN", "")
        if token:
            headers["X-Operator-Token"] = token
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")[:200]
            raise RuntimeError(f"HTTP {e.code} {detail}") from None
        except urllib.error.URLError as e:
            raise RuntimeError(f"cannot reach {self.base}: {e.reason}") from None


def cache_files() -> set[str]:
    return {p.name for p in CACHE_DIR.glob("*.json")} if CACHE_DIR.is_dir() else set()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--api", default=os.environ.get("PREWARM_API", "http://127.0.0.1:8010"))
    ap.add_argument("--inputs", default=str(ROOT / "ops" / "demo-inputs.json"))
    ap.add_argument("--reset", action="store_true", help="POST /api/demo/reset at the end")
    ap.add_argument("--live-probe", action="store_true", help="one uncached extract call: proves the model is reachable now")
    ap.add_argument("--json-out", default="", help="write the result rows as JSON to this file")
    args = ap.parse_args()
    inp = json.loads(Path(args.inputs).read_text(encoding="utf-8"))
    api = Api(args.api)

    try:
        health = api.call("GET", "/api/health")
    except RuntimeError as e:
        print(f"Backend not reachable: {e}\nStart it first (ops\\start.ps1); this script starts nothing.")
        return 2
    mode = str(health.get("llm_mode"))  # type: ignore[union-attr]
    print(f"Backend {args.api}  model: {health.get('model')}  llm_mode: {mode}")  # type: ignore[union-attr]
    if mode != "record":
        print(f"WARNING: llm_mode is '{mode}', not 'record'. "
              + ("In replay a miss falls back to rules and nothing is cached; this run only shows what is already saved."
                 if mode == "replay" else "In live mode every call goes to the model and nothing is reused."))

    rows: list[tuple[str, float, str, str, bool | None]] = []   # step, seconds, result, note, ai_ok (None = no model involved)
    failed = 0
    unwarmed = 0     # AI calls that fell back to rules (no model answer, so nothing was cached)

    def step(name: str, fn):  # type: ignore[no-untyped-def]
        """Run one call. fn returns (source, detail). Prints one line; a failure is recorded and the run continues."""
        nonlocal failed, unwarmed
        before = cache_files()
        t0 = time.perf_counter()
        try:
            source, detail, ai_ok = fn()
            secs = time.perf_counter() - t0
            wrote = len(cache_files() - before)
            note = f"{source}" + (f"; {wrote} new cache file(s)" if wrote else "")
            if ai_ok is False:
                unwarmed += 1
                note += "  <-- NO AI ANSWER (rules fallback, not warmed)"
            rows.append((name, secs, "ok", note, ai_ok))
            print(f"  {secs:6.1f} s  {name:<34} {note}" + (f"  [{detail}]" if detail else ""))
        except Exception as e:  # noqa: BLE001
            secs = time.perf_counter() - t0
            failed += 1
            rows.append((name, secs, "FAILED", str(e), False))
            print(f"  {secs:6.1f} s  {name:<34} FAILED: {e}")

    state: dict = {}
    print("Calls:")

    def get_task():  # type: ignore[no-untyped-def]
        tasks = api.call("GET", "/api/tasks?lang=en")
        state["task"] = tasks[int(inp["extract_roles"].get("task_index", 0))]  # type: ignore[index]
        return "no model", state["task"]["id"], None

    step("load the task (Hindi sample brief)", get_task)
    if "task" not in state:
        print("Cannot continue without the task list.")
        return 1
    task = state["task"]

    def probe():  # type: ignore[no-untyped-def]
        # The nonce makes the prompt text new, so the cache cannot answer: only a reachable model gives ai_source=live.
        r = api.call("POST", "/api/extract-roles", {"brief_text": task["brief_text"] + f" (live probe {time.time_ns()})"})
        return f"ai_source={r.get('ai_source')}", f"model {r.get('model')}", r.get("ai_source") == "live"

    if args.live_probe:
        step("live model probe (uncached input)", probe)

    def extract():  # type: ignore[no-untyped-def]
        brief = inp["extract_roles"].get("brief_text") or task["brief_text"]
        r = api.call("POST", "/api/extract-roles", {"brief_text": brief})
        state["extracted"] = r
        return f"ai_source={r.get('ai_source')}", f"{len(r['roles'])} roles, model {r.get('model')}", r.get("ai_source") != "rules"  # type: ignore[index]

    step("extract roles (Hindi sample)", extract)

    def extra_brief(b: dict):  # type: ignore[no-untyped-def,type-arg]
        def run():  # type: ignore[no-untyped-def]
            r = api.call("POST", "/api/extract-roles", {"brief_text": b["brief_text"]})
            return f"ai_source={r.get('ai_source')}", f"{len(r['roles'])} roles, model {r.get('model')}", r.get("ai_source") != "rules"  # type: ignore[index]
        return run

    for b in inp.get("extra_briefs", {}).get("briefs", []):   # extra Hinglish briefs for improvising (extract only: no crew, no cards)
        step(f"extract roles ({b['id']})", extra_brief(b))

    def roster():  # type: ignore[no-untyped-def]
        ex = state.get("extracted")
        brief = inp["extract_roles"].get("brief_text") or task["brief_text"]
        roles = task["roles"]   # the console falls back to the task's own roles if extraction fails
        if ex:
            roles = [{"id": f"role-{i + 1:02d}", "role": r["role"], "count": r["count"], "required_skills": r["required_skills"],
                      "min_level": 1, "priority": "must", "needs_experienced": False, "evidence_span": r.get("evidence_span", ""),
                      "confidence": r.get("confidence", "high"), "unresolved": bool(r.get("unresolved")),
                      "safety_critical": any(s in SAFETY_SKILLS for s in r["required_skills"])} for i, r in enumerate(ex["roles"])]
        options = {"fairness": True, "resilience": True, "mentor_pairing": True, "forced_in": [], "forced_out": [],
                   "opted_in_only": True, "time_limit_s": 10, "seed": 7}   # frontend/src/api.ts defaultOptions
        state["task_sent"] = {**task, "brief_text": brief, "roles": roles}
        r = api.call("POST", "/api/roster", {"task": state["task_sent"], "options": options, "lang": "en"})
        state["assignments"] = r["cp_sat"]["assignments"]  # type: ignore[index]
        return "no model (solver)", f"{len(state['assignments'])} assignments", None

    step("build crew (solver, no model)", roster)

    def draft():  # type: ignore[no-untyped-def]
        if "assignments" not in state:
            raise RuntimeError("skipped: no roster")
        ev = inp["evidence"]
        rows_ = [{"volunteer_id": a["volunteer_id"], "task_id": task["id"], "hours": ev["attendance_hours"]} for a in state["assignments"]]
        cards = api.call("POST", "/api/evidence/draft", {"task": state["task_sent"], "host_notes": ev["host_notes"],
                                                           "attendance_rows": rows_, "assignments": state["assignments"]})
        by = sorted({c["drafted_by"] for c in cards})  # type: ignore[index]
        return f"drafted_by={','.join(by)} (no live/saved flag in this API; see new cache files)", f"{len(cards)} cards", "human" not in by  # type: ignore[arg-type]

    step("evidence draft (host notes)", draft)

    uid = inp["youth_id"]

    def profile():  # type: ignore[no-untyped-def]
        # The stage profile of DEMO-SCRIPT beat 2a: age 19, Education + Health, Saturday morning, the sample resume.
        p = inp["profile"]
        content = base64.b64encode((ROOT / p["resume_file"]).read_bytes()).decode()
        r = api.call("POST", "/api/portal/profile/resume", {"youth_id": uid, "filename": Path(p["resume_file"]).name, "content_base64": content,
                     "age": p["age"], "district": p["district"], "education": p["education"], "interests": p["interests"], "slots": p["slots"]}, role="volunteer")
        return "no model unless SEWA_PORTAL_LLM=1", f"{len(r['skills'])} skills", None  # type: ignore[index]

    step("profile: stage profile + sample resume", profile)

    def opp_check():  # type: ignore[no-untyped-def]
        # Fails loudly when the interview id is not an unlocked card for the stage profile (the seed or the profile changed).
        oid = inp["interview"]["opportunity_id"]
        m = api.call("POST", "/api/portal/match", {"youth_id": uid, "lang": "en"}, role="volunteer")
        unlocked = [x["opportunity_id"] for x in m if not x.get("locked")]  # type: ignore[union-attr]
        if oid not in unlocked:
            raise RuntimeError(f"interview.opportunity_id '{oid}' is not an unlocked card for the stage profile (first unlocked: "
                               f"'{unlocked[0] if unlocked else None}'): fix ops/demo-inputs.json")
        return "no model", f"'{oid}' is unlocked, " + ("the first card with a Practise button" if unlocked[0] == oid else f"but the first is '{unlocked[0]}'"), None

    step("interview: opportunity id is unlocked", opp_check)

    def voice():  # type: ignore[no-untyped-def]
        r = api.call("POST", "/api/portal/profile/voice/extract", {"youth_id": uid, "text": inp["voice"]["text"], "lang": inp["voice"]["lang"]}, role="volunteer")
        return f"ai_source={r.get('ai_source')}", f"{len(r['chips'])} chips", r.get("ai_source") != "rules"  # type: ignore[index]

    step("voice: Read my words", voice)

    def make_iq(tag: str):  # type: ignore[no-untyped-def]
        def iq():  # type: ignore[no-untyped-def]
            r = api.call("POST", "/api/portal/interview/questions", {"youth_id": uid, "opportunity_id": inp["interview"]["opportunity_id"]}, role="volunteer")
            state["qid"] = r["questions"][0]["id"]  # type: ignore[index]
            return f"ai_source={r.get('ai_source')}", f"{len(r['questions'])} questions", r.get("ai_source") != "rules"  # type: ignore[index,arg-type]
        return iq

    def make_isc(tag: str):  # type: ignore[no-untyped-def]
        def isc():  # type: ignore[no-untyped-def]
            if "qid" not in state:
                raise RuntimeError("skipped: no questions")
            r = api.call("POST", "/api/portal/interview/score", {"youth_id": uid, "opportunity_id": inp["interview"]["opportunity_id"],
                                                                  "question_id": state["qid"], "answer": inp["interview"]["answer"],
                                                                  "lang": inp["interview"]["lang"]}, role="volunteer")
            return f"ai_source={r.get('ai_source')}", f"score {r.get('score')}", r.get("ai_source") != "rules"
        return isc

    step("interview: questions", make_iq("before"))
    step("interview: score the demo answer", make_isc("before"))

    def confirm_hours(opp_id: str):  # type: ignore[no-untyped-def]
        def confirm():  # type: ignore[no-untyped-def]
            c = inp["confirm"]
            r = api.call("POST", "/api/portal/record/confirm", {"youth_id": uid, "opportunity_id": opp_id, "hours": c["hours"], "role": c["role"],
                                                                 "skills": c["skills"]}, role="host")
            return "no model", f"{opp_id}: {r.get('hours')} verified hours", None  # type: ignore[union-attr]
        return confirm

    # DEMO-SCRIPT beat 2d: the host confirms 14 h. The question text then quotes the verified record, so the key changes (a second state).
    # The Profile page's drive select lists the portal opportunities in order; the stage picks the second one (frontend/scripts/e2e-offline-drill.mjs)
    # and the drive the person joined at beat 2c is the first volunteer drive. Warm each of them once (each on a fresh record).
    opps = api.call("GET", "/api/portal/opportunities")
    cand = [opps[1]["id"]] if len(opps) > 1 else []   # type: ignore[index]
    drive = next((o["id"] for o in opps if o["type"] == "volunteer_drive"), None)  # type: ignore[union-attr]
    if drive and drive not in cand:
        cand.append(drive)
    for n, oid in enumerate(cand):
        if n:
            api.call("POST", "/api/portal/reset")   # a fresh record for the next confirm state; the profile is rebuilt below
            profile()
        step(f"host confirms {inp['confirm']['hours']} h on {oid}", confirm_hours(oid))
        step("interview (after confirm): questions", make_iq("after"))
        step("interview (after confirm): score the demo answer", make_isc("after"))

    def scam():  # type: ignore[no-untyped-def]
        posting = json.loads((ROOT / inp["scam"]["posting_file"]).read_text(encoding="utf-8"))
        r = api.call("POST", "/api/portal/opportunities", posting)
        return f"scam_check='{r.get('scam_check')}', ai_source={r.get('scam_ai_source')}", f"held={r.get('held')}", r.get("scam_check") == "rules + AI check"  # type: ignore[union-attr]

    step("scam shield: self-test posting", scam)

    if args.reset:
        try:
            api.call("POST", "/api/demo/reset")
            print("Reset done (cards, postings and the prewarm profile removed; the AI cache is kept).")
        except RuntimeError as e:
            print(f"Reset failed: {e}")
            failed += 1

    if args.json_out:
        Path(args.json_out).write_text(json.dumps({"mode": mode, "model": health.get("model"), "failed": failed, "unwarmed": unwarmed,  # type: ignore[union-attr]
                                                   "rows": [{"step": r[0], "seconds": round(r[1], 2), "result": r[2], "note": r[3], "ai_ok": r[4]} for r in rows]},
                                                  indent=1), encoding="utf-8")
    total = sum(r[1] for r in rows)
    print(f"\n{len(rows)} calls, {total:.1f} s total, {failed} failed, {unwarmed} without an AI answer.")
    if failed:
        print("Fix the failures above (model key, mode, network) and run again.")
        return 1
    if unwarmed:
        print("Some AI calls got no model answer, so they are NOT warmed. Check the key, mode and network, then run again."
              + ("" if mode == "record" else " (Expected outside record mode.)"))
        return 1 if mode == "record" else 0
    print("Run it a second time: every AI row should now say ai_source=saved and take well under a second."
          + ("" if args.reset else "\nBefore going on stage run POST /api/demo/reset (or re-run with --reset) to clear the cards and postings made here."))
    return 0


if __name__ == "__main__":
    sys.exit(main())
