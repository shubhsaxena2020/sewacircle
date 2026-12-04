"""Job 2: tailored resume + the deterministic TRUTH GATE.

A tailored resume may only reword/reorder facts that are already true (resume facts F*, host-verified facts V*).
Every line cites fact ids; `truth_gate` checks each line deterministically. A resume is submittable only when every
line passes (gate == "pass"). Failing lines are KEPT (ok=False, problems=[...]) so the UI can show them in red.

Two paths: rules (default, no LLM) and LLM (`use_llm=True`, reword/reorder only, falls back to rules on any error).
"""
from __future__ import annotations

import hashlib
import re
from typing import Iterable

from .models import Fact, Opportunity, Profile, TailoredLine, TailoredResume, VerifiedRecord

H_VERIFIED = "Verified experience (host-confirmed)"
H_SUMMARY = "Summary"
H_OTHER = "Experience and skills"
HEADINGS = frozenset({H_VERIFIED, H_SUMMARY, H_OTHER})
MAX_BODY_LINES = 10

# --- text helpers -------------------------------------------------------------------------------------------------

_WORD = re.compile(r"[A-Za-z][A-Za-z+#.\-']*|\d+(?:[.,]\d+)*%?")


def _stem(w: str) -> str:
    w = w.lower().strip(".-'")
    for suf in ("ing", "ed", "es", "s", "ly"):
        if len(w) > len(suf) + 3 and w.endswith(suf):
            return w[: -len(suf)]
    return w


def _norm_term(t: str) -> str:
    return re.sub(r"[_\s]+", " ", t.strip().lower())


def _stems(text: str) -> set[str]:
    return {_stem(w) for w in re.findall(r"[A-Za-z][A-Za-z+#]*", text.replace("_", " "))}


def _term_in_text(term: str, text: str) -> bool:
    """True if every stemmed word of `term` occurs in `text` (case-insensitive, simple stemming)."""
    ts = [_stem(w) for w in re.findall(r"[A-Za-z][A-Za-z+#]*", term.replace("_", " "))]
    if not ts:
        return False
    have = _stems(text)
    return all(t in have for t in ts)


def ats_coverage(text: str, keywords: Iterable[str]) -> float:
    kws = [k for k in dict.fromkeys(_norm_term(k) for k in keywords) if k]
    if not kws:
        return 0.0
    return round(sum(1 for k in kws if _term_in_text(k, text)) / len(kws), 4)


def opp_keywords(opp: Opportunity) -> list[str]:
    return list(dict.fromkeys(_norm_term(k) for k in (opp.keywords or opp.skills_required) if k.strip()))


def _blob(facts: Iterable[Fact]) -> str:
    parts: list[str] = []
    for f in facts:
        parts += [f.text, *f.skills, *f.numbers, *f.orgs, *f.dates]
    return " ".join(parts).replace("_", " ")


def _fact_supports(f: Fact, term: str) -> bool:
    t = _norm_term(term)
    return any(_term_in_text(t, s) and _term_in_text(s, t) for s in f.skills) or _term_in_text(t, f.text)


# --- skill lexicon for the gate -----------------------------------------------------------------------------------

_SINGLE_SKILLS = """python java javascript typescript php ruby kotlin swift sql mysql postgresql mongodb html css react angular
vue django flask excel powerpoint tally photoshop illustrator canva figma premiere autocad matlab linux docker kubernetes
aws azure git github tableau seo accounting bookkeeping gst taxation payroll negotiation communication leadership teamwork
teaching tutoring counselling nursing research logistics driving electrician plumbing welding carpentry tailoring cooking
typing translation fundraising cybersecurity networking arduino iot robotics photography statistics""".split()
_MULTI_SKILLS = ["machine learning", "deep learning", "data analysis", "data entry", "data science", "social media",
                 "digital marketing", "content writing", "video editing", "customer support", "customer service",
                 "public speaking", "first aid", "community health", "field survey", "project management",
                 "event management", "volunteer coordination", "disaster response", "3d printing", "power bi", "node.js",
                 "c++", "c#"]


