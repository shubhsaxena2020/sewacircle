"""Explained % match for every opportunity type. Eligibility FIRST, then a transparent weighted score.

Eligibility (never traded off against the score; a failure gives ``locked`` with percent 0, listed AFTER the open ones):
age band, education minimum, UP domicile, deadline, seats, hazardous for under-18s, an organiser-set minimum of verified
hours (message says how many more are needed), and for drives youth.py's own rules (18+ projects, minimum age 16, travel).

Scores
------
volunteer_drive : youth.recommend() is called unchanged (skills 40, availability 25, distance 20, interests 15), so the
                  existing drive numbers do not change. See ``profile_to_youth`` for the input it receives.
other types     : skills 40, schedule 5, location 25, interests 20, verified 10 (sum 100).
  skills    40  required skills covered (85%) + nice-to-have covered (15%); an opportunity with no listed skills, or only nice-to-have ones that are not held, scores 70% (OPEN_ENTRY_SKILL_FLOOR).
  schedule   5  start-date fit x duration fit. Start 0-45 days away = 1.0, 46-120 = 0.7, later = 0.4, already running = 0.5,
                no date = 0.7. Duration: up to 26 weeks = 1.0; longer = 0.8 for school/UG students, else 1.0.
  location  25  remote = 1.0. Onsite: within 15 km = 1.0, falling to 0 at 120 km (youth haversine); no coordinates: same
                district 1.0, else 0.4. Hybrid = 0.5 + half the onsite fit.
  interests 20  1.0 when one of the person's interest chips matches the opportunity's interests or its title/summary words.
  verified  10  host-confirmed hours (capped at 8 h) x (0.4 + 0.6 x relevance), where relevance is the share of the
                opportunity's skills the verified entries show, or 0.6 if an entry title matches the opportunity's interests.
                Verified hours are a BOOST here, not a gate.

Organiser response nudge (non-drive, open rows only): after the percent above is computed, red-tier organisers (answer few
applications within 48 h) get -3 points and amber -1, green and new organisers 0 (exact rule: responsiveness.py). The percent is
clamped to 0..100, the nudge is its own visible line (``response_nudge`` / ``response_note``), the parts and weights above are not
rescaled, locked rows stay locked and drives are not touched. It targets user experience (do not send people to organisers who
ghost), not relevance labels.
"""
from __future__ import annotations

import math
from datetime import date
from typing import Iterable, Literal, Mapping, Optional, Union

from pydantic import BaseModel, Field

from .. import youth as youth_mod
from ..schemas import RoleSpec, TaskSpec
from ..solver.metrics import haversine_km
from ..taxonomy import SKILLS
from . import responsiveness, seed
from .models import EDUCATION_ORDER, MatchPart, Opportunity, OppMatch, Profile, VerifiedRecord
from .skilllex import canon

WEIGHTS = {"skills": 40, "schedule": 5, "location": 25, "interests": 20, "verified": 10}
VERIFIED_HOURS_REF = 8.0
OPEN_ENTRY_SKILL_FLOOR = 0.7   # skills score of an opportunity that lists only nice-to-have skills when none is held
LOC_FULL_KM = 15.0      # onsite fit is 1.0 up to this distance ...
LOC_ZERO_KM = 120.0     # ... and falls linearly to 0 at this distance
EDU_LABEL = {"none": "no minimum", "class10": "Class 10", "class12": "Class 12", "ug_student": "an undergraduate course", "graduate": "a degree"}
EDU_LABEL_HI = {"none": "कोई न्यूनतम नहीं", "class10": "कक्षा 10", "class12": "कक्षा 12", "ug_student": "स्नातक की पढ़ाई", "graduate": "स्नातक डिग्री"}


class OppFilters(BaseModel):
    types: list[str] = Field(default_factory=list)
    district: Optional[str] = None          # keeps that district plus remote opportunities (reachable from anywhere)
    remote_only: bool = False
    min_pay: int = 0                         # monthly rupees (amount_max, period-normalised); unpaid rows fail when > 0
    query: Optional[str] = None              # every word must appear in title, summary, keywords or organisation name


def _h(n: float) -> str:
    return f"{n:g}"


