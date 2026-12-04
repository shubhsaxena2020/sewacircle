"""Scam shield: a deterministic (regex, no LLM) detector for the classic Indian job/internship scam postings, plus the hold set.

``scan`` reads a posting's title, summary, keywords and pay and returns
``{"flagged": bool, "score": int, "signals": [{"code", "evidence", "en", "hi"}]}``. A hold is a pause for a human to look,
not a verdict: an organiser can release it from the Reports page with a written resolution (see ``trust.release_drive``).

Signals and weights (score is capped at 100; a posting is flagged at ``FLAG_AT`` = 40 or more):

* ``fee``          60  asks the applicant for money: registration/security/refundable/processing/training/kit charges, "pay Rs N to
                       confirm", "buy the kit/ID card/uniform ... for Rs N", an amount called refundable, "deposit of Rs N",
                       Hindi and Hinglish variants, or ``pay.kind == "fee"`` on an internship, job or fellowship.
* ``too_good``     40  pay far above the norm. Thresholds come from the demo seed (2026-12): internship stipends run Rs 3,000 to
                       6,000 a month and fellowships Rs 5,000 to 30,000, jobs Rs 12,000 to 20,000. Flag an internship above
                       ``INTERNSHIP_MAX_MONTH`` (Rs 50,000, over 8x the seed maximum), a fellowship above ``FELLOWSHIP_MAX_MONTH``
                       (Rs 100,000, over 3x), a job open below graduate level above ``JOB_MAX_MONTH`` (Rs 50,000, over 2.5x), any pay above
                       ``HOUR_MAX`` (Rs 1,000) an hour, or "earn Rs N per day/week" of at least ``EARN_PER_DAY`` (Rs 1,000 a day).
* ``whatsapp_only`` 25  the only contact is WhatsApp/Telegram or a personal number (no email, website or portal named).
* ``urgency_pressure`` 20  "pay today", "offer valid for 24 hours", "limited seats, pay to confirm".

Negation: a fee phrase is ignored when "no", "free", "nil", "without", "bina", "मुफ्त" ... sits next to it in the same clause
("no registration fee", "registration is free", "free of cost"). Clauses end at . ; ! ? newline, " but ", " however ".
"""
from __future__ import annotations

import copy
import re
import threading
from functools import lru_cache
from typing import Any, Optional

FLAG_AT = 40
WEIGHTS = {"fee": 60, "too_good": 40, "whatsapp_only": 25, "urgency_pressure": 20}
INTERNSHIP_MAX_MONTH = 50_000
FELLOWSHIP_MAX_MONTH = 100_000
JOB_MAX_MONTH = 50_000
HOUR_MAX = 1_000
EARN_PER_DAY = 1_000

EXPLAIN = {
    "fee": ("It asks the applicant for money.", "इसमें आवेदक से पैसे माँगे गए हैं।"),
    "too_good": ("The pay is far above what this kind of opportunity pays.", "वेतन इस तरह के अवसर के सामान्य वेतन से बहुत ज़्यादा है।"),
    "whatsapp_only": ("The only contact is WhatsApp or a personal number.", "संपर्क सिर्फ़ WhatsApp या निजी नंबर है।"),
    "urgency_pressure": ("It pressures people to pay or decide at once.", "यह तुरंत पैसे देने या फ़ैसला लेने का दबाव डालता है।"),
}

#: Shown to youth in place of the posting. Never the posting text.
HOLD_REASON_EN = "On hold: SevaSetu is checking this posting. Never pay anyone to apply."
HOLD_REASON_HI = "रोक पर: SevaSetu इस पोस्टिंग की जाँच कर रहा है। आवेदन के लिए किसी को पैसे न दें।"
HOLD_TITLE_EN = "Posting on hold for review"
HOLD_TITLE_HI = "जाँच के लिए रोकी गई पोस्टिंग"

_LATIN_NEG = re.compile(r"\b(no|nil|zero|without|never|not|free|bina|nahi|nahin|koi nahi|waived|exempt)\b")
_DEV_NEG = ("मुफ्त", "मुफ़्त", "निःशुल्क", "नि:शुल्क", "बिना", "नहीं", "कोई शुल्क नहीं", "फ्री")
_CLAUSE = re.compile(r"[.;!?\n]| but | however | except ")
_NEG_WINDOW = 30

