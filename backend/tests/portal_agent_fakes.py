"""Fakes for the portal agent tests: profiles, opportunities, a fake world with PortalDeps. Built only from portal.models."""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Optional

from app.portal.agent import PortalDeps
from app.portal.models import (Fact, Mandate, Opportunity, OppMatch, Pay, Profile, VerifiedEntry, VerifiedRecord)

NOW = datetime(2026, 12, 6, 2, 0)
POSTED = datetime(2026, 12, 1, 9, 0)


def F(id, kind, text, skills=(), numbers=(), orgs=(), dates=(), verified=False):
    return Fact(id=id, kind=kind, text=text, skills=list(skills), numbers=list(numbers), orgs=list(orgs), dates=list(dates),
                source_lines=[] if verified else [int(id[1:])], verified=verified)


def _profile(youth_id, label, age, skills, facts, roles=(), consent=None):
    return Profile(youth_id=youth_id, label=label, age=age, district="Kanpur Nagar", education="ug_student", skills=list(skills),
                   target_roles=list(roles), facts=facts, resume_lines=[f.text for f in facts], guardian_consent=consent)


def profile_a() -> Profile:
    facts = [
        F("F1", "experience", "Built a school website using HTML and CSS for Kanpur Public School in 2024", ["html", "css"], [], ["Kanpur Public School"], ["2024"]),
        F("F2", "project", "Analysed 120 survey responses using Excel and SQL", ["excel", "sql", "data analysis"], ["120"]),
        F("F3", "skill", "Python scripting for data cleaning", ["python"]),
        F("F4", "education", "B.Sc Computer Science at Kanpur University, 2025", [], [], ["Kanpur University"], ["2025"]),
        F("F5", "achievement", "Won district quiz 2023 and scored 85%", [], ["85%"], [], ["2023"]),
        F("F6", "experience", "Managed social media pages for a local NGO and wrote weekly posts", ["social media", "content writing"]),
    ]
    return _profile("yA", "Youth 3F2A", 21, ["python", "html", "css", "sql", "excel"], facts, ["web developer"])


def profile_b() -> Profile:
    facts = [
        F("F1", "experience", "Maintained daily cash book and vouchers in Tally for Gupta General Store", ["tally", "bookkeeping", "accounting"], [], ["Gupta General Store"]),
        F("F2", "project", "Prepared monthly GST invoice summaries in Excel for 40 customers", ["gst", "excel"], ["40"]),
        F("F3", "education", "B.Com second year at Christ Church College, 2026", [], [], ["Christ Church College"], ["2026"]),
        F("F4", "skill", "Fluent in Hindi and English with clear communication", ["hindi", "english", "communication"]),
        F("F5", "experience", "Helped customers at a family shop and handled billing", ["customer service"]),
    ]
    return _profile("yB", "Youth 7C11", 20, ["tally", "excel", "gst", "communication", "hindi", "english"], facts, ["accounts assistant"])


def profile_c(consent: Optional[bool] = True) -> Profile:
    facts = [
        F("F1", "experience", "Helped younger students with maths homework every week", ["teaching", "communication"]),
        F("F2", "skill", "Designed posters in Canva for the school science fair 2025", ["canva"], [], [], ["2025"]),
        F("F3", "education", "Class 11 student at Government Inter College", [], [], ["Government Inter College"]),
        F("F4", "skill", "Speaks Hindi and English", ["hindi", "english"]),
    ]
    return _profile("yC", "Youth 9D40", 16, ["canva", "hindi", "english", "teaching"], facts, ["teaching assistant"], consent)


def record_with(youth_id: str, *entries: tuple[str, str, float, list[str]]) -> VerifiedRecord:
    return VerifiedRecord(youth_id=youth_id, entries=[
        VerifiedEntry(opportunity_id=f"d{i}", title=t, role=r, hours=h, skills=s, confirmed_by="host (demo role)",
                      confirmed_at=datetime(2026, 11, 20 + i, 10, 0)) for i, (t, r, h, s) in enumerate(entries)])


def opp(id, type, title, org="o1", skills=(), nice=(), keywords=(), pay=None, district="Kanpur Nagar", mode="onsite", **kw) -> Opportunity:
    return Opportunity(id=id, type=type, org_id=org, title=title, summary=kw.pop("summary", title), district=district, mode=mode,
                       skills_required=list(skills), skills_nice=list(nice), keywords=list(keywords), pay=pay, posted_at=kw.pop("posted_at", POSTED), **kw)


STIPEND = Pay(kind="stipend", amount_min=6000, amount_max=8000, period="month")


