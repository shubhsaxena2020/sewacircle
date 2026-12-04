"""Profile strength meter (borrow B5): how complete a youth profile is, and what adding one thing would unlock.

Score (0-100), a plain weighted sum so it can be explained line by line and only ever rises as fields are added:

* skills    35 points: ``min(number of skills, 3) / 3``  (3 or more skills counts as full)
* interests 20 points: full at 1 or more interests
* time slots 25 points: ``min(number of slots, 2) / 2``  (2 or more slots counts as full)
* location  20 points: a district is set

Suggestions (at most 3): each candidate is ONE addition to the profile (an unselected time slot, an unselected interest, or
a skill requested by the nearest eligible drives). ``unlocks`` is measured, not guessed: ``youth.recommend`` is re-run with
only that addition and we count how many MORE projects reach at least 50% match than before. Candidates that unlock 0
are dropped; the rest are ranked by ``unlocks`` (ties: slot, interest, skill, then value).
"""
from __future__ import annotations

from collections import Counter
from typing import Literal

from pydantic import BaseModel

from .schemas import TaskSpec
from .taxonomy import SKILLS
from .youth import INTERESTS, SLOT_LABEL, SLOT_LABEL_HI, YouthProfile, recommend

WEIGHTS = {"skills": 35, "interests": 20, "slots": 25, "location": 20}
THRESHOLD = 50
MAX_SUGGESTIONS = 3
NEAREST_DRIVES = 5
INTEREST_LABEL = {"health": "Health", "environment": "Environment", "education": "Education", "disaster_relief": "Disaster relief",
                  "sports": "Sports", "food": "Food", "elderly_care": "Elderly care"}
INTEREST_LABEL_HI = {"health": "स्वास्थ्य", "environment": "पर्यावरण", "education": "शिक्षा", "disaster_relief": "आपदा राहत",
                     "sports": "खेल", "food": "भोजन", "elderly_care": "बुज़ुर्ग देखभाल"}
_KIND_ORDER = {"slot": 0, "interest": 1, "skill": 2}


class Suggestion(BaseModel):
    kind: Literal["slot", "interest", "skill"]
    value: str
    text: str
    unlocks: int


class StrengthResult(BaseModel):
    score: int
    parts: dict[str, int]
    suggestions: list[Suggestion]
    weights: dict[str, int] = WEIGHTS
    synthetic: bool = True


def score_profile(profile: YouthProfile) -> tuple[int, dict[str, int]]:
    parts = {"skills": round(WEIGHTS["skills"] * min(len(set(profile.skills)), 3) / 3),
             "interests": WEIGHTS["interests"] if profile.interests else 0,
             "slots": round(WEIGHTS["slots"] * min(len(set(profile.available_slots)), 2) / 2),
             "location": WEIGHTS["location"] if profile.district.strip() else 0}
    return sum(parts.values()), parts


def _count_ok(profile: YouthProfile, tasks: list[TaskSpec], held: set[str] | frozenset[str]) -> int:
    res = recommend(profile, tasks, "en", top=max(len(tasks), 1), held=held)
    return sum(1 for m in res.matches if m.percent >= THRESHOLD)


def _plus(profile: YouthProfile, kind: str, value: str) -> YouthProfile:
    field = {"slot": "available_slots", "interest": "interests", "skill": "skills"}[kind]
    return profile.model_copy(update={field: [*getattr(profile, field), value]})


def _text(kind: str, value: str, n: int, hi: bool) -> str:
    if kind == "slot":
        label = (SLOT_LABEL_HI if hi else SLOT_LABEL)[value]
        what = f"{label} जोड़ें" if hi else f"Add {label}"
    elif kind == "interest":
        label = (INTEREST_LABEL_HI if hi else INTEREST_LABEL)[value]
        what = f"रुचि '{label}' जोड़ें" if hi else f"Add the interest '{label}'"
    else:
        label = SKILLS.get(value, value)
        what = f"कौशल '{label}' जोड़ें" if hi else f"Add the skill '{label}'"
    if hi:
        return f"{what} और {THRESHOLD}%+ मेल वाली {n} और परियोजनाएँ खोलें"
    return f"{what} to unlock {n} more project{'s' if n != 1 else ''} at {THRESHOLD}%+"


def _skill_candidates(profile: YouthProfile, tasks: list[TaskSpec], held: set[str] | frozenset[str]) -> list[str]:
    """Skills most requested (by role count) by the nearest eligible drives that the profile does not list yet."""
    by_id = {t.id: t for t in tasks}
    res = recommend(profile, tasks, "en", top=max(len(tasks), 1), held=held)
    nearest = sorted(res.matches, key=lambda m: (m.distance_km, m.task_id))[:NEAREST_DRIVES]
    count: Counter[str] = Counter()
    for m in nearest:
        for role in by_id[m.task_id].roles:
            count.update(s for s in role.required_skills if s not in profile.skills)
    return [s for s, _ in sorted(count.items(), key=lambda kv: (-kv[1], kv[0]))]


def profile_strength(profile: YouthProfile, tasks: list[TaskSpec], lang: Literal["en", "hi"] = "en",
                     held: set[str] | frozenset[str] = frozenset()) -> StrengthResult:
    """Return the 0-100 score, its parts, and up to 3 suggestions with a measured ``unlocks`` count (see module doc)."""
    score, parts = score_profile(profile)
    base = _count_ok(profile, tasks, held)
    candidates: list[tuple[str, str]] = [("slot", s) for s in SLOT_LABEL if s not in profile.available_slots]
    candidates += [("interest", i) for i in INTERESTS if i not in profile.interests]
    candidates += [("skill", s) for s in _skill_candidates(profile, tasks, held)]
    found: list[Suggestion] = []
    for kind, value in candidates:
        unlocks = _count_ok(_plus(profile, kind, value), tasks, held) - base
        if unlocks > 0:
            found.append(Suggestion(kind=kind, value=value, text=_text(kind, value, unlocks, lang == "hi"), unlocks=unlocks))
    found.sort(key=lambda s: (-s.unlocks, _KIND_ORDER[s.kind], s.value))
    return StrengthResult(score=score, parts=parts, suggestions=found[:MAX_SUGGESTIONS])