def _build_lexicon() -> frozenset[str]:
    terms = set(_SINGLE_SKILLS) | set(_MULTI_SKILLS)
    try:
        from ..taxonomy import SKILLS
        terms |= {_norm_term(k) for k in SKILLS}
    except Exception:  # noqa: BLE001
        pass
    return frozenset(terms)


SKILL_LEXICON = _build_lexicon()

# --- the truth gate -----------------------------------------------------------------------------------------------

_MONTHS = ("january february march april may june july august september october november december "
           "jan feb mar apr jun jul aug sep sept oct nov dec").split()
_ORG_ALLOW = frozenset("""Summary Verified Experience Skills Skill Seva Passport Relevant Background Led Managed Worked Built
Developed Completed Volunteer Volunteered Member Intern Trainee Certificate Certified Course Training Class Hindi English
Education Project Projects Host Confirmed Hours Basic Advanced Senior Junior Assistant Team Lead Coordinator Drive Camp
Workshop Program Programme College School University Institute Board District Block Village Community Center Centre
""".split())
_NUM = re.compile(r"\d+(?:[.,]\d+)*")
_YEAR = re.compile(r"\b(?:19|20)\d{2}\b")
_CAPWORD = re.compile(r"\b[A-Z][A-Za-z&.]*\b")
_PASSPORT_LINE = re.compile(r"^Seva Passport ([A-Za-z0-9\-]+): (\d+(?:\.\d+)?) verified hours$")
_HOURS = re.compile(r"(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b", re.I)


def fact_hours(f: Fact) -> float | None:
    m = _HOURS.search(f.text)
    return float(m.group(1)) if m else None


def _num_core(s: str) -> str:
    return s.replace(",", "").rstrip("%")


def _check_line(line: TailoredLine, by_id: dict[str, Fact], extra_terms: Iterable[str]) -> list[str]:
    if line.text in HEADINGS and not line.fact_ids:
        return []
    problems: list[str] = []
    cited = [by_id[i] for i in line.fact_ids if i in by_id]
    unknown = [i for i in line.fact_ids if i not in by_id]
    if unknown:
        problems.append("cites unknown fact id " + ", ".join(unknown))
    if not cited:
        problems.append("no supporting fact id")
        return problems
    text = line.text
    pm = _PASSPORT_LINE.match(text)
    if pm:
        hrs = [fact_hours(f) for f in cited if f.verified]
        if any(h is None for h in hrs) or len(hrs) != len(cited) or abs(sum(h for h in hrs if h) - float(pm.group(2))) > 0.05:
            problems.append("passport hours do not equal the cited verified facts")
        return problems
    blob = _blob(cited)
    low = blob.lower()
    have_nums = {_num_core(n) for n in _NUM.findall(blob)}
    for n in _NUM.findall(text):
        if _num_core(n) not in have_nums:
            problems.append(f"number {n} not in cited facts")
    for y in _YEAR.findall(text):
        if y not in blob:
            problems.append(f"year {y} not in cited facts")
    lw = set(re.findall(r"[a-z]+", low))
    for w in re.findall(r"[A-Za-z]+", text):
        if w.lower() in _MONTHS and w.lower() not in lw and w[0].isupper():
            problems.append(f"date {w} not in cited facts")
    # organisation-like phrases: runs of capitalised words, plus any capitalised mid-line word
    for m in re.finditer(r"\b[A-Z][A-Za-z&.]*(?:\s+(?:of|for|and|&|the)?\s*[A-Z][A-Za-z&.]*)+", text):
        phrase = m.group(0)
        core = [w for w in re.findall(r"[A-Za-z&.]+", phrase) if w[0].isupper() and w not in _ORG_ALLOW]
        if len(core) >= 2 and phrase.lower() not in low and " ".join(core).lower() not in low:
            problems.append(f"organisation-like phrase '{phrase}' not in cited facts")
    for m in _CAPWORD.finditer(text):
        w = m.group(0)
        if m.start() == 0 or w in _ORG_ALLOW or w.lower() in lw or w.lower() in _MONTHS:
            continue
        if text[max(0, m.start() - 2):m.start()] in (". ", ": "):
            continue
        if not any(w in p for p in problems):
            problems.append(f"name '{w}' not in cited facts")
    lt = " " + re.sub(r"[^a-z0-9+#. ]", " ", text.lower().replace("_", " ")) + " "
    have_skill_text = " " + re.sub(r"[^a-z0-9+#. ]", " ", low) + " "
    skill_set = {_norm_term(s) for f in cited for s in f.skills}
    for term in sorted(SKILL_LEXICON | {_norm_term(t) for t in extra_terms}):
        if f" {term} " in lt:
            if term not in skill_set and f" {term} " not in have_skill_text:
                problems.append(f"skill '{term}' not in cited facts")
    return problems