def opportunities() -> list[Opportunity]:
    return [
        opp("i1", "internship", "Web Development Intern", "o1", ["html", "css"], ["javascript"], ["html", "css", "website"], STIPEND),
        opp("i2", "internship", "Data Analysis Intern", "o2", ["excel", "sql"], ["python"], ["excel", "sql", "data analysis", "reporting"], STIPEND),
        opp("i3", "internship", "Social Media Intern", "o3", ["social media"], ["canva"], ["social media", "content writing", "canva"], STIPEND),
        opp("j1", "job", "Accounts Assistant", "o4", ["tally", "gst"], ["excel"], ["tally", "gst", "bookkeeping"], Pay(kind="salary", amount_min=12000, amount_max=15000)),
        opp("j2", "job", "Customer Support Executive", "o5", ["communication", "hindi"], ["english"], ["customer support", "communication", "hindi"], Pay(kind="salary", amount_min=11000, amount_max=14000)),
        opp("j3", "job", "Python Data Cleaner", "o6", ["python"], ["excel"], ["python", "data analysis", "excel"], Pay(kind="salary", amount_min=14000, amount_max=18000)),
        opp("f1", "fellowship", "Youth Teaching Fellowship", "o7", ["teaching", "communication"], [], ["teaching", "communication", "english"], Pay(kind="stipend", amount_min=10000, amount_max=10000)),
        opp("w1", "workshop", "Excel and SQL Basics Workshop", "o8", ["excel"], ["sql"], ["excel", "sql"], Pay(kind="free")),
        opp("p1", "program", "Digital Marketing Programme", "o9", ["social media"], ["seo"], ["digital marketing", "seo", "social media"], Pay(kind="free")),
        opp("d1", "volunteer_drive", "Yamuna Cleanup Drive", "o10", ["teamwork"], [], ["community", "teamwork"], None, slot="sat_morning"),
        opp("i4", "internship", "Design Intern", "o11", ["canva", "photoshop"], [], ["canva", "photoshop", "poster"], STIPEND),
        opp("w2", "workshop", "Spoken English and Communication Workshop", "o12", ["communication"], ["english"], ["communication", "english"], Pay(kind="free")),
    ]


class World:
    """Fake portal: holds profiles/opps/records, a simple match, and logs submissions. `grants[opp_id]` adds a verified
    entry when that opportunity is submitted (stands in for the host confirming the work before the next cycle)."""

    def __init__(self, profiles, opps, records=None, grants=None, skill_lock_types=()):
        self.profiles = {p.youth_id: p for p in profiles}
        self.opps = list(opps)
        self.records = records or {p.youth_id: VerifiedRecord(youth_id=p.youth_id) for p in profiles}
        self.grants = grants or {}
        self.skill_lock_types = set(skill_lock_types)
        self.submitted: list[tuple] = []
        self.withdrawn: list[str] = []
        self.match_calls = 0

    def match(self, profile, opps, record, lang, today: date):
        self.match_calls += 1
        out = []
        have = {s.lower() for s in profile.skills} | {s.lower() for e in record.entries for s in e.skills}
        for o in opps:
            req = [s.lower() for s in o.skills_required]
            frac = (sum(1 for s in req if s in have) / len(req)) if req else 1.0
            locked = None
            if o.min_verified_hours > record.hours:
                locked = f"needs {o.min_verified_hours} verified hours (you have {record.hours:g})"
            elif o.type in self.skill_lock_types and frac < 1:
                locked = "missing required skill: " + ", ".join(s for s in req if s not in have)
            out.append(OppMatch(opportunity_id=o.id, type=o.type, title=o.title, org_name=self.org_name(o.org_id),
                                percent=int(50 + 45 * frac), parts=[], reasons=[], locked=locked))
        return out

    def org_name(self, oid):
        return f"Org {oid}"

    def submit(self, youth_id, opportunity_id, tailored_id, kind):
        self.submitted.append((youth_id, opportunity_id, tailored_id, kind))
        if opportunity_id in self.grants:
            title, role, hours, skills = self.grants[opportunity_id]
            rec = self.records[youth_id]
            rec.entries.append(VerifiedEntry(opportunity_id=opportunity_id, title=title, role=role, hours=hours, skills=skills,
                                             confirmed_by="host (demo role)", confirmed_at=NOW))
        return f"app-{len(self.submitted)}"

    def deps(self) -> PortalDeps:
        return PortalDeps(list_opportunities=lambda: list(self.opps), get_profile=lambda y: self.profiles[y],
                          get_record=lambda y: self.records[y], match=self.match, submit=self.submit,
                          withdraw=lambda a: self.withdrawn.append(a), org_name=self.org_name)


def mandate(youth_id="yA", **kw) -> Mandate:
    base = dict(youth_id=youth_id, types=["internship", "job", "workshop", "program", "fellowship", "volunteer_drive"],
                starts_at=NOW - timedelta(hours=2), expires_at=NOW + timedelta(days=14), consent_text="I let my agent apply for me.",
                consented_at=NOW - timedelta(hours=2), min_match=60)
    base.update(kw)
    return Mandate(**base)
