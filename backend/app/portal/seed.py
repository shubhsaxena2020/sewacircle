"""Sample organisations and opportunities (every type except volunteer_drive) plus the drive adapter and the store.

SAMPLE DATA. Every non-drive row is labelled "Sample: ... (modelled on <programme>)" and carries modelled_on {name, url}.
The organisations are neutral invented names, not the bodies they are modelled on. Dates are relative to DEMO_TODAY.

NUMBERS POLICY: a pay, age or duration number belonging to a real programme appears only when it was read from that
programme's OFFICIAL page (VERIFIED_FACTS, with its source URL). Every other row either has pay=None or uses clearly
invented round numbers and says "figures are illustrative, not the programme's" in its summary (ILLUSTRATIVE_NOTE).
The PM Internship Scheme row has no pay and no age band because published sources conflict.

min_verified_hours is an ORGANISER-SET minimum on at most two rows (MIN_HOURS_ROWS), each labelled in its summary.
Everywhere else verified hours only raise the 'verified' part of the match.

The store is in memory (demo). reset() drops organiser postings and restores the seed.
"""
from __future__ import annotations

import threading
from datetime import date, datetime, timedelta
from typing import Optional

from ..taxonomy import SKILLS
from .config import DEMO_TODAY, demo_now
from .models import Opportunity, Org, Pay, SourceRef

ILLUSTRATIVE_NOTE = "Figures are illustrative, not the programme's."
ORGANISER_MIN_NOTE = "Organiser-set minimum: {n} verified volunteer hours."

#: Numbers read from the programme's official page. key = opportunity id.
VERIFIED_FACTS: dict[str, dict] = {
    "opp-fellow-gandhi": {"source": "https://www.gandhifellowship.org", "pay_month": 24500, "duration_months": 23, "max_age": 26},
    "opp-fellow-tfi": {"source": "https://www.teachforindia.org", "pay_month": 30000, "duration_months": 24},
}

SRC = {
    "pm": SourceRef(name="PM Internship Scheme", url="https://pminternship.mca.gov.in"),
    "sidh": SourceRef(name="Skill India Digital Hub", url="https://www.skillindiadigital.gov.in"),
    "nsdc": SourceRef(name="NSDC programmes", url="https://www.nsdcindia.org"),
    "aicte": SourceRef(name="AICTE internship portal", url="https://internship.aicte-india.org"),
    "yfi": SourceRef(name="SBI Youth for India fellowship", url="https://youthforindia.org"),
    "gandhi": SourceRef(name="Gandhi Fellowship", url="https://www.gandhifellowship.org"),
    "tfi": SourceRef(name="Teach For India fellowship", url="https://www.teachforindia.org"),
    "upsdm": SourceRef(name="UP Skill Development Mission", url="https://upsdm.gov.in"),
}

_FALLBACK_CENT = {"Lucknow": (26.843, 80.907), "Kanpur Dehat": (26.437, 79.862), "Varanasi": (25.318, 82.974), "Gorakhpur": (26.760, 83.373)}


def district_coords(district: Optional[str]) -> Optional[tuple[float, float]]:
    if not district:
        return None
    try:
        from ..data import synth
        cent = synth._centroids()
    except Exception:  # pragma: no cover - defensive
        cent = _FALLBACK_CENT
    return cent.get(district) or _FALLBACK_CENT.get(district)


def _d(days: int) -> date:
    return DEMO_TODAY + timedelta(days=days)


def _org(id_: str, name: str, kind: str, district: Optional[str], src: str) -> Org:
    return Org(id=id_, name=name, kind=kind, district=district, sample=True, modelled_on=SRC[src],  # type: ignore[arg-type]
               verified_by=None)