def _monthly(opp: Opportunity) -> int:
    p = opp.pay
    if not p or p.kind in ("free", "fee"):
        return 0
    amt = p.amount_max or p.amount_min
    if p.period == "month":
        return amt
    if p.period == "year":
        return amt // 12
    if p.period == "hour":
        return amt * 160
    months = max(1, (opp.duration_weeks or 4) // 4)
    return amt // months


def apply_filters(opps: list[Opportunity], f: Optional[OppFilters]) -> list[Opportunity]:
    if not f:
        return list(opps)
    out = []
    words = (f.query or "").lower().split()
    for o in opps:
        if f.types and o.type not in f.types:
            continue
        if f.remote_only and o.mode != "remote":
            continue
        if f.district and o.mode != "remote" and (o.district or "").lower() != f.district.lower():
            continue
        if f.min_pay and _monthly(o) < f.min_pay:
            continue
        if words:
            org = seed.get_org(o.org_id)
            hay = " ".join([o.title, o.summary, " ".join(o.keywords), org.name if org else ""]).lower()
            if not all(w in hay for w in words):
                continue
        out.append(o)
    return out


# ---------------------------------------------------------------- helpers

def _coords(profile: Profile) -> tuple[float, float]:
    if profile.lat is not None and profile.lon is not None:
        return profile.lat, profile.lon
    return seed.district_coords(profile.district) or seed.district_coords("Lucknow") or (26.843, 80.907)


def _person_skills(profile: Profile, record: VerifiedRecord) -> set[str]:
    s = {canon(x) for x in profile.skills}
    for f in profile.facts:
        s |= {canon(x) for x in f.skills}
    for e in record.entries:
        s |= {canon(x) for x in e.skills}
    return s


def profile_to_youth(profile: Profile, record: VerifiedRecord) -> youth_mod.YouthProfile:
    """The YouthProfile equivalent used for drives: taxonomy-id skills (declared plus host-confirmed), known interest keys."""
    lat, lon = _coords(profile)
    skills = sorted({canon(x) for x in profile.skills} | {canon(x) for e in record.entries for x in e.skills})
    return youth_mod.YouthProfile(age=min(profile.age, 40), lat=lat, lon=lon, district=profile.district,
                                  skills=[s for s in skills if s in SKILLS],
                                  interests=[i for i in profile.interests if i in youth_mod.INTERESTS],
                                  available_slots=list(profile.slots))


def _task_for(opp: Opportunity) -> TaskSpec:
    t = seed.DRIVE_TASKS.get(opp.id)
    if t is not None:
        return t
    # organiser-posted drive: one role that needs any of the listed taxonomy skills (open role if none)
    c = seed.district_coords(opp.district) or (26.843, 80.907)
    lat, lon = (opp.lat, opp.lon) if opp.lat is not None and opp.lon is not None else c
    req = [canon(s) for s in opp.skills_required if canon(s) in SKILLS]
    return TaskSpec(id=opp.id, title=opp.title, brief_text=opp.summary, slot=opp.slot or "sat_morning",
                    district=opp.district or "", block="", lat=lat, lon=lon, allow_minors=opp.min_age < 18,
                    roles=[RoleSpec(id="r1", role="Volunteer", count=1, required_skills=req)])


def _lock(opp: Opportunity, org_name: str, reason_en: str, reason_hi: str, hi: bool) -> OppMatch:
    return OppMatch(opportunity_id=opp.id, type=opp.type, title=opp.title, org_name=org_name, percent=0, parts=[], reasons=[],
                    improve=None, locked=reason_hi if hi else reason_en)


def eligibility(opp: Opportunity, profile: Profile, record: VerifiedRecord, today: date, hi: bool) -> Optional[str]:
    """First failing rule as text in the requested language, or None when the person may apply."""
    age = profile.age
    def t(en: str, hn: str) -> str:
        return hn if hi else en
    if opp.type != "volunteer_drive":       # drives: youth.recommend states the age rules itself
        if age < opp.min_age:
            return t(f"Minimum age is {opp.min_age}", f"न्यूनतम आयु {opp.min_age} वर्ष")
    if opp.max_age is not None and age > opp.max_age:
        return t(f"Maximum age is {opp.max_age}", f"अधिकतम आयु {opp.max_age} वर्ष")
    if opp.type == "job" and age < 14:
        return t("Jobs are not shown to under-14s", "14 वर्ष से कम आयु के लिए नौकरी उपलब्ध नहीं")
    if age < 18 and opp.hazardous:
        return t("This role is hazardous and not open to under-18s", "यह जोखिम भरा काम 18 वर्ष से कम के लिए नहीं है")
    if EDUCATION_ORDER.index(profile.education) < EDUCATION_ORDER.index(opp.education_min):
        return t(f"Needs {EDU_LABEL[opp.education_min]}", f"{EDU_LABEL_HI[opp.education_min]} आवश्यक है")
    if opp.domicile_up_required and not profile.domicile_up:
        return t("Open to Uttar Pradesh residents only", "केवल उत्तर प्रदेश के निवासियों के लिए")
    if opp.deadline is not None and opp.deadline < today:
        return t(f"Applications closed on {opp.deadline.isoformat()}", f"आवेदन {opp.deadline.isoformat()} को बंद हो गए")
    if opp.seats is not None and opp.seats_taken >= opp.seats:
        return t("All seats are taken", "सभी सीटें भर चुकी हैं")
    if opp.min_verified_hours and record.hours < opp.min_verified_hours:
        return t(f"Needs {_h(opp.min_verified_hours)} verified hours, you have {_h(record.hours)}",
                 f"{_h(opp.min_verified_hours)} सत्यापित घंटे चाहिए, आपके पास {_h(record.hours)} हैं")
    return None


def _skill_score(opp: Opportunity, have: set[str]) -> tuple[float, list[str], list[str], list[str]]:
    req = [canon(s) for s in opp.skills_required]
    nice = [canon(s) for s in opp.skills_nice]
    if not req and not nice:
        return 0.7, [], [], []
    hit_r = [s for s in req if s in have]
    miss = [s for s in req if s not in have]
    hit_n = [s for s in nice if s in have]
    r = (len(hit_r) / len(req)) if req else 1.0
    n = (len(hit_n) / len(nice)) if nice else r
    return (0.85 * r + 0.15 * n if req else max(n, OPEN_ENTRY_SKILL_FLOOR)), hit_r + hit_n, miss, nice


def _schedule_score(opp: Opportunity, profile: Profile, today: date) -> tuple[float, str, str]:
    if opp.start_date is None:
        f, en, hn = 0.7, "No fixed start date", "कोई निश्चित शुरुआत तिथि नहीं"
    else:
        days = (opp.start_date - today).days
        if days < 0:
            f, en, hn = 0.5, "Already running", "पहले से चल रहा है"
        elif days <= 45:
            f, en, hn = 1.0, f"Starts in {days} days", f"{days} दिन में शुरू"
        elif days <= 120:
            f, en, hn = 0.7, f"Starts in {days} days", f"{days} दिन में शुरू"
        else:
            f, en, hn = 0.4, f"Starts in {days} days, a long wait", f"{days} दिन में शुरू, काफ़ी इंतज़ार"
    if opp.duration_weeks and opp.duration_weeks > 26 and profile.education in ("class10", "class12", "ug_student"):
        f *= 0.8
        en += f"; {opp.duration_weeks} weeks is long next to studies"
        hn += f"; {opp.duration_weeks} सप्ताह पढ़ाई के साथ लंबा है"
    return f, en, hn


def _location_score(opp: Opportunity, profile: Profile) -> tuple[float, str, str]:
    if opp.mode == "remote":
        return 1.0, "Remote: no travel needed", "ऑनलाइन: यात्रा की ज़रूरत नहीं"
    if opp.lat is not None and opp.lon is not None:
        lat, lon = _coords(profile)
        d = haversine_km(lat, lon, opp.lat, opp.lon)
        fit = 1.0 if d <= LOC_FULL_KM else max(0.0, 1 - (d - LOC_FULL_KM) / (LOC_ZERO_KM - LOC_FULL_KM))
        en, hn = f"{d:.0f} km away", f"{d:.0f} किमी दूर"
    else:
        same = bool(profile.district) and profile.district == (opp.district or "")
        fit = 1.0 if same else 0.4
        en, hn = ("In your district", "आपके ज़िले में") if same else ("In another district", "दूसरे ज़िले में")
    if opp.mode == "hybrid":
        fit = 0.5 + 0.5 * fit
        en += " (hybrid)"
        hn += " (हाइब्रिड)"
    return fit, en, hn


def _interest_score(opp: Opportunity, profile: Profile) -> tuple[float, Optional[str]]:
    text = f"{opp.title} {opp.summary}".lower()
    for key in profile.interests:
        if key in opp.interests or any(w.lower() in text for w in youth_mod.INTERESTS.get(key, [])):
            return 1.0, key
    return 0.0, None


def _verified_score(opp: Opportunity, record: VerifiedRecord) -> tuple[float, float]:
    hours = record.hours
    if hours <= 0:
        return 0.0, 0.0
    opp_skills = {canon(s) for s in opp.skills_required + opp.skills_nice}
    shown = {canon(s) for e in record.entries for s in e.skills}
    rel = len(opp_skills & shown) / len(opp_skills) if opp_skills else 0.0
    titles = " ".join(e.title for e in record.entries).lower()
    if rel < 0.6 and any(w.lower() in titles for k in opp.interests for w in youth_mod.INTERESTS.get(k, [])):
        rel = 0.6
    return min(1.0, hours / VERIFIED_HOURS_REF) * (0.4 + 0.6 * min(1.0, rel)), rel


def _lbl(term: str) -> str:
    return SKILLS.get(term, term)


def _score_other(opp: Opportunity, org_name: str, profile: Profile, record: VerifiedRecord, today: date, hi: bool) -> OppMatch:
    have = _person_skills(profile, record)
    s_fit, hits, miss, _nice = _skill_score(opp, have)
    sch, sch_en, sch_hi = _schedule_score(opp, profile, today)
    loc, loc_en, loc_hi = _location_score(opp, profile)
    i_fit, interest = _interest_score(opp, profile)
    v_fit, rel = _verified_score(opp, record)
    scores = {"skills": s_fit, "schedule": sch, "location": loc, "interests": i_fit, "verified": v_fit}
    parts = [MatchPart(key=k, score=round(WEIGHTS[k] * v), weight=WEIGHTS[k]) for k, v in scores.items()]
    reasons: list[str] = []
    if hits:
        names = ", ".join(_lbl(s) for s in hits[:3])
        reasons.append(f"आपके कौशल मेल खाते हैं: {names}" if hi else f"Your skills match: {names}")
    elif not opp.skills_required and not opp.skills_nice:
        reasons.append("कोई विशेष कौशल ज़रूरी नहीं" if hi else "No specific skill is required")
    else:
        reasons.append("अभी आपका कोई कौशल इससे मेल नहीं खाता" if hi else "None of your skills matches yet")
    reasons.append(sch_hi if hi else sch_en)
    reasons.append(loc_hi if hi else loc_en)
    if interest:
        reasons.append(f"आपकी रुचि से मेल: {interest.replace('_', ' ')}" if hi else f"Matches your interest: {interest.replace('_', ' ')}")
    if record.hours > 0:
        reasons.append((f"{_h(record.hours)} सत्यापित घंटे आपके पक्ष में गिने गए" if hi else f"Your {_h(record.hours)} verified hours count in your favour"))
    else:
        reasons.append("अभी कोई सत्यापित घंटे नहीं" if hi else "No verified hours yet")
    improve = None
    if miss:
        w = _lbl(miss[0])
        improve = f"'{w}' जोड़ने से यह मेल बढ़ेगा" if hi else f"Adding '{w}' would raise this match"
    elif record.hours < VERIFIED_HOURS_REF:
        n = math.ceil(max(opp.min_verified_hours, VERIFIED_HOURS_REF) - record.hours)
        improve = (f"{n} और सत्यापित घंटे पूरे करने से यह मेल बढ़ेगा" if hi else f"Complete {n} more verified hours to raise this match")
    return OppMatch(opportunity_id=opp.id, type=opp.type, title=opp.title, org_name=org_name, percent=sum(p.score for p in parts),
                    parts=parts, reasons=reasons, improve=improve)


def _score_drive(opp: Opportunity, org_name: str, profile: Profile, record: VerifiedRecord, hi: bool) -> OppMatch:
    task = _task_for(opp)
    res = youth_mod.recommend(profile_to_youth(profile, record), [task], "hi" if hi else "en", top=1)
    if res.excluded:
        return _lock(opp, org_name, res.excluded[0].reason, res.excluded[0].reason, hi)
    m = res.matches[0]
    parts = [MatchPart(key=k, score=v, weight=youth_mod.WEIGHTS[k]) for k, v in m.parts.items()]
    return OppMatch(opportunity_id=opp.id, type="volunteer_drive", title=opp.title, org_name=org_name, percent=m.percent, parts=parts,
                    reasons=list(m.reasons), improve=m.improve)


def _apply_response_nudge(m: OppMatch, tier: str, hi: bool) -> OppMatch:
    """Organiser response score tie-breaker (rule: responsiveness.py docstring). Open non-drive rows only: red -3, amber -1, else 0.
    Clamped to 0..100, shown as its own breakdown line; the parts and the tuned weights are untouched."""
    n = responsiveness.nudge_for(tier)
    if not n or m.locked:
        return m
    return m.model_copy(update={"percent": max(0, min(100, m.percent + n)), "response_nudge": n, "response_note": responsiveness.nudge_note(tier, hi)})


def match_all(profile: Profile, opportunities: list[Opportunity], record: Optional[VerifiedRecord] = None,
              lang: Literal["en", "hi"] = "en", today: Optional[date] = None, filters: Optional[OppFilters] = None,
              held: Union[Iterable[str], Mapping[str, tuple]] = ()) -> list[OppMatch]:
    """Open matches by percent (highest first), then locked ones (percent 0) after them.
    ``held``: ids on hold (drives after a report, scam-shield postings); they are locked with the hold reason (the caller supplies
    them, so this module stays pure). A plain collection of ids gives the drive reason; a mapping id -> (en, hi, mask_title) gives
    its own reason, and mask_title replaces the posting's title and organisation, so a held scam posting never shows its text."""
    from .config import demo_today
    today = today or demo_today()
    record = record or VerifiedRecord(youth_id=profile.youth_id)
    hi = lang == "hi"
    held_info = dict(held) if isinstance(held, Mapping) else {}
    held = set(held)
    resp: Optional[dict] = None             # organiser response stats, loaded once and only when a non-drive row is scored
    orgs = {o.id: o for o in seed.list_orgs()}     # one lookup per call: seed.get_org rebuilds the drive adapters on every call
    open_: list[OppMatch] = []
    locked: list[OppMatch] = []
    for opp in apply_filters(opportunities, filters):
        org = orgs.get(opp.org_id)
        org_name = org.name if org else opp.org_id
        info = held_info.get(opp.id)
        if opp.id in held:
            why = (info[1] if hi else info[0]) if info else youth_mod.held_reason(lang)
            if info and len(info) > 2 and info[2]:
                from . import scamshield
                locked.append(OppMatch(opportunity_id=opp.id, type=opp.type, title=scamshield.HOLD_TITLE_HI if hi else scamshield.HOLD_TITLE_EN,
                                       org_name="", percent=0, parts=[], reasons=[], improve=None, locked=why))
                continue
        else:
            why = eligibility(opp, profile, record, today, hi)
        if why:
            locked.append(_lock(opp, org_name, why, why, hi))
            continue
        if opp.type == "volunteer_drive":
            m = _score_drive(opp, org_name, profile, record, hi)
        else:
            m = _score_other(opp, org_name, profile, record, today, hi)
            if resp is None:
                resp = responsiveness.all_stats()
            m = _apply_response_nudge(m, (resp.get(opp.org_id) or {}).get("tier", "new"), hi)
        (locked if m.locked else open_).append(m)
    open_.sort(key=lambda m: (-m.percent, m.title))
    locked.sort(key=lambda m: m.title)
    return open_ + locked
