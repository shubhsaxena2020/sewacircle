"""Truth gate, ATS coverage and the fabrication measurement for tailored resumes. No network."""
import re
import statistics

import pytest

from app.portal import tailor as T
from app.portal.models import Fact, TailoredLine
from portal_agent_fakes import (F, opportunities, profile_a, profile_b, profile_c, record_with)


def _facts_a():
    return profile_a().facts


def _gate(text, ids, facts=None):
    out = T.truth_gate([TailoredLine(text=text, fact_ids=ids)], facts or _facts_a())
    return out[0]


def test_gate_accepts_clean_lines():
    for text, ids in [("Built a school website using HTML and CSS for Kanpur Public School in 2024", ["F1"]),
                      ("Analysed 120 survey responses using Excel and SQL (relevant: data analysis)", ["F2"]),
                      ("Won district quiz 2023 and scored 85%", ["F5"])]:
        ln = _gate(text, ids)
        assert ln.ok, ln.problems


@pytest.mark.parametrize("text,ids,needle", [
    ("Built a school website using HTML, CSS and Kubernetes for Kanpur Public School in 2024", ["F1"], "kubernetes"),
    ("Analysed 500 survey responses using Excel and SQL", ["F2"], "500"),
    ("Built a school website for Google Cloud India in 2024", ["F1"], "Google"),
    ("Built a school website using HTML and CSS for Kanpur Public School in 2019", ["F1"], "2019"),
    ("Built a school website using HTML and CSS", [], "no supporting fact id"),
    ("Built a school website using HTML and CSS", ["F99"], "unknown fact id"),
    ("Won district quiz in March 2023 and scored 85%", ["F5"], "March"),
])
def test_gate_holds_each_fabrication(text, ids, needle):
    ln = _gate(text, ids)
    assert not ln.ok
    assert any(needle in p for p in ln.problems), ln.problems


def test_gate_status_and_held_lines_are_kept():
    lines = T.truth_gate([TailoredLine(text="Python scripting for data cleaning", fact_ids=["F3"]),
                          TailoredLine(text="Expert in Docker", fact_ids=["F3"])], _facts_a())
    assert [l.ok for l in lines] == [True, False] and T.gate_of(lines) == "held"
    assert T.gate_of(lines[:1]) == "pass"


def test_clean_tailor_passes_and_orders_verified_first():
    rec = record_with("yA", ("Yamuna Cleanup Drive", "Crew lead", 8, ["teamwork", "communication"]))
    vf = T.facts_from_record(rec)
    opp = next(o for o in opportunities() if o.id == "i1")
    tr = T.tailor(profile_a(), opp, vf, passport=("SP-TEST", rec.hours))
    assert tr.gate == "pass", [(l.text, l.problems) for l in tr.lines if not l.ok]
    texts = [l.text for l in tr.lines]
    assert T.H_VERIFIED in texts
    assert any(t == "Seva Passport SP-TEST: 8 verified hours" for t in texts)
    assert texts.index(T.H_VERIFIED) < texts.index(T.H_OTHER)
    assert "Yamuna Cleanup Drive" in " ".join(texts)


def test_passport_line_with_wrong_hours_is_held():
    rec = record_with("yA", ("Yamuna Cleanup Drive", None, 8, []))
    vf = T.facts_from_record(rec)
    bad = T.truth_gate([TailoredLine(text="Seva Passport SP-X: 80 verified hours", fact_ids=["V1"])], vf)
    assert not bad[0].ok


def test_llm_path_falls_back_to_rules_on_error(monkeypatch):
    import app.llm.client as c
    monkeypatch.setattr(c, "complete_json", lambda *a, **k: (_ for _ in ()).throw(c.LLMError("down")))
    opp = opportunities()[0]
    tr = T.tailor(profile_a(), opp, [], use_llm=True)
    assert tr.model == "rules" and tr.gate == "pass"


def test_llm_path_sends_no_pii_and_gate_still_blocks(monkeypatch):
    import app.llm.client as c
    seen = {}

    def fake(purpose, system, user, **k):
        seen.update(purpose=purpose, user=user)
        return {"lines": [{"text": "Python scripting for data cleaning", "fact_ids": ["F3"]},
                          {"text": "Built big systems with Kubernetes", "fact_ids": ["F3"]}]}, {}
    monkeypatch.setattr(c, "complete_json", fake)
    p = profile_a()
    p.facts[2] = F("F3", "skill", "Python scripting for data cleaning, call 9876543210 or a@b.com", ["python"])
    tr = T.tailor(p, opportunities()[0], [], use_llm=True)
    assert seen["purpose"] == "portal_tailor" and "9876543210" not in seen["user"] and "a@b.com" not in seen["user"]
    assert "Youth 3F2A" not in seen["user"]
    assert tr.model == "llm" and tr.gate == "held"
    assert any(not l.ok and "kubernetes" in " ".join(l.problems) for l in tr.lines)


def test_ats_coverage_stemming():
    assert T.ats_coverage("Managed social media pages and wrote posts", ["social media", "posting", "sql"]) == pytest.approx(2 / 3, abs=1e-3)
    assert T.ats_coverage("anything", []) == 0.0


# --- fabrication measurement over 3 profiles x 12 opportunities = 36 tailored resumes ------------------------------

_FUNCTION = set("a an the and or of for in on at to with by from as using relevant background".split())
_WORD = re.compile(r"[a-z0-9][a-z0-9+#.%]*")