def _seed_orgs() -> list[Org]:
    return [
        _org("org-kdsc", "Kanpur Digital Skills Cell (sample)", "institute", "Kanpur Dehat", "sidh"),
        _org("org-lsmc", "Lucknow Skill Mission Centre (sample)", "govt", "Lucknow", "upsdm"),
        _org("org-vstp", "Varanasi Skills Training Partner (sample)", "institute", "Varanasi", "nsdc"),
        _org("org-gecc", "Gorakhpur Engineering College Cell (sample)", "college", "Gorakhpur", "aicte"),
        _org("org-lihc", "Lucknow Industry Host Consortium (sample)", "company", "Lucknow", "pm"),
        _org("org-rft", "Rural Fellowship Trust (sample)", "ngo", "Kanpur Dehat", "yfi"),
        _org("org-plft", "Public Leadership Fellowship Trust (sample)", "ngo", "Lucknow", "gandhi"),
        _org("org-cft", "Classroom Fellowship Trust (sample)", "ngo", "Varanasi", "tfi"),
        _org("org-odw", "Open Digital Works (sample)", "company", None, "sidh"),
        _org("org-gcht", "Gorakhpur Community Health Trust (sample)", "ngo", "Gorakhpur", "nsdc"),
        _org("org-krt", "Kashi Retail Training Co. (sample)", "company", "Varanasi", "nsdc"),
        Org(id="org-scam-sample", name="Synthetic scam-pattern example (not a real organisation)", kind="company", sample=True),
    ]


def _o(id_: str, type_: str, org_id: str, title: str, summary: str, src: str, district: Optional[str] = None, mode: str = "onsite",
       *, req=(), nice=(), interests=(), kw=(), min_age=18, max_age=None, edu="none", hours=0, pay: Optional[Pay] = None,
       weeks: Optional[int] = None, start: Optional[int] = None, deadline: Optional[int] = None,
       seats: Optional[int] = None, taken: int = 0, hazardous=False, up=False) -> Opportunity:
    c = district_coords(district) if mode != "remote" else None
    sm = summary
    if hours:
        sm += " " + ORGANISER_MIN_NOTE.format(n=hours)
    if id_ not in VERIFIED_FACTS:
        sm += " " + ILLUSTRATIVE_NOTE
    start_d = _d(start) if start is not None else None
    return Opportunity(
        id=id_, type=type_, org_id=org_id, title=f"Sample: {title} (modelled on {SRC[src].name})",  # type: ignore[arg-type]
        summary=f"Sample, modelled on {SRC[src].name}. {sm}", district=district, lat=c[0] if c else None, lon=c[1] if c else None,
        mode=mode, skills_required=list(req), skills_nice=list(nice), interests=list(interests), keywords=list(kw),  # type: ignore[arg-type]
        min_age=min_age, max_age=max_age, education_min=edu, domicile_up_required=up, min_verified_hours=hours,  # type: ignore[arg-type]
        pay=pay, duration_weeks=weeks, start_date=start_d,
        end_date=(start_d + timedelta(weeks=weeks)) if start_d and weeks else None,
        seats=seats, seats_taken=taken, deadline=_d(deadline) if deadline is not None else None, hazardous=hazardous,
        sample=True, modelled_on=SRC[src], posted_at=demo_now() - timedelta(days=5))


def _stip(a: int, b: int = 0, kind="stipend", period="month") -> Pay:
    return Pay(kind=kind, amount_min=a, amount_max=b or a, period=period)  # type: ignore[arg-type]


FREE = Pay(kind="free")


