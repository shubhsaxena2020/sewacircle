"""Rubric labeller (see rubric.md). Independent of app.portal.match: only reads seed DATA (opportunities, drive tasks).

Run from backend/:  python -m eval.portal.label        writes eval/portal/labels.jsonl
"""
from __future__ import annotations

import json
import math
import re
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
EDU = ["none", "class10", "class12", "ug_student", "graduate"]

# surface term -> concept (the labeller's own synonym table)
_SYN = {
    "first aid": ["first aid", "cpr", "basic medical support", "nursing basics"],
    "health education": ["health education"],
    "hygiene": ["hygiene promotion", "sanitation promotion"],
    "logistics": ["logistics", "logistics supplies", "inventory management", "site setup"],
    "driving": ["driving", "driving transport", "has vehicle"],
    "hindi": ["hindi", "hindi fluent", "fluent hindi"],
    "english": ["english", "english fluent", "fluent english"],
    "awadhi": ["awadhi", "dialect awadhi", "awadhi speaker"],
    "bhojpuri": ["bhojpuri", "dialect bhojpuri", "bhojpuri speaker"],
    "mobilisation": ["community mobilisation", "community outreach", "door to door outreach", "outreach"],
    "leadership": ["team leadership", "leadership", "team lead"],
    "events": ["event coordination", "event management", "event organising", "events"],
    "docs": ["documentation reporting", "documentation", "report writing"],
    "photo": ["photography", "videography", "video editing", "photography video"],
    "design": ["canva", "graphic design"],
    "teaching": ["teaching literacy", "teaching", "tutoring", "literacy support"],
    "counselling": ["counselling support", "counselling", "psychosocial support"],
    "computer": ["computer basics", "tech digital support", "tech support"],
    "excel": ["ms excel", "excel", "excel formulas", "pivot tables"],
    "fundraising": ["fundraising", "fundraising outreach"],
    "food": ["food distribution", "cooking"],
    "plantation": ["tree plantation"],
    "sports": ["sports coaching"],
    "disaster": ["disaster response", "rescue basics"],
}
_CON = {t: c for c, ts in _SYN.items() for t in ts}
_CLUSTER = {}
for cl, cons in {
    "office": ["computer", "typing", "excel", "ms word", "ms office", "ms powerpoint", "data entry", "google sheets", "tally", "bookkeeping",
               "accounting", "gst"],
    "coding": ["python", "html", "css", "javascript", "java", "sql", "git", "testing", "manual testing", "selenium", "pandas",
               "data analysis", "web development", "react"],
    "media": ["design", "photoshop", "illustrator", "figma", "photo", "social media", "content writing", "digital marketing", "seo",
              "copywriting"],
    "health": ["first aid", "health education", "hygiene", "counselling"],
    "teaching": ["teaching", "public speaking", "mentoring", "english", "hindi"],
    "outreach": ["mobilisation", "docs", "events", "leadership", "data collection", "field survey", "project management", "fundraising",
                 "communication", "customer service", "sales"],
    "logistics": ["logistics", "driving", "food", "plantation", "sports", "disaster"],
    "language": ["hindi", "english", "awadhi", "bhojpuri", "urdu"],
}.items():
    for c in cons:
        _CLUSTER.setdefault(c, set()).add(cl)

_INT_WORDS = {"health": ["health", "medical", "blood", "hygiene"], "environment": ["tree", "plantation", "clean", "water"],
              "education": ["literacy", "teaching", "school", "digital"], "disaster_relief": ["flood", "relief", "disaster"],
              "sports": ["sports"], "food": ["food", "ration"], "elderly_care": ["elderly", "care"]}


def concept(term: str) -> str:
    t = re.sub(r"[\s_/-]+", " ", term.strip().lower())
    return _CON.get(t, t)


def _rel(person: set[str], req: str) -> float:
    """1.0 exact, 0.5 adjacent (same cluster), else 0."""
    if req in person:
        return 1.0
    rc = _CLUSTER.get(req, set())
    return 0.5 if rc and any(_CLUSTER.get(p, set()) & rc for p in person) else 0.0


