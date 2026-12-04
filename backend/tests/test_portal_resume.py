"""Resume extraction and rule-based parsing: sample resumes, PDF, DOCX, redaction, source lines, LLM fallback."""
import io
import zipfile
from pathlib import Path

import pytest

from app.portal import resume

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"


def sample(name: str) -> str:
    return (DATA / f"sample_resume_{name}.txt").read_text(encoding="utf-8")


def check_source_lines(p):
    for f in p.facts:
        assert f.source_lines and all(1 <= n <= len(p.resume_lines) for n in f.source_lines), f
        cited = " ".join(p.resume_lines[n - 1] for n in f.source_lines).lower()
        for part in f.orgs + f.dates:
            if part != "present":
                assert part.lower() in cited, (f.id, part)
        for num in f.numbers:
            assert num in cited, (f.id, num)
        for sk in f.skills:
            assert sk in cited or sk in resume.find_skills(cited), (f.id, sk)
        assert f.verified is False


def test_bca_sample():
    p = resume.parse_resume(sample("bca"), "y")
    check_source_lines(p)
    kinds = {f.kind for f in p.facts}
    assert {"education", "project", "experience", "skill", "certificate", "language"} <= kinds
    assert {"python", "sql", "html", "css", "git", "ms excel"} <= set(p.skills)
    proj = next(f for f in p.facts if f.kind == "project" and "250" in f.numbers)
    assert "250 books" in proj.text and proj.source_lines == [13, 14] and "Jan 2026" in proj.dates
    assert p.resume_lines[13].lstrip().startswith("- Built")
    edu = next(f for f in p.facts if f.kind == "education" and f.orgs)
    assert "ABC College of Computer Studies" in edu.orgs and {"2024", "2027"} <= set(edu.dates)
    vol = next(f for f in p.facts if f.kind == "experience")
    assert vol.orgs == ["Sample Digital Literacy Camp"] and "15" in vol.numbers
    assert [f.id for f in p.facts] == [f"F{i}" for i in range(1, len(p.facts) + 1)]


def test_class12_sample_nss_volunteering():
    p = resume.parse_resume(sample("class12"), "y")
    check_source_lines(p)
    plant = next(f for f in p.facts if "120" in f.numbers)
    assert plant.kind == "experience" and plant.dates == ["2024", "present"] and plant.orgs == ["Sample NSS Unit"]
    assert {"first_aid", "dialect_bhojpuri", "team_leadership", "typing"} <= set(p.skills)      # taxonomy ids for drive matching
    assert any(f.kind == "achievement" for f in p.facts)


def test_commerce_sample():
    p = resume.parse_resume(sample("commerce"), "y")
    check_source_lines(p)
    inv = next(f for f in p.facts if "300" in f.numbers)
    assert inv.orgs == ["Sample Traders Pvt Ltd"] and {"tally", "gst"} <= set(inv.skills)
    assert "40,000" in next(f for f in p.facts if "fundraising" in f.text.lower() and f.numbers).numbers
    assert {"tally", "gst", "bookkeeping", "ms excel", "fundraising_outreach"} <= set(p.skills)


def test_pdf_path_gives_same_facts_as_txt():
    data = (DATA / "sample_resume_bca.pdf").read_bytes()
    text = resume.extract_text("Resume.PDF", data)
    p = resume.parse_resume(text, "y")
    check_source_lines(p)
    assert "python" in p.skills and any(f.kind == "project" and "250" in f.numbers for f in p.facts)
    txt = resume.parse_resume(sample("bca"), "y")
    assert [f.text for f in p.facts] == [f.text for f in txt.facts]


def make_docx(paragraphs):
    body = "".join(f"<w:p><w:r><w:t>{t}</w:t></w:r></w:p>" for t in paragraphs)
    xml = ('<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
           f"<w:body>{body}</w:body></w:document>")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", xml)
    return buf.getvalue()


def test_docx_path():
    text = resume.extract_text("cv.docx", make_docx(["EXPERIENCE", "Volunteer at Sample Seva Trust (2025)", "- Served 40 meals", "SKILLS", "Cooking, teamwork"]))
    assert text.splitlines()[0] == "EXPERIENCE"
    p = resume.parse_resume(text, "y")
    check_source_lines(p)
    f = next(f for f in p.facts if "40" in f.numbers)
    assert f.source_lines == [2, 3] and f.orgs == ["Sample Seva Trust"]
    assert "food_distribution" in p.skills