def _seed_opps() -> list[Opportunity]:
    ops: list[Opportunity] = [
        # ---- workshops
        _o("opp-ws-digital", "workshop", "org-kdsc", "Digital basics and UPI safety, 2-day workshop",
           "Phone, internet and safe digital payments for beginners.", "sidh", "Kanpur Dehat", "onsite",
           req=["computer basics"], nice=["hindi"], interests=["education"], kw=["digital literacy", "upi", "internet safety"],
           min_age=16, pay=FREE, weeks=1, start=10, deadline=7, seats=40, taken=12),
        _o("opp-ws-resume", "workshop", "org-odw", "Resume and interview skills, online workshop",
           "Write a one-page resume and practise interview answers.", "sidh", None, "remote",
           nice=["communication"], interests=["education"], kw=["resume", "interview", "communication"],
           min_age=16, pay=FREE, weeks=1, start=6, deadline=5, seats=100, taken=31),
        _o("opp-ws-health", "workshop", "org-gcht", "First aid and community health basics",
           "Hands-on first aid, hygiene and health talks for volunteers.", "nsdc", "Gorakhpur", "onsite",
           nice=["first_aid", "health_education"], interests=["health"], kw=["first aid", "health education", "community health"],
           min_age=16, pay=FREE, weeks=1, start=14, deadline=10, seats=30, taken=9),
        _o("opp-ws-python", "workshop", "org-vstp", "Introduction to Python, weekend workshop",
           "Variables, loops and a small project. Bring a laptop if you can.", "sidh", "Varanasi", "hybrid",
           req=["computer basics"], nice=["python"], interests=["education"], kw=["python", "programming", "problem solving"],
           min_age=16, pay=FREE, weeks=2, start=12, deadline=9, seats=30, taken=30),
        _o("opp-ws-canva", "workshop", "org-odw", "Canva and social media for local causes",
           "Make posters and short posts for a community campaign.", "sidh", None, "remote",
           nice=["canva", "social media"], interests=["education", "environment"], kw=["canva", "social media", "poster design"],
           min_age=16, pay=FREE, weeks=1, start=8, deadline=6, seats=80, taken=22),
        # ---- programmes (upskilling)
        _o("opp-prog-data-entry", "program", "org-vstp", "Data entry operator training, 12 weeks",
           "Typing, spreadsheets and office basics with a practical assessment.", "nsdc", "Varanasi", "onsite",
           req=["typing", "computer basics"], nice=["ms excel"], kw=["data entry", "typing", "ms excel"],
           min_age=16, edu="class10", pay=FREE, weeks=12, start=20, deadline=14, seats=25, taken=10),
        _o("opp-prog-digital-mkt", "program", "org-odw", "Digital marketing foundations, online",
           "Social media, content and search basics through short lessons.", "sidh", None, "remote",
           nice=["canva", "social media", "communication"], interests=["education"], kw=["digital marketing", "seo", "social media"],
           min_age=16, edu="class12", pay=FREE, weeks=8, start=15, deadline=12, seats=200, taken=64),
        _o("opp-prog-chw", "program", "org-gcht", "Community health worker orientation",
           "Orientation on health education, hygiene promotion and referral basics.", "upsdm", "Gorakhpur", "onsite",
           nice=["health_education", "first_aid", "hygiene_promotion"], interests=["health"],
           kw=["community health", "health education", "hygiene"], min_age=18, edu="class10", pay=FREE, weeks=6, start=25,
           deadline=18, seats=20, taken=4),
        _o("opp-prog-english", "program", "org-lsmc", "Spoken English and soft skills",
           "Ten weeks of conversation practice and workplace communication.", "upsdm", "Lucknow", "onsite",
           nice=["english", "communication", "public speaking"], kw=["spoken english", "communication", "soft skills"],
           min_age=16, edu="class10", pay=_stip(1500, kind="fee", period="total"), weeks=10, start=18, deadline=11, seats=35, taken=15),
        _o("opp-prog-retail", "program", "org-krt", "Retail sales associate training",
           "Customer handling, billing and shelf management. Application window has closed.", "nsdc", "Varanasi", "onsite",
           nice=["customer service", "sales"], kw=["retail", "sales", "customer service"], min_age=18, edu="class10", pay=FREE,
           weeks=8, start=5, deadline=-3, seats=30, taken=18),
        # ---- internships
        _o("opp-intern-pm", "internship", "org-lihc", "Industry internship in a host company",
           "Learn on the job with a host company. No pay or age band is shown because published sources conflict.", "pm",
           "Lucknow", "onsite", req=["computer basics"], nice=["communication", "ms excel"], kw=["internship", "office work", "communication"],
           min_age=18, edu="class10", pay=None, weeks=52, start=30, deadline=21, seats=20, taken=6),
        _o("opp-intern-aicte-web", "internship", "org-gecc", "Remote web content internship",
           "Write and edit web pages for a college outreach site.", "aicte", None, "remote",
           req=["html", "css"], nice=["content writing", "javascript"], interests=["education"], kw=["html", "css", "content writing"],
           min_age=18, edu="ug_student", pay=_stip(3000), weeks=8, start=14, deadline=20, seats=10, taken=3),
        _o("opp-intern-data", "internship", "org-kdsc", "Community data internship",
           "Enter, clean and summarise village survey data for a field team.", "aicte", "Kanpur Dehat", "onsite",
           req=["ms excel", "documentation_reporting"], nice=["data entry"], interests=["education"],
           kw=["ms excel", "data collection", "report writing"], min_age=18, edu="class12", hours=8, pay=_stip(4000), weeks=10,
           start=21, deadline=15, seats=6, taken=1),
        _o("opp-intern-testing", "internship", "org-gecc", "Mobile app testing internship",
           "Test a community app and write clear bug reports.", "aicte", None, "remote",
           req=["testing", "python"], nice=["selenium", "documentation"], kw=["manual testing", "bug reports", "python"],
           min_age=18, edu="ug_student", pay=_stip(6000), weeks=12, start=16, deadline=20, seats=5, taken=2),
        _o("opp-intern-survey", "internship", "org-gcht", "Health field survey internship",
           "Household health survey with a trained team, six weeks.", "aicte", "Gorakhpur", "onsite",
           nice=["field survey", "data collection", "health_education"], interests=["health"],
           kw=["field survey", "data collection", "community health"], min_age=18, edu="class12", pay=_stip(3500), weeks=6,
           start=22, deadline=16, seats=8, taken=2),
        # ---- fellowships
        _o("opp-fellow-yfi", "fellowship", "org-rft", "Rural development fellowship",
           "Work with a village team on a livelihood project.", "yfi",
           "Kanpur Dehat", "onsite", req=["community_mobilisation"], nice=["team_leadership", "documentation_reporting"],
           interests=["education", "health"], kw=["rural development", "community mobilisation", "project management"],
           min_age=21, max_age=32, edu="graduate", hours=12, pay=_stip(15000), weeks=52, start=60, deadline=45, seats=10, taken=0),
        _o("opp-fellow-gandhi", "fellowship", "org-plft", "Public leadership fellowship",
           "Verified figures from the programme's official page: Rs 24,500 a month for 23 months, age 26 or under.", "gandhi",
           "Lucknow", "onsite", nice=["team_leadership", "community_mobilisation", "english"], kw=["public leadership", "fellowship", "community"],
           min_age=18, max_age=26, edu="graduate", pay=_stip(24500), weeks=100, start=90, deadline=50, seats=15, taken=0),
        _o("opp-fellow-tfi", "fellowship", "org-cft", "Classroom fellowship",
           "Verified figures from the programme's official page: Rs 30,000 a month for 2 years.", "tfi",
           "Varanasi", "onsite", nice=["teaching_literacy", "english", "team_leadership"], interests=["education"],
           kw=["teaching", "classroom", "fellowship"], min_age=18, edu="graduate", pay=_stip(30000), weeks=104, start=90,
           deadline=40, seats=12, taken=0),
        _o("opp-fellow-civic", "fellowship", "org-lsmc", "Youth civic fellowship, short format",
           "Twelve-week civic project with a district office.", "upsdm", "Lucknow", "hybrid",
           nice=["documentation_reporting", "event_coordination", "hindi"], interests=["education", "environment"],
           kw=["civic project", "event coordination", "documentation"], min_age=18, edu="ug_student", pay=_stip(5000), weeks=12,
           start=35, deadline=28, seats=12, taken=3),
        # ---- jobs
        _o("opp-job-data-entry", "job", "org-lihc", "Data entry executive, entry level",
           "Enter and check records for a small company.", "nsdc", "Lucknow", "onsite",
           req=["typing", "ms excel"], nice=["data entry"], kw=["data entry", "ms excel", "typing"], min_age=18, edu="class12",
           pay=_stip(12000, 15000, "salary"), start=12, deadline=14, seats=3, taken=0),
        _o("opp-job-support", "job", "org-odw", "Customer support associate, Hindi and English, remote",
           "Answer customer chats and calls for an online service.", "nsdc", None, "remote",
           req=["communication"], nice=["hindi", "english", "customer service"], kw=["customer support", "communication", "hindi"],
           min_age=18, edu="class12", pay=_stip(14000, 18000, "salary"), start=10, deadline=12, seats=5, taken=1),
        _o("opp-job-warehouse", "job", "org-krt", "Warehouse helper, loading and dispatch",
           "Lifting and loading goods. Physically demanding and hazardous: adults only.", "nsdc", "Kanpur Dehat", "onsite",
           nice=["driving", "logistics"], kw=["warehouse", "loading", "dispatch"], min_age=18, pay=_stip(11000, 13000, "salary"),
           start=8, deadline=10, seats=4, taken=0, hazardous=True),
        _o("opp-job-field-coord", "job", "org-gcht", "Field coordinator, community health",
           "Coordinate village health camps and keep the records.", "nsdc", "Gorakhpur", "onsite",
           req=["community_mobilisation", "documentation_reporting"], nice=["health_education", "first_aid"], interests=["health"],
           kw=["community mobilisation", "field work", "report writing"], min_age=18, edu="graduate",
           pay=_stip(16000, 20000, "salary"), start=20, deadline=18, seats=2, taken=0),
        _o("opp-job-designer", "job", "org-odw", "Junior graphic designer, part-time, remote",
           "Posters and social posts for small local businesses.", "sidh", None, "remote",
           req=["canva"], nice=["photoshop", "social media"], interests=["education"], kw=["canva", "poster design", "social media"],
           min_age=16, edu="class12", pay=_stip(8000, 12000, "salary"), start=9, deadline=11, seats=2, taken=0),
    ]
    return ops + _scam_samples()