def _independent_unsupported(line: TailoredLine, facts: list[Fact]) -> list[str]:
    """Token-level checker, written separately from the gate: every content word must occur in a cited fact."""
    if not line.fact_ids:
        return [] if line.text in T.HEADINGS else ["no fact ids"]
    by = {f.id: f for f in facts}
    text = line.text
    m = re.match(r"^Seva Passport (\S+): ([\d.]+) verified hours$", text)
    if m:
        total = sum(float(re.search(r"([\d.]+) hours", by[i].text).group(1)) for i in line.fact_ids)
        return [] if abs(total - float(m.group(2))) < 0.05 else ["passport hours"]
    cited = " ".join(" ".join([by[i].text, *by[i].skills, *by[i].numbers, *by[i].orgs, *by[i].dates]) for i in line.fact_ids).lower()
    cited_tokens = set(_WORD.findall(cited.replace("_", " ").replace(",", " ").replace("(", " ").replace(")", " ")))
    bad = []
    for tok in _WORD.findall(text.lower().replace(",", " ").replace("(", " ").replace(")", " ").replace(":", " ")):
        tok = tok.strip(".")
        if tok and tok not in _FUNCTION and tok not in cited_tokens:
            bad.append(tok)
    return bad


def _synthetic_set():
    out = []
    for prof, rec in ((profile_a(), record_with("yA", ("Yamuna Cleanup Drive", "Crew lead", 8, ["teamwork"]), ("Blood Camp Desk", None, 6, ["communication"]), ("Tree Plantation Day", None, 4, []), ("Food Drive Packing", "Packer", 3, []), ("Reading Circle", None, 2.5, ["teaching"]))),
                      (profile_b(), record_with("yB", ("Ward Health Survey", "Surveyor", 10, ["field survey", "hindi"]))),
                      (profile_c(), record_with("yC", ("Library Reading Drive", None, 5, ["teaching"])))):
        vf = T.facts_from_record(rec)
        for o in opportunities():
            tr = T.tailor(prof, o, vf, passport=("SP-T", rec.hours))
            out.append((prof, vf, o, tr))
    return out


def test_fabrication_rate_zero_on_gate_pass_and_ats_improves():
    data = _synthetic_set()
    assert len(data) >= 30
    passed = [d for d in data if d[3].gate == "pass"]
    unsupported = 0
    for prof, vf, o, tr in passed:
        facts = prof.facts + vf
        for ln in tr.lines:
            if _independent_unsupported(ln, facts):
                unsupported += 1
    assert passed, "gate should pass on clean rule output"
    assert unsupported == 0
    before = statistics.mean(d[3].ats_before for d in data)
    after = statistics.mean(d[3].ats_after for d in data)
    assert after >= before
    for prof, vf, o, tr in data:
        text = "\n".join(l.text for l in tr.lines)
        for kw in tr.keywords_missing:
            assert not T._term_in_text(kw, text), (o.id, kw)
        assert tr.ats_after >= tr.ats_before - 1e-9 or tr.keywords_missing  # coverage only drops if keywords lack support
    print(f"\nFABRICATION n={len(data)} gate_pass={len(passed)} held_rate={1 - len(passed) / len(data):.3f} "
          f"unsupported_lines={unsupported} ats_before={before:.3f} ats_after={after:.3f}")


def test_independent_checker_catches_injected_fabrication():
    facts = _facts_a()
    assert _independent_unsupported(TailoredLine(text="Analysed 500 survey responses using Excel and SQL", fact_ids=["F2"]), facts)
    assert not _independent_unsupported(TailoredLine(text="Analysed 120 survey responses using Excel and SQL", fact_ids=["F2"]), facts)


def test_gate_catches_injected_fabrication_across_the_set():
    data = _synthetic_set()
    injections = [("Led a team using Kubernetes and Docker", None), ("Increased sales by 340% in one year", None),
                  ("Interned at Tata Consultancy Services", None), ("Completed training in 2017", None), ("Excellent team player", [])]
    caught = held = 0
    for i, (prof, vf, o, tr) in enumerate(data):
        text, ids = injections[i % len(injections)]
        ids = (prof.facts[0].id,) if ids is None else ids
        bad = TailoredLine(text=text, fact_ids=list(ids))
        out = T.truth_gate(tr.lines + [bad], prof.facts + vf, extra_terms=o.skills_required)
        held += T.gate_of(out) == "held"
        caught += (not out[-1].ok) and bool(_independent_unsupported(bad, prof.facts + vf))
    print(f"\nINJECTED n={len(data)} gate_held={held} independent_also_flags={caught}")
    assert held == len(data) and caught == len(data)


@pytest.mark.parametrize("cached,src", [(False, "live"), (True, "saved")])
def test_tailor_ai_source_follows_meta_cached(monkeypatch, cached, src):
    import app.llm.client as c
    monkeypatch.setattr(c, "complete_json", lambda *a, **k: ({"lines": [{"text": "Python scripting for data cleaning", "fact_ids": ["F3"]}]}, {"cached": cached, "model": "fake/model"}))
    tr = T.tailor(profile_a(), opportunities()[0], [], use_llm=True)
    assert tr.model == "llm" and tr.ai_source == src


def test_tailor_without_llm_is_rules_source():
    assert T.tailor(profile_a(), opportunities()[0], []).ai_source == "rules"