def haversine(a, b, c, d):
    p1, p2 = math.radians(a), math.radians(c)
    h = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(d - b) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def load_profiles() -> list[dict]:
    return [json.loads(x) for x in (HERE / "profiles.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]


def label_pair(p: dict, o, tasks: dict, today: date) -> dict:
    vh = sum(e["hours"] for e in p["verified"])
    person = {concept(s) for s in p["skills"]} | {concept(s) for e in p["verified"] for s in e["skills"]}
    drive = o.type == "volunteer_drive"
    task = tasks.get(o.id) if drive else None
    dist = None if o.mode == "remote" or o.lat is None else haversine(p["lat"], p["lon"], o.lat, o.lon)
    why = None
    if drive:
        if p["age"] < 16 or (p["age"] < 18 and not task.allow_minors):
            why = "age"
        elif dist is not None and dist > 2 * task.max_travel_km:
            why = "far"
    elif p["age"] < o.min_age:
        why = "age"
    if why is None and o.max_age is not None and p["age"] > o.max_age:
        why = "max_age"
    elif why is None and p["age"] < 18 and o.hazardous:
        why = "hazard"
    elif why is None and EDU.index(p["education"]) < EDU.index(o.education_min):
        why = "education"
    elif why is None and o.domicile_up_required and not p["domicile_up"]:
        why = "domicile"
    elif why is None and o.deadline is not None and o.deadline < today:
        why = "deadline"
    elif why is None and o.seats is not None and o.seats_taken >= o.seats:
        why = "seats"
    elif why is None and o.min_verified_hours and vh < o.min_verified_hours:
        why = "hours"
    if why:
        return {"youth_id": p["youth_id"], "opp_id": o.id, "type": o.type, "eligible": False, "grade": 0, "why": why}
    # S
    if drive:
        S = 0.0
        for r in task.roles:
            reqs = [concept(s) for s in r.required_skills]
            if not reqs:
                s = 1.0
            else:
                best = max(_rel(person, q) for q in reqs)
                s = 2.0 if best == 1.0 else (1.0 if best == 0.5 else 0.0)
            S = max(S, s)
    else:
        req = [concept(s) for s in o.skills_required]
        nice = [concept(s) for s in o.skills_nice]
        if req:
            cov = sum(_rel(person, q) for q in req) / len(req)
            S = 2.0 if cov >= 0.99 else (1.0 if cov >= 0.5 else 0.0)
        elif nice:
            S = 2.0 if any(_rel(person, q) > 0 for q in nice) else 1.0
        else:
            S = 1.0
    title = o.title.lower()
    I = 1.0 if any(k in o.interests or any(w in title for w in _INT_WORDS.get(k, [])) for k in p["interests"]) else 0.0
    if o.mode == "remote":
        L = 1.0
    elif o.mode == "hybrid":
        L = 1.0 if dist is None or dist <= 120 else 0.5
    else:
        L = 1.0 if dist is None or dist <= 40 else (0.5 if dist <= 120 else 0.0)
    gap = EDU.index(p["education"]) - EDU.index(o.education_min)
    T = 0.0 if (o.education_min != "none" and gap >= 3) else 1.0
    P = S + I + L + T
    g = 2 if (P >= 3.5 and L >= 0.5) else (1 if P >= 2.0 else 0)
    if L == 0.0:
        g = 0
    if S == 0.0 and (drive or o.skills_required):
        g = 0
    if drive and o.slot not in p["slots"]:
        g = min(g, 1)
    return {"youth_id": p["youth_id"], "opp_id": o.id, "type": o.type, "eligible": True, "grade": g,
            "S": S, "I": I, "L": L, "T": T, "P": P, "dist_km": None if dist is None else round(dist)}


def main() -> None:
    from app import main as _app_main  # noqa: F401  (drives come from the app's task list, as in seed.list_opportunities)
    from app.portal import config, seed
    seed.reset()
    opps = seed.list_opportunities()
    tasks = dict(seed.DRIVE_TASKS)
    rows = [label_pair(p, o, tasks, config.demo_today()) for p in load_profiles() for o in opps]
    (HERE / "labels.jsonl").write_text("\n".join(json.dumps(r) for r in rows) + "\n", encoding="utf-8")
    from collections import Counter
    print(len(rows), "labels;", dict(Counter(r["grade"] for r in rows)), "ineligible", sum(not r["eligible"] for r in rows))


if __name__ == "__main__":
    main()