def _scam_samples() -> list[Opportunity]:
    """Two SYNTHETIC postings that copy the classic scam patterns, so the scam shield has something to hold at load.
    Not real organisations, not real numbers (90000 00000 is not a working number). Both are held by scamshield.scan."""
    note = "SYNTHETIC EXAMPLE of a scam pattern, written for the SevaSetu scam-shield demo. Not a real posting."
    return [
        Opportunity(id="opp-scam-sample-1", type="internship", org_id="org-scam-sample",
                    title="Work-from-home data entry internship, Rs 60,000/month",
                    summary=f"Earn Rs 60,000 per month typing at home. Rs 499 registration fee to confirm your seat. "
                            f"WhatsApp 90000 00000 only. {note}",
                    mode="remote", keywords=["data entry", "work from home"], min_age=18, pay=_stip(60000), weeks=12,
                    seats=50, sample=True, posted_at=demo_now() - timedelta(days=1)),
        Opportunity(id="opp-scam-sample-2", type="job", org_id="org-scam-sample",
                    title="Online form filling job, earn Rs 2,000 per day",
                    summary=f"Earn Rs 2000 per day from home, no experience needed. Pay a refundable security deposit of Rs 1,000 today. "
                            f"Offer valid for 24 hours, limited seats. Contact only on WhatsApp 90000 00000. {note}",
                    mode="remote", keywords=["form filling"], min_age=18, pay=None,
                    seats=30, sample=True, posted_at=demo_now() - timedelta(days=1)),
    ]