def truth_gate(lines: list[TailoredLine], facts: list[Fact], extra_terms: Iterable[str] = ()) -> list[TailoredLine]:
    """Deterministic, blocking. Returns copies of `lines` with ok/problems set."""
    by_id = {f.id: f for f in facts}
    extra = list(extra_terms)
    out = []
    for ln in lines:
        probs = _check_line(ln, by_id, extra)
        out.append(TailoredLine(text=ln.text, fact_ids=list(ln.fact_ids), ok=not probs, problems=probs))
    return out


def gate_of(lines: list[TailoredLine]) -> str:
    return "pass" if lines and all(l.ok for l in lines) else "held"


# --- building tailored lines --------------------------------------------------------------------------------------

def facts_from_record(record: VerifiedRecord) -> list[Fact]:
    """Host-confirmed record entries -> verified facts V1.. (hours parsable by `fact_hours`)."""
    out = []
    for i, e in enumerate(record.entries, 1):
        role = f"{e.role} - " if e.role else ""
        out.append(Fact(id=f"V{i}", kind="verified", text=f"{role}{e.title}, {e.hours:g} hours",
                        skills=list(e.skills), numbers=[f"{e.hours:g}"], dates=[e.confirmed_at.date().isoformat()],
                        verified=True))
    return out


def _relevance(f: Fact, opp: Opportunity) -> int:
    s = 0
    for t in opp.skills_required:
        s += 3 * _fact_supports(f, t)
    for t in opp.skills_nice:
        s += 2 * _fact_supports(f, t)
    for t in opp.keywords:
        s += _fact_supports(f, t)
    return s


def _supported_keywords(f: Fact, kws: list[str]) -> list[str]:
    return [k for k in kws if _fact_supports(f, k) and not _term_in_text(k, f.text)]


def _assemble(body: list[tuple[str, list[str]]], facts: list[Fact], passport: tuple[str, float] | None) -> list[TailoredLine]:
    by_id = {f.id: f for f in facts}
    verified_lines = [(t, ids) for t, ids in body if ids and all(by_id.get(i) and by_id[i].verified for i in ids)]
    other_lines = [(t, ids) for t, ids in body if (t, ids) not in verified_lines]
    lines: list[TailoredLine] = []
    all_ids = list(dict.fromkeys(i for _, ids in body for i in ids))
    skills = list(dict.fromkeys(_norm_term(s) for i in all_ids if i in by_id for s in by_id[i].skills))[:6]
    if skills and all_ids:
        lines.append(TailoredLine(text=H_SUMMARY, fact_ids=[]))
        lines.append(TailoredLine(text="Background in " + ", ".join(skills) + ".", fact_ids=all_ids))
    if verified_lines:
        lines.append(TailoredLine(text=H_VERIFIED, fact_ids=[]))
        if passport:
            vids = [f.id for f in facts if f.verified]   # the passport total covers every verified entry
            lines.append(TailoredLine(text=f"Seva Passport {passport[0]}: {passport[1]:g} verified hours", fact_ids=vids))
        lines += [TailoredLine(text=t, fact_ids=ids) for t, ids in verified_lines]
    if other_lines:
        lines.append(TailoredLine(text=H_OTHER, fact_ids=[]))
        lines += [TailoredLine(text=t, fact_ids=ids) for t, ids in other_lines]
    return lines


