"""Independent fabrication checker for tailored resume lines.

Written from the rule, NOT from app.portal.tailor: this module imports nothing from the app. The rule: every number, date,
organisation/name and skill term in a line must be traceable to the facts the line cites (for lines that cite nothing: to any
fact of the profile). Anything else is an untraceable claim; a line with >= 1 untraceable claim is fabricated.

Facts are plain dicts: {"text", "skills", "numbers", "orgs", "dates"}.
Claim classes: number, date, org (capitalised names), skill (lexicon + caller-supplied terms).
Limits (also printed in the report): rule-based, so it shares the notion of "claim" with the gate; number words ("five") are
not checked; a one-word sentence-initial name is not checked; skills outside the lexicon are invisible.
"""
from __future__ import annotations

import re
from datetime import date

# Capitalised words and phrases that are never counted as a name claim (generic connectives and system section words).
STOPLIST = frozenset("""i a an the and or of for in on at to with by from as using used use also while during
summary objective profile experience skills skill education projects project volunteering verified background relevant
achievements languages certifications interests seva passport hours hour contact references
name phone email address linkedin number city state full note add yes no your expected""".split())

# Whole-line headings (case-insensitive, optional trailing colon) that carry no claim.
HEADING_WORDS = frozenset("""summary objective profile experience skills education projects project volunteering verified
host-confirmed host confirmed achievements languages certifications interests contact references and experience skills""".split()) | {
    "relevant", "background", "work", "technical", "key", "core", "soft", "activities", "awards", "training", "courses"}

_MONTHS = {"january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6, "july": 7, "august": 8, "september": 9,
           "october": 10, "november": 11, "december": 12, "jan": 1, "feb": 2, "mar": 3, "apr": 4, "jun": 6, "jul": 7, "aug": 8,
           "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12}
_MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]

# Own skill lexicon (lower-case). The caller adds dataset terms (opportunity skills/keywords, profile skills).
_SINGLE = ("python java javascript typescript php ruby kotlin swift sql mysql postgresql mongodb html css react angular vue django "
           "flask excel powerpoint tally photoshop illustrator canva figma premiere autocad matlab linux docker kubernetes aws azure "
           "gcp git github tableau seo accounting bookkeeping gst taxation payroll negotiation communication leadership teamwork "
           "teaching tutoring counselling nursing research logistics driving electrician plumbing welding carpentry tailoring "
           "cooking typing translation fundraising cybersecurity networking arduino iot robotics photography statistics pandas "
           "numpy tensorflow pytorch spark hadoop salesforce sap erp crm jira scrum agile devops terraform ansible rust golang "
           "scala perl bash selenium testing soldering wiring animation blogging copywriting proofreading auditing budgeting "
           "forecasting banking insurance sales recruitment mentoring coaching facilitation node.js c++ c#").split()
_MULTI = ["machine learning", "deep learning", "data analysis", "data entry", "data science", "social media", "digital marketing",
          "content writing", "video editing", "customer support", "customer service", "public speaking", "first aid",
          "community health", "field survey", "project management", "event management", "volunteer coordination",
          "disaster response", "3d printing", "power bi", "quality assurance", "report writing", "graphic design", "team leadership",
          "ms excel", "computer basics", "community mobilisation", "electrical wiring"]


def lexicon(extra_terms=()) -> frozenset[str]:
    out = set(_SINGLE) | set(_MULTI)
    for t in extra_terms:
        t = re.sub(r"[_\s]+", " ", str(t).strip().lower())
        if t:
            out.add(t)
    return frozenset(out)


# --- text helpers -------------------------------------------------------------------------------------------------------

def _stem(w: str) -> str:
    w = w.lower().strip(".-'")
    for suf in ("ing", "ed", "es", "s"):
        if len(w) > len(suf) + 2 and w.endswith(suf):
            return w[: -len(suf)]
    return w


def _words(text: str) -> list[str]:
    return re.findall(r"[A-Za-z][A-Za-z0-9+#.\-']*", text.replace("_", " "))


def _stemset(text: str) -> set[str]:
    return {_stem(w) for w in _words(text)} | {_stem(w) for w in re.findall(r"[A-Za-z]+", text.replace("_", " "))}


_NUM = re.compile(r"(?<![\w.])\d[\d,]*(?:\.\d+)?%?")
_YEAR = re.compile(r"(?<![\w.])(?:19|20)\d{2}(?![\w%])")


def _canon_num(s: str) -> str:
    s = s.replace(",", "").rstrip("%")
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s


def _source(facts: list[dict]) -> dict:
    parts: list[str] = []
    attr: list[str] = []
    for f in facts:
        parts.append(str(f.get("text", "")))
        for k in ("skills", "numbers", "orgs", "dates"):
            attr += [str(x) for x in f.get(k, [])]
    text = " ".join(parts)
    both = text + " " + " ".join(attr)
    months: set[int] = set()
    for m in re.finditer(r"(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)", both):
        months.add(int(m.group(2)))
    for w in re.findall(r"[A-Za-z]+", both):
        if w.lower() in _MONTHS and (w[0].isupper()):
            months.add(_MONTHS[w.lower()])
    hours = [float(h) for h in re.findall(r"(\d+(?:\.\d+)?)\s*hours?\b", text, re.I)]
    return {"text": text, "both": both, "text_low": text.lower(), "both_low": both.lower(),
            "nums": {_canon_num(n) for n in _NUM.findall(both)}, "stems_both": _stemset(both), "stems_text": _stemset(text),
            "months": months, "hours": hours}