# ---------------------------------------------------------------- volunteer drive adapter

DRIVE_TASKS: dict[str, "object"] = {}     # opportunity id (= task id) -> TaskSpec, so match.py can reuse youth.py exactly

_WEEKDAY = {"mon": 0, "tue": 1, "wed": 2, "thu": 3, "fri": 4, "sat": 5, "sun": 6}


def _next_slot_date(slot: str, today: date) -> date:
    wd = _WEEKDAY.get(slot.split("_")[0], 5)
    return today + timedelta(days=(wd - today.weekday()) % 7 or 7)


def _org_id_for(district: str) -> str:
    return "org-dyo-" + district.lower().replace(" ", "-")


def drives_as_opportunities(tasks=None) -> tuple[list[Org], list[Opportunity]]:
    """Existing TaskSpec drives as Opportunity(type='volunteer_drive'), plus one District Youth Office org per district.

    ``tasks`` defaults to the app's task list (main.tasks()). The id equals the task id.
    """
    from .. import youth as youth_mod
    if tasks is None:
        from .. import main
        tasks = main.tasks()
    orgs: dict[str, Org] = {}
    opps: list[Opportunity] = []
    for t in tasks:
        oid = _org_id_for(t.district)
        orgs.setdefault(oid, Org(id=oid, name=f"District Youth Office {t.district} (demo)", kind="govt", district=t.district,
                                 verified_by=f"District Youth Office, {t.district} (demo verification)", sample=True))
        text = f"{t.title} {t.brief_text}".lower()
        interests = [k for k, words in youth_mod.INTERESTS.items() if any(w.lower() in text for w in words)]
        skills = sorted({s for r in t.roles for s in r.required_skills})
        DRIVE_TASKS[t.id] = t
        start = _next_slot_date(t.slot, DEMO_TODAY)
        opps.append(Opportunity(
            id=t.id, type="volunteer_drive", org_id=oid, title=t.title, summary=t.brief_text, district=t.district, lat=t.lat, lon=t.lon,
            mode="onsite", skills_required=skills, interests=interests, keywords=[t.title.lower(), t.block.lower()],
            min_age=16 if t.allow_minors else 18, pay=Pay(kind="free"), duration_weeks=None, start_date=start, end_date=start, slot=t.slot,
            seats=t.team_size, seats_taken=0, sample=True, posted_at=demo_now() - timedelta(days=7)))
    return list(orgs.values()), opps


