"""Opportunity portal data contract (SevaSetu V3: all-in-one youth opportunity portal, built on UC16).

This file is the CONTRACT shared by every portal module (match, resume, tailor, agent, API) and the frontend. Change it
only through the integration owner. All demo data is SYNTHETIC or labelled SAMPLE data modelled on public programmes.

Volunteering stays the entry point: existing TaskSpec drives are shown as Opportunity(type="volunteer_drive") through an
adapter (see seed.py), so the crew solver, evidence cards and ledger are untouched. A host-confirmed contribution becomes
part of a youth's VerifiedRecord, and some opportunity types need a minimum number of verified hours.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

OppType = Literal["volunteer_drive", "workshop", "program", "internship", "fellowship", "job"]
OPP_TYPES: tuple[str, ...] = ("volunteer_drive", "workshop", "program", "internship", "fellowship", "job")
Education = Literal["none", "class10", "class12", "ug_student", "graduate"]
EDUCATION_ORDER: tuple[str, ...] = ("none", "class10", "class12", "ug_student", "graduate")
Mode = Literal["onsite", "remote", "hybrid"]


class Pay(BaseModel):
    kind: Literal["stipend", "salary", "fee", "free"] = "free"
    amount_min: int = 0                 # rupees
    amount_max: int = 0
    period: Literal["month", "total", "hour", "year"] = "month"


class SourceRef(BaseModel):
    """What a SAMPLE opportunity is modelled on. Shown in the UI as 'sample data modelled on <name>'."""
    name: str
    url: str


class Org(BaseModel):
    id: str
    name: str
    kind: Literal["govt", "ngo", "company", "institute", "college"]
    district: Optional[str] = None
    verified_by: Optional[str] = None   # e.g. "District Youth Office, Kanpur Nagar (demo verification)"; None = not verified
    sample: bool = True
    modelled_on: Optional[SourceRef] = None


class Opportunity(BaseModel):
    id: str
    type: OppType
    org_id: str
    title: str
    summary: str = ""
    district: Optional[str] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    mode: Mode = "onsite"
    skills_required: list[str] = Field(default_factory=list)   # taxonomy skill ids OR free skill terms (lower-case)
    skills_nice: list[str] = Field(default_factory=list)
    interests: list[str] = Field(default_factory=list)          # keys of youth.INTERESTS
    keywords: list[str] = Field(default_factory=list)           # ATS terms an application should cover if true
    min_age: int = 16
    max_age: Optional[int] = None
    education_min: Education = "none"
    domicile_up_required: bool = False
    min_verified_hours: int = 0
    pay: Optional[Pay] = None
    duration_weeks: Optional[int] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    slot: Optional[str] = None                                  # volunteer drives only (taxonomy.SLOTS)
    seats: Optional[int] = None
    seats_taken: int = 0
    deadline: Optional[date] = None
    hazardous: bool = False                                      # never shown to under-18s
    sample: bool = True
    modelled_on: Optional[SourceRef] = None
    posted_at: datetime


class Fact(BaseModel):
    """One true statement from the source resume or the verified record. Tailored lines may only use these."""
    id: str                                                      # "F1", "F2", ... ; verified facts "V1", "V2", ...
    kind: Literal["education", "experience", "project", "skill", "certificate", "language", "achievement", "verified"]
    text: str
    skills: list[str] = Field(default_factory=list)              # lower-case skill terms the fact supports
    numbers: list[str] = Field(default_factory=list)             # numbers as written ("3", "120", "85%")
    orgs: list[str] = Field(default_factory=list)
    dates: list[str] = Field(default_factory=list)
    source_lines: list[int] = Field(default_factory=list)        # 1-based line numbers in Profile.resume_lines; [] for verified
    verified: bool = False                                       # True only for host-confirmed facts
    source: Optional[Literal["voice", "typed"]] = None           # self-reported through "Tell us about yourself" (voice.py); None for resume and verified facts
    quote: Optional[str] = None                                  # the youth's own words a voice/typed fact came from (redacted)


class VerifiedEntry(BaseModel):
    opportunity_id: str
    title: str
    role: Optional[str] = None
    hours: float
    skills: list[str] = Field(default_factory=list)
    confirmed_by: str                                            # "host (demo role)"
    confirmed_at: datetime


class VerifiedRecord(BaseModel):
    youth_id: str
    entries: list[VerifiedEntry] = Field(default_factory=list)

    @property
    def hours(self) -> float:
        return round(sum(e.hours for e in self.entries), 1)


class Profile(BaseModel):
    youth_id: str
    label: str = ""                                              # pseudonym shown to organisers ("Youth 3F2A")
    age: int = Field(ge=10, le=60)
    district: str = ""
    lat: Optional[float] = None
    lon: Optional[float] = None
    education: Education = "none"
    domicile_up: bool = True
    skills: list[str] = Field(default_factory=list)
    interests: list[str] = Field(default_factory=list)
    slots: list[str] = Field(default_factory=list)
    target_roles: list[str] = Field(default_factory=list)
    resume_lines: list[str] = Field(default_factory=list)       # redacted text, one entry per line
    facts: list[Fact] = Field(default_factory=list)
    guardian_consent: Optional[bool] = None                      # required True for under-18 actions


class MatchPart(BaseModel):
    key: str                                                     # skills | schedule | location | interests | verified | availability | distance
    score: int
    weight: int


class OppMatch(BaseModel):
    opportunity_id: str
    type: OppType
    title: str
    org_name: str
    percent: int
    parts: list[MatchPart]
    reasons: list[str]
    improve: Optional[str] = None
    locked: Optional[str] = None                                 # eligibility reason when not open (e.g. needs 12 verified hours)
    response_nudge: int = 0                                      # organiser response score tie-breaker already included in percent (0, -1 or -3)
    response_note: Optional[str] = None                          # the visible breakdown line for it ("Organiser replies slowly: -1")


class Mandate(BaseModel):
    youth_id: str
    types: list[OppType]
    keywords: list[str] = Field(default_factory=list)            # target role words; empty = any
    districts: list[str] = Field(default_factory=list)            # empty = any district
    remote_ok: bool = True
    min_pay: int = 0                                             # monthly rupees for stipend/salary types
    exclude_org_ids: list[str] = Field(default_factory=list)
    max_per_day: int = Field(default=5, ge=1, le=10)
    per_org_days: int = Field(default=7, ge=1, le=30)
    min_match: int = Field(default=60, ge=0, le=100)
    starts_at: datetime
    expires_at: datetime                                         # at most 30 days after starts_at (validated in agent.py)
    active: bool = True
    consent_text: str
    consented_at: datetime


class TailoredLine(BaseModel):
    text: str
    fact_ids: list[str]
    ok: bool = True
    problems: list[str] = Field(default_factory=list)


class TailoredResume(BaseModel):
    id: str
    youth_id: str
    opportunity_id: str
    lines: list[TailoredLine]
    ats_before: float                                            # supported-keyword coverage of the plain source resume, 0..1
    ats_after: float
    keywords_hit: list[str] = Field(default_factory=list)
    keywords_missing: list[str] = Field(default_factory=list)    # keywords the person has no true fact for (never invented)
    gate: Literal["pass", "held"]
    model: str = "rules"                                         # "llm" when the model reworded the lines, else "rules"
    ai_source: Literal["live", "saved", "rules"] = "rules"      # live model call, saved (cached) model answer, or rules only


AgentActionKind = Literal["applied", "enrolled", "opted_in", "queued_for_approval", "skipped", "held_by_truth_gate"]


class AgentAction(BaseModel):
    id: str
    youth_id: str
    at: datetime
    opportunity_id: str
    kind: AgentActionKind
    reason: str
    tailored_resume_id: Optional[str] = None
    application_id: Optional[str] = None
    withdrawn: bool = False
    approved: bool = False                                       # queued_for_approval only: the person approved it with one tap
    approves: Optional[str] = None                               # on the resulting applied/enrolled/opted_in entry: id of the queued action it resolves