def test_extract_errors():
    with pytest.raises(resume.ResumeError):
        resume.extract_text("a.exe", b"x")
    with pytest.raises(resume.ResumeError):
        resume.extract_text("a.docx", b"not a zip")
    with pytest.raises(resume.ResumeError):
        resume.extract_text("a.pdf", b"not a pdf")
    with pytest.raises(resume.ResumeError):
        resume.extract_text("a.txt", b"x" * (resume.MAX_BYTES + 1))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", '<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>')
    with pytest.raises(resume.ResumeError):
        resume.extract_text("a.docx", buf.getvalue())


def test_redaction_applied_to_lines_and_facts():
    text = "Rahul (synthetic)\nCall 9876543210 or rahul.s@example.com\nEXPERIENCE\nVolunteer at Sample Trust (2025)\n- Phone 98765 43210 shared with 12 people\n"
    p = resume.parse_resume(text, "y")
    blob = "\n".join(p.resume_lines) + " ".join(f.text for f in p.facts)
    assert "9876543210" not in blob and "98765 43210" not in blob and "example.com" not in blob
    assert "[PHONE]" in blob and "[EMAIL]" in blob and p.redactions == 3
    assert len(p.resume_lines) == len(text.split("\n"))
    f = next(f for f in p.facts if "12" in f.numbers)
    assert "PHONE" not in " ".join(f.numbers)


def test_heading_variants_and_blank_input():
    p = resume.parse_resume("Work Experience:\n- Led 5 volunteers in 2024\nTechnical Skills\nPython; SQL\n", "y")
    assert p.facts[0].kind == "experience" and p.facts[0].numbers == ["5"] and p.facts[0].dates == ["2024"]
    assert resume.parse_resume("", "y").facts == []
    assert resume.parse_resume("just a name\nno headings", "y").facts == []


def test_llm_path_off_by_default_and_falls_back(monkeypatch):
    from app.llm import client
    calls = []
    monkeypatch.setattr(client, "complete_json", lambda *a, **k: calls.append(a) or ({}, {}))
    p = resume.parse_resume(sample("bca"), "y")
    assert not calls and p.method == "rules"
    monkeypatch.setenv("SEWA_PORTAL_LLM", "1")
    p = resume.parse_resume(sample("bca"), "y")          # empty answer -> rules
    assert calls and p.method == "rules" and p.facts

    def boom(*a, **k):
        raise client.LLMError("offline")
    monkeypatch.setattr(client, "complete_json", boom)
    assert resume.parse_resume(sample("bca"), "y").method == "rules"


def test_llm_refinement_keeps_only_grounded_facts(monkeypatch):
    from app.llm import client
    monkeypatch.setenv("SEWA_PORTAL_LLM", "1")
    ans = {"facts": [
        {"id": "F1", "kind": "project", "text": "Built a Python and SQLite tool for 250 books", "source_lines": [13, 14]},
        {"id": "F2", "kind": "project", "text": "Built a Java tool for 900 books", "source_lines": [13, 14]},      # invented -> dropped
        {"id": "F3", "kind": "skill", "text": "Python", "source_lines": [999]},                                      # bad line -> dropped
    ]}
    monkeypatch.setattr(client, "complete_json", lambda *a, **k: (ans, {}))
    p = resume.parse_resume(sample("bca"), "y")
    assert p.method == "llm" and len(p.facts) == 1 and p.facts[0].source_lines == [13, 14] and "250" in p.facts[0].numbers


@pytest.mark.parametrize("cached,src", [(False, "live"), (True, "saved")])
def test_resume_ai_source_follows_meta_cached(monkeypatch, cached, src):
    from app.llm import client
    monkeypatch.setenv("SEWA_PORTAL_LLM", "1")
    ans = {"facts": [{"id": "F1", "kind": "project", "text": "Built a Python and SQLite tool for 250 books", "source_lines": [13, 14]}]}
    monkeypatch.setattr(client, "complete_json", lambda *a, **k: (ans, {"cached": cached, "model": "fake/model"}))
    p = resume.parse_resume(sample("bca"), "y")
    assert p.method == "llm" and p.ai_source == src
    monkeypatch.delenv("SEWA_PORTAL_LLM")
    assert resume.parse_resume(sample("bca"), "y").ai_source == "rules"