# ---------------------------------------------------------------- store

_LOCK = threading.RLock()
_ORGS: dict[str, Org] = {}
_OPPS: dict[str, Opportunity] = {}
_POSTED: list[str] = []
_loaded = False
_POST_CAP = 500


def _load() -> None:
    global _loaded
    if _loaded:
        return
    for o in _seed_orgs():
        _ORGS[o.id] = o
    for p in _seed_opps():
        _OPPS[p.id] = p
    _loaded = True


def reset() -> None:
    """Drop organiser postings and restore the seed. Drives are rebuilt on demand."""
    global _loaded
    with _LOCK:
        _ORGS.clear()
        _OPPS.clear()
        _POSTED.clear()
        DRIVE_TASKS.clear()
        _loaded = False


def _drives() -> tuple[list[Org], list[Opportunity]]:
    try:
        return drives_as_opportunities()
    except Exception:  # pragma: no cover - app tasks unavailable
        return [], []


def list_orgs() -> list[Org]:
    with _LOCK:
        _load()
        d_orgs, _ = _drives()
        return list(_ORGS.values()) + [o for o in d_orgs if o.id not in _ORGS]


def get_org(org_id: str) -> Optional[Org]:
    return next((o for o in list_orgs() if o.id == org_id), None)


def list_opportunities() -> list[Opportunity]:
    """Drives first (adapter), then seed rows, then organiser postings."""
    with _LOCK:
        _load()
        _, drives = _drives()
        return drives + list(_OPPS.values())


def get_opportunity(opp_id: str) -> Optional[Opportunity]:
    return next((o for o in list_opportunities() if o.id == opp_id), None)


def add_opportunity(opp: Opportunity, org: Optional[Org] = None) -> Opportunity:
    """Organiser posting. Raises ValueError on a duplicate id, unknown org or when the posting cap is reached."""
    with _LOCK:
        _load()
        if opp.id in _OPPS or opp.id in DRIVE_TASKS or get_opportunity(opp.id):
            raise ValueError(f"opportunity id {opp.id!r} already exists")
        if len(_POSTED) >= _POST_CAP:
            raise ValueError("posting limit reached for this demo")
        if org is not None:
            _ORGS.setdefault(org.id, org)
        if get_org(opp.org_id) is None:
            raise ValueError(f"unknown organisation {opp.org_id!r}")
        _OPPS[opp.id] = opp
        _POSTED.append(opp.id)
        return opp


def stored_opportunities() -> list[Opportunity]:
    """Seed rows and organiser postings (no drive adapter rows). The scam shield scans these."""
    with _LOCK:
        _load()
        return list(_OPPS.values())


def next_posted_id() -> str:
    with _LOCK:
        return f"opp-posted-{len(_POSTED) + 1:03d}"


__all__ = ["VERIFIED_FACTS", "ILLUSTRATIVE_NOTE", "drives_as_opportunities", "list_opportunities", "get_opportunity",
           "add_opportunity", "list_orgs", "get_org", "reset", "district_coords", "SKILLS"]