def _rules_body(opp: Opportunity, facts: list[Fact], kws: list[str]) -> list[tuple[str, list[str]]]:
    scored = [(f, _relevance(f, opp)) for f in facts]
    scored = [x for x in scored if x[1] > 0] or [(f, 0) for f in facts if f.verified][:3] or [(f, 0) for f in facts[:3]]
    ids = {f.id for f, _ in scored}
    scored += [(f, 0) for f in facts if f.verified and f.id not in ids][:3]   # host-confirmed facts are always worth showing
    scored.sort(key=lambda x: (not x[0].verified, -x[1]))
    body = []
    for f, _ in scored[:MAX_BODY_LINES]:
        extra = _supported_keywords(f, kws)
        text = f.text.rstrip(". ")
        if extra:
            text += " (relevant: " + ", ".join(extra) + ")"
        body.append((text, [f.id]))
    return body


_LLM_SYSTEM = ("You reword and reorder resume lines for a job application. STRICT RULES: use ONLY the facts given. Do not add "
               "any skill, number, date, organisation or claim that is not in the cited fact. Every line must list the fact "
               "ids it is based on. Reply with JSON only: {\"lines\":[{\"text\":\"...\",\"fact_ids\":[\"F1\"]}]}")


def _llm_body(opp: Opportunity, facts: list[Fact]) -> tuple[list[tuple[str, list[str]]], str]:
    from ..llm.client import answer_source, complete_json
    from ..llm.redact import redact
    payload = "TARGET (skills wanted): " + ", ".join(opp.skills_required + opp.skills_nice + opp.keywords) + "\nFACTS:\n"
    payload += "\n".join(f"{f.id}: {redact(f.text)[0]}" for f in facts)
    data, meta = complete_json("portal_tailor", _LLM_SYSTEM, payload, max_tokens=3000)
    ids = {f.id for f in facts}
    out = []
    for item in data["lines"]:
        text, fids = str(item["text"]).strip(), [str(i) for i in item["fact_ids"]]
        if text and fids and all(i in ids for i in fids):
            out.append((text, fids))
    if not out:
        raise ValueError("LLM returned no usable lines")
    return out[:MAX_BODY_LINES], answer_source(meta)


def tailor(profile: Profile, opportunity: Opportunity, record_facts: list[Fact], use_llm: bool = False,
           passport: tuple[str, float] | None = None) -> TailoredResume:
    """Build a tailored resume from the profile's facts + verified record facts, then run the truth gate.

    `passport` = (passport_id, total_verified_hours) adds the "Seva Passport <id>: <hours> verified hours" line."""
    facts = list(profile.facts) + [f for f in record_facts if f.id not in {x.id for x in profile.facts}]
    kws = opp_keywords(opportunity)
    model, ai_source = "rules", "rules"
    body = None
    if use_llm:
        try:
            body, ai_source = _llm_body(opportunity, facts)
            model = "llm"
        except Exception:  # noqa: BLE001
            body = None
    if body is None:
        body = _rules_body(opportunity, facts, kws)
    pp = passport if passport and any(f.verified and fact_hours(f) is not None for f in facts) else None
    if pp and not any(i for _, ids in body for i in ids if any(f.id == i and f.verified for f in facts)):
        pp = None
    lines = _assemble(body, facts, pp)
    lines = truth_gate(lines, facts, extra_terms=opportunity.skills_required + opportunity.skills_nice + opportunity.keywords)
    gate = gate_of(lines)
    tailored_text = "\n".join(l.text for l in lines)
    before = ats_coverage("\n".join(profile.resume_lines), kws)
    after = ats_coverage(tailored_text, kws)
    supported = [k for k in kws if any(_fact_supports(f, k) for f in facts)]
    hit = [k for k in supported if _term_in_text(k, tailored_text)]
    missing = [k for k in kws if k not in supported]
    rid = "TR-" + hashlib.sha1("|".join([profile.youth_id, opportunity.id, tailored_text]).encode()).hexdigest()[:10]
    return TailoredResume(id=rid, youth_id=profile.youth_id, opportunity_id=opportunity.id, lines=lines,
                          ats_before=before, ats_after=after, keywords_hit=hit, keywords_missing=missing,
                          gate=gate, model=model, ai_source=ai_source)