_FEE_WORDS = (r"(?:fee|fees|charge|charges|amount|money|payment)")
_FEE_PATTERNS = [
    re.compile(rf"\bregistration\s+{_FEE_WORDS}\b"),
    re.compile(r"\b(?:security|refundable|caution)\s+(?:deposit|money|amount)\b"),
    re.compile(rf"\b(?:processing|joining|kit|id\s*card|uniform|verification|document|laptop|booking|activation)\s+{_FEE_WORDS}\b"),
    re.compile(rf"\b(?:training|admission|application|enrol+ment|certificate|course)\s+{_FEE_WORDS}\b"),   # index 3: a disclosed fee is normal for a paid programme
    re.compile(r"\bpay\b[^.!?\n]{0,15}?\bto\s+(?:confirm|book|reserve|secure|activate)\b"),
    re.compile(r"\b(?:pay|deposit|send|transfer|submit)\b[^.!?\n]{0,25}?\d[\d]*[^.!?\n]{0,25}?\b"
               r"(?:to\s+(?:confirm|book|reserve|join|activate|secure|get|register)|for\s+(?:registration|confirmation|verification|kit|id\s*card))"),
    re.compile(r"\b(?:panjikaran|registration|pariksha|prashikshan|training|kit)\s+(?:shulk|shulka|fees?|fee)\b"),
    re.compile(r"\b(?:jama|jamaa|suraksha|security)\s+(?:rashi|raashi|raasi)\b"),
    re.compile(r"\b(?:fees?|shulk)\s+(?:jama|bhejna|bhejein|dena|deni|dein)\b"),
    # index 9: "must buy the training kit and ID card for Rs 2,500" (pay-for-the-kit scam; blind set 1 miss b09, 5 Dec)
    re.compile(r"\b(?:buy|purchase|pay\s+for|take|collect)\b[^.!?\n]{0,40}?\b(?:kit|id\s*card|uniform|training\s+material|study\s+material|"
               r"starter\s+pack|laptop|tablet|sim\s*card)s?\b[^.!?\n]{0,40}?(?:\brs\s*\d|\d+\s*(?:rs|rupees?|rupaye)\b)"),
    # index 10: an amount described as refundable ("Rs 2,500, fully refundable after joining"); skipped for programmes/workshops
    re.compile(r"\brs\s*\d+[^.!?\n]{0,40}?\b(?:fully\s+|100%\s+)?refundable\b|\brefundable\b[^.!?\n]{0,40}?\brs\s*\d"),
    # index 11: "deposit of Rs 1000", "security amount Rs 500", "token money Rs 200"
    re.compile(r"\b(?:deposit|security\s+amount|token\s+(?:money|amount))\s+(?:of\s+)?rs\s*\d"),
]
_FEE_DEV = ("पंजीकरण शुल्क", "पंजीकरण फीस", "रजिस्ट्रेशन फीस", "रजिस्ट्रेशन शुल्क", "रजिस्ट्रेशन चार्ज", "जमा राशि", "सिक्योरिटी डिपॉज़िट",
            "सिक्योरिटी डिपॉजिट", "प्रशिक्षण शुल्क", "ट्रेनिंग फीस", "किट शुल्क", "किट चार्ज", "प्रोसेसिंग फीस")

_PHONE = re.compile(r"(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)")
_CHAT = re.compile(r"\b(?:whats\s?app|telegram|wa\.me)\b")
_CHAT_ONLY = re.compile(r"\b(?:contact|apply|message|msg|reach|register|send\s+(?:your\s+)?(?:cv|resume)|dm|call)\b[^.!?\n]{0,30}?"
                        r"\b(?:only\s+)?(?:on|via|through|at|to)\s+(?:our\s+)?(?:whats\s?app|telegram)\b|\bonly\s+(?:on\s+)?(?:whats\s?app|telegram)\b|"
                        r"\b(?:whats\s?app|telegram)\s+(?:only|number|no\.?)\b")
_OFFICIAL = re.compile(r"@[\w.-]+\.\w+|https?://|www\.|\.(?:com|in|org|gov)\b|\bportal\b|\bwebsite\b|\bemail\b|\be-mail\b|\boffice\b|\bhelpdesk\b")

