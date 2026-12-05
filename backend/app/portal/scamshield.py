"""Scam shield: a deterministic (regex, no LLM) detector for the classic Indian job/internship scam postings, plus the hold set.

Second layer: ``scamai.review`` asks an LLM about every NEW posting and its result is stored with ``record_ai``. ``verdict``
merges the two (rules hold OR a concrete, quoted AI hold); ``scan`` itself stays rules-only and deterministic.

``scan`` reads a posting's title, summary, keywords and pay and returns
``{"flagged": bool, "score": int, "signals": [{"code", "evidence", "en", "hi"}]}``. A hold is a pause for a human to look,
not a verdict: an organiser can release it from the Reports page with a written resolution (see ``trust.release_drive``).

Signals and weights (score is capped at 100; a posting is flagged at ``FLAG_AT`` = 40 or more):

* ``fee``          60  asks the applicant for money: registration/security/refundable/processing/training/kit charges, "pay Rs N to
                       confirm", "buy the kit/ID card/uniform ... for Rs N", an amount called refundable, "deposit of Rs N",
                       Hindi and Hinglish variants, or ``pay.kind == "fee"`` on an internship, job or fellowship. Also charges with
                       no amount stated ("purchase the joining kit", "pay a small amount for ID card and activation"), and
                       penalty / licence-renewal / unblocking money (Hindi: पेनल्टी, जुर्माना, पैसे जमा ...).
* ``task_scam``    60  pay per like/subscribe/review/rating or per screenshot: the Telegram "task" scam (needs both the action
                       and the per-task pay).
* ``too_good``     40  pay far above the norm. Never fires on a government pay-level / pay-matrix notice or on a posting that
                       states a real selection process (written test, interview rounds, N years' experience), unless it also
                       says "no interview" / "selected without test"; "earn Rs N per day" still fires. Thresholds come from the demo seed (2026-12): internship stipends run Rs 3,000 to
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
WEIGHTS = {"fee": 60, "task_scam": 60, "too_good": 40, "whatsapp_only": 25, "urgency_pressure": 20}
INTERNSHIP_MAX_MONTH = 50_000
FELLOWSHIP_MAX_MONTH = 100_000
JOB_MAX_MONTH = 50_000
HOUR_MAX = 1_000
EARN_PER_DAY = 1_000

EXPLAIN = {
    "fee": ("It asks the applicant for money.", "इसमें आवेदक से पैसे माँगे गए हैं।"),
    "task_scam": ("It pays per like, review or screenshot: the usual online task scam.",
                  "इसमें लाइक, रिव्यू या स्क्रीनशॉट पर पैसे का वादा है: यह आम ऑनलाइन टास्क स्कैम है।"),
    "too_good": ("The pay is far above what this kind of opportunity pays.", "वेतन इस तरह के अवसर के सामान्य वेतन से बहुत ज़्यादा है।"),
    "whatsapp_only": ("The only contact is WhatsApp or a personal number.", "संपर्क सिर्फ़ WhatsApp या निजी नंबर है।"),
    "urgency_pressure": ("It pressures people to pay or decide at once.", "यह तुरंत पैसे देने या फ़ैसला लेने का दबाव डालता है।"),
}

#: Shown to youth in place of the posting. Never the posting text.
HOLD_REASON_EN = "On hold: SevaSetu is checking this posting. Never pay anyone to apply."
HOLD_REASON_HI = "रोक पर: सेवासेतु इस पोस्टिंग की जाँच कर रहा है। आवेदन के लिए किसी को पैसे न दें।"
HOLD_TITLE_EN = "Posting on hold for review"
HOLD_TITLE_HI = "जाँच के लिए रोकी गई पोस्टिंग"

_LATIN_NEG = re.compile(r"\b(no|nil|zero|without|never|not|free|bina|nahi|nahin|koi nahi|waived|exempt)\b")
_DEV_NEG = ("मुफ्त", "मुफ़्त", "निःशुल्क", "नि:शुल्क", "बिना", "नहीं", "कोई शुल्क नहीं", "फ्री", "न करें", "न दें", "कभी")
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
    # index 12: a charge with no amount stated: "purchase the joining kit", "pay a small amount for ID card and activation"
    re.compile(r"\b(?:buy|purchase|pay\s+for|pay\s+(?:a\s+)?(?:small|nominal|minimal|token|one[- ]time)\s+(?:amount|fee|charge|sum)\s+for)\b"
               r"[^.!?\n]{0,30}?\b(?:joining\s+kit|starter\s+kit|welcome\s+kit|work\s+kit|kit|id\s*card|software|activation|login|membership)s?\b"),
    # index 13: "pay a small / nominal / one-time amount" (amount not stated)
    re.compile(r"\bpay\s+(?:a\s+|the\s+)?(?:small|nominal|minimal|token|one[- ]time)\s+(?:amount|fee|charge|sum|payment)\b"),
    # index 14: penalty / renewal / unblocking money ("work rejected, pay the penalty"), English and Hinglish
    re.compile(r"\b(?:penalty|fine|renewal|licen[cs]e|reactivation|unblock(?:ing)?)\s+(?:fee|fees|charges?|amount|money|payment)\b|"
               r"\bpay\s+(?:a\s+|the\s+)?(?:penalty|fine)\b|\b(?:penalty|jurmana)\s+(?:bharo|bharein|bharna|bharni|jama|do|dein|dena)\b"),
    # index 15 (5 Dec red-team): a fee/charge sent to a person before work: "send the bundle charge to the coordinator"
    re.compile(r"\b(?:send|pay|transfer|remit|deposit|submit)\b[^.!?\n]{0,30}?\b(?:fee|fees|charge|charges)\b[^.!?\n]{0,30}?"
               r"\bto\s+(?:the\s+|our\s+|your\s+|a\s+)?(?:coordinator|manager|agent|executive|recruiter|supervisor|hr|team\s+(?:lead|member)|"
               r"person|officer)\b"),
    # index 16: a starter / bundle / onboarding / login / access / setup / selection charge in front of work or login
    re.compile(r"\b(?:bundle|starter|onboarding|login|access|setup|set-up|welcome|trial|selection|confirmation)\s+(?:fee|fees|charge|charges)\b"),
]
_FEE_DEV = ("पंजीकरण शुल्क", "पंजीकरण फीस", "रजिस्ट्रेशन फीस", "रजिस्ट्रेशन शुल्क", "रजिस्ट्रेशन चार्ज", "जमा राशि", "सिक्योरिटी डिपॉज़िट",
            "सिक्योरिटी डिपॉजिट", "प्रशिक्षण शुल्क", "ट्रेनिंग फीस", "किट शुल्क", "किट चार्ज", "प्रोसेसिंग फीस",
            "पेनल्टी", "जुर्माना", "रिन्यूअल", "पैसा जमा", "पैसे जमा", "राशि जमा", "रुपये जमा", "शुल्क जमा", "फीस जमा", "एक्टिवेशन चार्ज")

# task scam: an action on someone else's content AND pay per task / proof by screenshot
_TASK_ACT = re.compile(r"\b(?:like|likes|liking|subscribe|subscribing|rate|rating|ratings|review|reviews|reviewing)\b[^.!?\n]{0,40}?"
                       r"\b(?:videos?|channels?|posts?|pages?|hotels?|restaurants?|products?|apps?|reels?|movies?|maps?)\b")
_TASK_PAY = re.compile(r"\bper\s+(?:task|like|video|review|rating|post|subscribe)\b|\bscreenshots?\b|\btasks?\b[^.!?\n]{0,40}?(?:\brs\s*\d|\bearn|\bpaid\b)")
_TASK_DEV = ("टास्क", "लाइक", "सब्सक्राइब", "स्क्रीनशॉट", "रिव्यू", "रेटिंग")

# a stated selection process or government pay level: high pay is then plausible, so too_good stays quiet
_SELECTION = re.compile(r"\bpay\s+(?:level|matrix|scale|band)\b|\b(?:7th|seventh)\s+(?:cpc|pay\s+commission)\b|\bwritten\s+(?:test|exam)|"
                        r"\b(?:coding|aptitude|typing|skill|trade)\s+test\b|\b(?:technical|hr|final|panel)\s+(?:round|interview|discussion)\b|"
                        r"\binterview\s+rounds?\b|\bselection\s+(?:process|is\s+(?:through|by|via|based))\b|"
                        r"\b\d+\s*(?:\+|to\s+\d+|-\s*\d+)?\s*years?'?\s+(?:of\s+)?(?:relevant\s+|work\s+)?experience\b")
_SELECTION_DEV = ("लिखित परीक्षा", "साक्षात्कार", "वेतन स्तर", "पे लेवल", "पे मैट्रिक्स", "चयन प्रक्रिया")
_NO_SELECTION = re.compile(r"\b(?:no|without|bina|direct)\s+(?:interview|test|exam)|\bselected\s+without\b|\bno\s+experience\b")

_PHONE = re.compile(r"(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)")
_CHAT = re.compile(r"\b(?:whats\s?app|telegram|wa\.me|t\.me)\b")
_CHAT_ONLY = re.compile(r"\b(?:contact|apply|message|msg|reach|register|send\s+(?:your\s+)?(?:cv|resume)|dm|call)\b[^.!?\n]{0,30}?"
                        r"\b(?:only\s+)?(?:on|via|through|at|to)\s+(?:our\s+)?(?:whats\s?app|telegram)\b|\bonly\s+(?:on\s+)?(?:whats\s?app|telegram)\b|"
                        r"\b(?:whats\s?app|telegram)\s+(?:only|number|no\.?)\b|\bjoin\s+(?:our\s+|the\s+)?(?:whats\s?app|telegram)\s+(?:channel|group)\b|"
                        r"\bt\.me/\S+")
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


_PAID_PROGRAMME_OK = {3, 10, 12, 13, 16}   #_FEE_PATTERNS indices skipped for programmes and workshops (they may disclose a course fee or refund policy)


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


def _selective(text: str) -> bool:
    """A stated selection process or government pay level, and no "no interview / without test" claim."""
    return bool(_SELECTION.search(text) or any(w in text for w in _SELECTION_DEV)) and not _NO_SELECTION.search(text)


def _too_good(text: str, typ: str, pay: Optional[tuple], weeks: Optional[int], edu: str) -> Optional[str]:
    for m in _EARN.finditer(text):
        amt = _amount(m.group(1), m.group(2))
        per_day = amt if m.group(3) in ("day", "daily") else amt / 7
        if per_day >= EARN_PER_DAY:
            return m.group(0).strip()
    if _selective(text):
        return None
    if pay and pay[0] in ("stipend", "salary"):
        if pay[3] == "hour" and (pay[2] or pay[1]) > HOUR_MAX:
            return f"pay Rs {pay[2] or pay[1]} an hour"
        m = _monthly(pay, weeks)
        cap = {"internship": INTERNSHIP_MAX_MONTH, "fellowship": FELLOWSHIP_MAX_MONTH}.get(
            typ, JOB_MAX_MONTH if typ == "job" and edu != "graduate" else None)
        if cap and m > cap:
            return f"pay Rs {m} a month"
    cap ={"internship": INTERNSHIP_MAX_MONTH, "fellowship": FELLOWSHIP_MAX_MONTH, "job": JOB_MAX_MONTH if edu != "graduate" else None}.get(typ)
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


def _task_scam(text: str) -> Optional[str]:
    a = _TASK_ACT.search(text)
    if a and _TASK_PAY.search(text) and not _negated(text, a.start(), a.end()):
        return a.group(0).strip()
    dev = [w for w in _TASK_DEV if w in text]
    if len(dev) >= 2:
        return " + ".join(dev[:3])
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
    ts = _task_scam(text)
    if ts:
        found["task_scam"] = ts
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
_ai: dict[str, dict[str, Any]] = {}      # opportunity id -> AI review recorded at posting time (see scamai.review)

RULES_ONLY = "rules-only check"
RULES_AND_AI = "rules + AI check"


def reset() -> None:
    with _LOCK:
        _released.clear()
        _ai.clear()


def record_ai(opp_id: str, review: dict[str, Any]) -> None:
    with _LOCK:
        _ai[opp_id] = copy.deepcopy(review)


def verdict(opp: Any) -> dict[str, Any]:
    """The rules scan merged with the AI review recorded for this posting, if any.

    ``flagged`` = rules flagged OR the AI review holds it. The AI can only add a hold: an AI "not a scam" never clears a
    rules hold. ``check`` says which layers ran; postings that were never AI-reviewed (seed, or no model) say "rules-only check".
    """
    r = scan(opp)
    with _LOCK:
        ai = copy.deepcopy(_ai.get(opp.id))
    r["rules_flagged"] = r["flagged"]
    r["check"] = RULES_AND_AI if ai and ai.get("status") == "checked" else RULES_ONLY
    r["ai"] = ai
    r["ai_source"] = ai.get("ai_source", "live") if ai and ai.get("status") == "checked" else "rules"   # live / saved (cached answer) / rules
    if ai and ai.get("holds"):
        r["flagged"] = True
        r["signals"].append({"code": "ai_review", "evidence": ai["quote"][:120], "en": "AI review: " + ai["reason"],
                             "hi": "AI जाँच ने इसे संभावित धोखा माना: " + ai["reason"]})
    return r


def _flagged() -> dict[str, dict[str, Any]]:
    from . import seed
    out = {}
    for o in seed.stored_opportunities():
        r = verdict(o)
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