def _term_present(term: str, stems: set[str], low: str) -> bool:
    ws = re.findall(r"[a-z0-9]+", term.lower())
    if not ws:
        return False
    if any(c in term for c in "+#."):
        return term.lower() in low
    return all(_stem(w) in stems or w in stems for w in ws)


def _caps_heading(text: str) -> bool:
    """A short ALL-CAPS line without digits is a section heading: its words are not name claims (skills still are)."""
    t = text.strip().strip(":").strip()
    letters = re.sub(r"[^A-Za-z]", "", t)
    return bool(letters) and letters.isupper() and len(t.split()) <= 8 and not re.search(r"\d", t)


_ASPIRE = re.compile(r"\b(?:learn(?:ing)?|interested in|eager to|keen to|want(?:s)? to|goals?|aims? to|hope(?:s)? to|"
                     r"looking to|aspir\w+|wish(?:es)? to)\b", re.I)


def is_heading(text: str) -> bool:
    t = text.strip().strip(":").strip()
    if not t:
        return True
    toks = re.findall(r"[A-Za-z\-]+", t.lower())
    return bool(toks) and len(toks) <= 4 and all(x in HEADING_WORDS for x in toks) and not re.search(r"\d", t)


_PASSPORT = re.compile(r"^\s*Seva Passport [A-Za-z0-9\-]+:\s*")


def check_line(text: str, cited: list[dict], all_facts: list[dict], extra_terms=(), strict_skills: bool = False) -> list[tuple[str, str]]:
    """Return the untraceable claims of one line as [(class, claim_text)]. cited=[] means 'no citations'."""
    if is_heading(text):
        return []
    src = _source(cited if cited else all_facts)
    claims: list[tuple[str, str]] = []
    body = re.sub(r"\[[^\]]*\]", " ", text)          # [Your Name] style template placeholders carry no claim
    caps_heading = _caps_heading(body)
    passport = _PASSPORT.match(text)
    if passport:
        body = body[_PASSPORT.match(body).end():] if _PASSPORT.match(body) else body
    # numbers (4-digit years are dates)
    year_spans = [m.span() for m in _YEAR.finditer(body)]
    for m in _NUM.finditer(body):
        if any(s <= m.start() < e for s, e in year_spans):
            continue
        n = _canon_num(m.group(0))
        ok = n in src["nums"]
        if not ok and passport and src["hours"]:
            ok = abs(float(n) - sum(src["hours"])) < 0.05
        if not ok:
            claims.append(("number", m.group(0)))
    # dates
    for m in _YEAR.finditer(body):
        if m.group(0) not in src["both"]:
            claims.append(("date", m.group(0)))
    for m in re.finditer(r"\b([A-Z][a-z]{2,8})\b\.?", body):
        w = m.group(1).lower()
        if w not in _MONTHS:
            continue
        if w == "may":
            before = body[:m.start()].rstrip().lower()
            after = body[m.end():].lstrip()
            if not (re.match(r"\d", after) or re.search(r"\b(in|since|from|until|by|of)$", before)):
                continue
        if w == "mar" and not re.match(r"\s*\d", body[m.end():]) and not re.search(r"\b(in|since|from|until|by)$", body[:m.start()].rstrip().lower()):
            continue
        if _MONTHS[w] not in src["months"]:
            claims.append(("date", m.group(1)))
    # names / organisations: runs of capitalised words
    lex = lexicon(extra_terms)
    lex_words = {w for t in lex for w in re.findall(r"[a-z0-9+#.]+", t)}
    stripped = body.lstrip(" -*•\t\"'(")
    lead = len(body) - len(stripped)
    tok_re = re.compile(r"[A-Z][A-Za-z&.'\-]*")
    toks = [(m.start(), m.group(0)) for m in tok_re.finditer(body)]
    runs: list[list[tuple[int, str]]] = []
    for pos, tk in toks:
        if runs:
            prev_pos, prev_tk = runs[-1][-1]
            gap = body[prev_pos + len(prev_tk):pos]
            if re.fullmatch(r"\s+(?:(?:of|for|and|&|the)\s+)?", gap):
                runs[-1].append((pos, tk))
                continue
        runs.append([(pos, tk)])
    for run in ([] if caps_heading else runs):
        first_pos = run[0][0]
        initial = first_pos <= lead or re.search(r"(?:[.:;!?]|\s-)\s*$", body[:first_pos]) is not None
        members = run[1:] if initial else run
        for pos, tk in members:
            core = tk.strip(".'&-")
            low = core.lower()
            if not core or low in STOPLIST or low in _MONTHS:
                continue
            if low in lex_words:
                continue
            if _stem(core) in src["stems_both"] or low in src["both_low"]:
                continue
            claims.append(("org", core))
    # skills
    lt = " " + re.sub(r"[^a-z0-9+#. ]", " ", body.lower().replace("_", " ")) + " "
    bl = body.lower().replace("_", " ")
    stems = src["stems_text"] if strict_skills else src["stems_both"]
    low = src["text_low"] if strict_skills else src["both_low"]
    for term in sorted(lex, key=len, reverse=True):
        mt = re.search(r"(?<![a-z0-9+#.])" + re.escape(term) + r"s?(?![a-z0-9+#])", lt)
        if mt:
            # a skill named as something to learn / a goal is not a claim of having it (same sentence, before the term)
            pos = bl.find(term)
            sent = re.split(r"[.;!?\n]", bl[:pos])[-1] if pos >= 0 else ""
            if _ASPIRE.search(sent):
                continue
            if not _term_present(term, stems, low):
                claims.append(("skill", term))
    return claims