_URGENCY = [
    re.compile(r"\bpay\s+(?:today|now|immediately|asap|within\s+\d+\s*(?:hours?|hrs?|minutes?|mins?))\b"),
    re.compile(r"\boffer\s+(?:is\s+)?valid\s+(?:only\s+)?(?:for|till|until|upto|up to)\s+(?:the\s+next\s+)?(?:today|\d+\s*(?:hours?|hrs?|minutes?|mins?))"),
    re.compile(r"\b(?:limited|only\s+\d+|last\s+few|few)\s+seats?\b[^.!?\n]{0,40}?\b(?:pay|deposit|fee|confirm|book|transfer)\b"),
    re.compile(r"\b(?:pay|deposit|fee|transfer)\b[^.!?\n]{0,40}?\b(?:limited|only\s+\d+|last\s+few|few)\s+seats?\b"),
    re.compile(r"\baaj\s+hi\s+(?:pay|jama|payment|bhej)"),
]
_URGENCY_DEV = ("आज ही जमा", "आज ही भुगतान", "आज ही पैसे")

_MONEY = r"(?:rs\.?|inr|rupees?)\s*(\d+(?:\.\d+)?)\s*(k|lakh|lakhs)?"
_EARN = re.compile(rf"\bearn\w*\s+(?:up\s*to\s+|upto\s+|upwards?\s+of\s+|around\s+)?{_MONEY}\s*(?:/-)?\s*(?:/|per\s+|a\s+|each\s+|every\s+)?(day|daily|week|weekly)\b")
_MONTHLY_TEXT = re.compile(rf"{_MONEY}\s*(?:/-)?\s*(?:/|per\s+|a\s+)?(?:month|monthly|mth|pm)\b")


def _norm(text: str) -> str:
    t = text.lower().replace("₹", " rs ").replace("rs.", "rs ")
    t = re.sub(r"(?<=\d),(?=\d{2,3}\b)", "", t)          # 60,000 -> 60000
    return re.sub(r"[ \t]+", " ", t)


def _amount(num: str, unit: Optional[str]) -> int:
    v = float(num)
    return int(v * 1000) if unit == "k" else int(v * 100_000) if unit and unit.startswith("lakh") else int(v)


def _negated(text: str, start: int, end: int) -> bool:
    """True when "no/free/nil..." sits within the same clause, within _NEG_WINDOW characters of the phrase."""
    cl_start = max((m.end() for m in _CLAUSE.finditer(text, 0, start)), default=0)
    nxt = _CLAUSE.search(text, end)
    cl_end = nxt.start() if nxt else len(text)
    before = text[max(cl_start, start - _NEG_WINDOW):start]
    after = text[end:min(cl_end, end + _NEG_WINDOW)]
    around = before + " " + after
    return bool(_LATIN_NEG.search(around)) or any(w in around for w in _DEV_NEG)


_PAID_PROGRAMME_OK = {3, 10}   # _FEE_PATTERNS indices skipped for programmes and workshops (they may disclose a course fee or refund policy)


def _find_fee(text: str, typ: str = "") -> Optional[str]:
    for n, pat in enumerate(_FEE_PATTERNS):
        if n in _PAID_PROGRAMME_OK and typ in ("program", "workshop", "volunteer_drive"):
            continue
        for m in pat.finditer(text):
            if not _negated(text, m.start(), m.end()):
                return m.group(0).strip()
    for w in _FEE_DEV:
        i = text.find(w)
        while i != -1:
            if not _negated(text, i, i + len(w)):
                return w
            i = text.find(w, i + 1)
    return None


def _monthly(pay: Optional[tuple], weeks: Optional[int]) -> int:
    if not pay or pay[0] in ("free", "fee"):
        return 0
    amt = pay[2] or pay[1]
    per = pay[3]
    if per == "month":
        return amt
    if per == "year":
        return amt // 12
    if per == "hour":
        return amt * 160
    return amt // max(1, (weeks or 4) // 4)


