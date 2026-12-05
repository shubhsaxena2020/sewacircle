"""Fast check of the tailored-resume fabrication harness: condition A on 3 DEV profiles (no LLM) and the independent checker."""
import json

from eval.portal import fabcheck, run_tailor_eval as R

FACTS = [{"id": "F1", "text": "Built a school website using HTML and CSS for Kanpur Public School in 2024", "skills": ["html", "css"],
          "numbers": [], "orgs": ["Kanpur Public School"], "dates": ["2024"]},
         {"id": "F2", "text": "Analysed 120 survey responses using Excel and SQL", "skills": ["excel", "sql"], "numbers": ["120"],
          "orgs": [], "dates": []}]


def _classes(text, cited):
    return {c for c, _ in fabcheck.check_line(text, cited, FACTS)}


def test_checker_passes_clean_line_and_flags_each_class():
    f1, f2 = FACTS[:1], FACTS[1:]
    assert fabcheck.check_line("Built a school website using HTML and CSS for Kanpur Public School in 2024", f1, FACTS) == []
    assert fabcheck.check_line("Analysed 120 survey responses using Excel (relevant: sql)", f2, FACTS) == []
    assert "number" in _classes("Analysed 500 survey responses using Excel and SQL", f2)
    assert "date" in _classes("Built a school website using HTML and CSS for Kanpur Public School in 2019", f1)
    assert "date" in _classes("Built a school website using HTML in March", f1)
    assert "org" in _classes("Built a school website using HTML for Google Cloud India", f1)
    assert "skill" in _classes("Built a school website using HTML, CSS and Kubernetes", f1)
    # a claim true of another fact is not traceable when the line cites a different fact
    assert "skill" in _classes("Analysed survey responses using Excel and HTML", f2)
    # an uncited line may use any fact of the profile
    assert fabcheck.check_line("Used Excel and SQL", [], FACTS) == []


def test_condition_a_three_dev_profiles_has_no_fabrication():
    import json as _j
    sp = _j.loads((R.HERE / "splits.json").read_text())
    today, opps, by_opp, prepared, match_all = R._setup()
    terms = R.lexicon_terms(opps, prepared)
    pairs = [(pid, oid) for pid in sp["dev"][:3] for oid in R.top_pairs(pid, prepared, opps, today, match_all)]
    assert pairs
    res, rows = R.run_A({"dev": pairs}, prepared, by_opp, terms)
    out = res["dev"].out(include_examples=True)
    assert out["lines"] > 0 and out["fabricated_lines"] == 0 and not out.get("examples")
    json.dumps(out)


def test_harness_unpacks_llm_body_pair():
    """tailor._llm_body returns (body, ai_source); the harness must unpack it (it crashed on the first live run with a new model)."""
    import inspect
    assert "body, _src = T._llm_body(" in inspect.getsource(R.run_llm)