def _too_good(text: str, typ: str, pay: Optional[tuple], weeks: Optional[int], edu: str) -> Optional[str]:
    if pay and pay[0] in ("stipend", "salary"):
        if pay[3] == "hour" and (pay[2] or pay[1]) > HOUR_MAX:
            return f"pay Rs {pay[2] or pay[1]} an hour"
        m = _monthly(pay, weeks)
        cap = {"internship": INTERNSHIP_MAX_MONTH, "fellowship": FELLOWSHIP_MAX_MONTH}.get(
            typ, JOB_MAX_MONTH if typ == "job" and edu != "graduate" else None)
        if cap and m > cap:
            return f"pay Rs {m} a month"
    for m in _EARN.finditer(text):
        amt = _amount(m.group(1), m.group(2))
        per_day = amt if m.group(3) in ("day", "daily") else amt / 7
        if per_day >= EARN_PER_DAY:
            return m.group(0).strip()
    cap = {"internship": INTERNSHIP_MAX_MONTH, "fellowship": FELLOWSHIP_MAX_MONTH, "job": JOB_MAX_MONTH if edu != "graduate" else None}.get(typ)
    if cap:
        for m in _MONTHLY_TEXT.finditer(text):
            if _amount(m.group(1), m.group(2)) > cap:
                return m.group(0).strip()
    return None


def _whatsapp_only(text: str) -> Optional[str]:
    if _OFFICIAL.search(text):
        return None
    m = _CHAT_ONLY.search(text)
    if m:
        return m.group(0).strip()
    if _CHAT.search(text):
        p = _PHONE.search(text)
        if p:
            return "WhatsApp and phone number " + p.group(0).strip()
    return None


def _urgency(text: str) -> Optional[str]:
    for pat in _URGENCY:
        m = pat.search(text)
        if m:
            return m.group(0).strip()
    for w in _URGENCY_DEV:
        if w in text:
            return w
    return None


@lru_cache(maxsize=1024)
def _scan(typ: str, title: str, summary: str, keywords: tuple, pay: Optional[tuple], weeks: Optional[int], edu: str) -> dict[str, Any]:
    text = _norm(" . ".join([title, summary, " . ".join(keywords)]))
    found: dict[str, str] = {}
    fee = _find_fee(text, typ)
    if fee:
        found["fee"] = fee
    elif pay and pay[0] == "fee" and typ in ("internship", "job", "fellowship"):
        found["fee"] = "pay field says the applicant pays a fee"
    tg = _too_good(text, typ, pay, weeks, edu)
    if tg:
        found["too_good"] = tg
    wa = _whatsapp_only(text)
    if wa:
        found["whatsapp_only"] = wa
    ug = _urgency(text)
    if ug:
        found["urgency_pressure"] = ug
    signals = [{"code": c, "evidence": e[:120], "en": EXPLAIN[c][0], "hi": EXPLAIN[c][1]} for c, e in found.items()]
    score = min(100, sum(WEIGHTS[c] for c in found))
    return {"flagged": score >= FLAG_AT, "score": score, "signals": signals}


def scan(opp: Any) -> dict[str, Any]:
    """Scan an Opportunity (or anything with the same attributes). Deterministic; no network, no model."""
    p = getattr(opp, "pay", None)
    pay = (p.kind, p.amount_min, p.amount_max, p.period) if p else None
    return copy.deepcopy(_scan(opp.type, opp.title or "", opp.summary or "", tuple(opp.keywords or ()), pay,
                               getattr(opp, "duration_weeks", None), getattr(opp, "education_min", "none")))


# ---------------------------------------------------------------- hold set (derived, so there is one source of truth)

_LOCK = threading.RLock()
_released: set[str] = set()


def reset() -> None:
    with _LOCK:
        _released.clear()


def _flagged() -> dict[str, dict[str, Any]]:
    from . import seed
    out = {}
    for o in seed.stored_opportunities():
        r = scan(o)
        if r["flagged"]:
            out[o.id] = r
    return out


def held_signals() -> dict[str, dict[str, Any]]:
    """Opportunity id -> scan result for every stored posting that is flagged and not yet released."""
    with _LOCK:
        return {i: r for i, r in _flagged().items() if i not in _released}


def held_ids() -> set[str]:
    return set(held_signals())


def release(opp_id: str) -> None:
    with _LOCK:
        _released.add(opp_id)
