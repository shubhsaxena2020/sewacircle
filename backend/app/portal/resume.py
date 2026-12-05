"""Resume -> text -> redacted lines -> facts with source line numbers.

extract_text(): .txt, .pdf (pypdf) and .docx (stdlib zipfile + xml). parse_resume(): a deterministic rule-based parser that is
ALWAYS the default. An optional LLM refinement (env SEWA_PORTAL_LLM=1, llm.client.complete_json purpose 'portal_resume')
may reword facts; every refined fact must keep valid source_lines and every number, organisation, date and skill in it must
appear in the cited lines, otherwise it is dropped. Any LLM error falls back to the rules.

Redaction: each line goes through llm.redact.redact first (phone, email, Aadhaar, PAN, UPI, account numbers). Person names
are NOT detected by that module, so a name on the resume stays in resume_lines. Facts are built from redacted lines only.
resume_lines keeps blank lines, so source line numbers equal the 1-based line numbers of the extracted text.
"""
from __future__ import annotations

import io
import os
import re
import zipfile
from typing import Optional
from xml.etree import ElementTree as ET

from pydantic import BaseModel, Field

from ..llm.redact import redact
from .models import Fact
from .skilllex import find_skills, to_profile_skills

MAX_BYTES = 5 * 1024 * 1024
_MAX_XML = 8 * 1024 * 1024


class ResumeError(ValueError):
    """Unreadable or unsupported resume."""


class ParsedResume(BaseModel):
    resume_lines: list[str]
    facts: list[Fact]
    skills: list[str] = Field(default_factory=list)   # lexicon terms plus the taxonomy ids they map to
    redactions: int = 0
    method: str = "rules"
    ai_source: str = "rules"      # "live" / "saved" (cached model answer) / "rules"; not shown to the youth today: the upload response is a Profile


# ---------------------------------------------------------------- text extraction

def extract_text(filename: str, data: bytes) -> str:
    if len(data) > MAX_BYTES:
        raise ResumeError("file is larger than 5 MB")
    name = filename.lower().strip()
    if name.endswith(".txt"):
        return data.decode("utf-8", errors="replace")
    if name.endswith(".pdf"):
        return _pdf_text(data)
    if name.endswith(".docx"):
        return _docx_text(data)
    raise ResumeError("unsupported file type; use .txt, .pdf or .docx")


def _pdf_text(data: bytes) -> str:
    try:
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ResumeError("encrypted PDF")
        return "\n".join((p.extract_text() or "") for p in reader.pages[:10])
    except ResumeError:
        raise
    except Exception as exc:
        raise ResumeError(f"could not read the PDF: {exc}") from exc


_W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _docx_text(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            info = z.getinfo("word/document.xml")
            if info.file_size > _MAX_XML:
                raise ResumeError("document is too large")
            xml = z.read("word/document.xml")
    except ResumeError:
        raise
    except Exception as exc:
        raise ResumeError(f"could not read the DOCX: {exc}") from exc
    if b"<!DOCTYPE" in xml[:2048].upper() or b"<!ENTITY" in xml.upper():
        raise ResumeError("unsafe XML in the DOCX")
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise ResumeError(f"could not read the DOCX: {exc}") from exc
    lines: list[str] = []
    for p in root.iter(f"{_W}p"):
        buf: list[str] = []
        for el in p.iter():
            if el.tag == f"{_W}t":
                buf.append(el.text or "")
            elif el.tag in (f"{_W}tab",):
                buf.append("\t")
            elif el.tag in (f"{_W}br", f"{_W}cr"):
                buf.append("\n")
        lines.append("".join(buf))
    return "\n".join(lines)


# ---------------------------------------------------------------- rule-based parser

_SECTIONS: dict[str, str] = {
    "education": "education", "academics": "education", "academic background": "education", "qualifications": "education",
    "educational qualifications": "education",
    "experience": "experience", "work experience": "experience", "internships": "experience", "internship": "experience",
    "employment": "experience", "volunteering": "experience", "volunteer experience": "experience", "social work": "experience",
    "projects": "project", "academic projects": "project", "personal projects": "project", "project": "project",
    "skills": "skill", "technical skills": "skill", "key skills": "skill", "core skills": "skill", "soft skills": "skill",
    "certifications": "certificate", "certificates": "certificate", "courses": "certificate", "training": "certificate",
    "languages": "language", "language skills": "language",
    "achievements": "achievement", "awards": "achievement", "activities": "achievement", "extracurricular": "achievement",
    "extracurricular activities": "achievement", "positions of responsibility": "achievement", "honours": "achievement",
    "objective": "summary", "summary": "summary", "profile": "summary", "career objective": "summary", "about me": "summary",
}
_BULLET = re.compile(r"^\s*(?:[-*\u2022\u00b7\u2013\u25cf\u25aa>]|\d{1,2}[.)])\s+")
_MONTH = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?"
_MONTH_YEAR = re.compile(rf"\b{_MONTH}\s+(?:19|20)\d\d\b", re.I)
_YEAR = re.compile(r"(?<![\d.])(?:19|20)\d\d(?![\d])")
_NUMBER = re.compile(r"(?<![\w.\[])\d[\d,]*(?:\.\d+)?%?(?![\w\]])")
_ORG_WORDS = (r"College|University|Institute|Vidyalaya|Foundation|Trust|Samiti|Sangathan|Academy|Centre|Center|"
              r"Kendra|Ltd|Limited|Pvt|NGO|Technologies|Solutions|Hospital|NSS|NCC")
_ORG_SEG = re.compile(rf"\b(?:{_ORG_WORDS})\b")
_AT_ORG = re.compile(r"\bat\s+((?:[A-Z][\w&.\-]*)(?:\s+(?:of\s+|for\s+|and\s+)?[A-Z][\w&.\-]*){0,4})")


def _heading(line: str) -> Optional[str]:
    t = re.sub(r"[\s:_\-=*#|]+$", "", re.sub(r"^[\s:_\-=*#|]+", "", line)).strip().lower()
    if 0 < len(t) <= 40:
        return _SECTIONS.get(t)
    return None


def _dates(text: str) -> list[str]:
    out = [m.group(0).strip() for m in _MONTH_YEAR.finditer(text)]
    rest = _MONTH_YEAR.sub(" ", text)
    out += [m.group(0) for m in _YEAR.finditer(rest)]
    if re.search(r"\bpresent\b|\bongoing\b|\bcurrent\b", text, re.I):
        out.append("present")
    return list(dict.fromkeys(out))


def _numbers(text: str) -> list[str]:
    cleaned = _MONTH_YEAR.sub(" ", text)
    cleaned = _YEAR.sub(" ", cleaned)
    return list(dict.fromkeys(m.group(0).rstrip(",") for m in _NUMBER.finditer(cleaned)))


def _orgs(text: str) -> list[str]:
    out: list[str] = []
    for m in _AT_ORG.finditer(text):
        out.append(m.group(1).strip(" .,-"))
    for seg in re.split(r"[,|()\u2013\u2014]| - ", text):
        seg = seg.strip(" .:-")
        if seg and _ORG_SEG.search(seg) and " at " not in seg and len(seg) <= 60 and not seg.lower().startswith(("worked", "led", "organised", "organized")):
            out.append(seg)
    seen: list[str] = []
    for o in out:
        if o and o not in seen and not any(o != s and o in s for s in out):
            seen.append(o)
    return seen


def _make_fact(n: int, kind: str, text: str, lines: list[int]) -> Fact:
    return Fact(id=f"F{n}", kind=kind, text=text, skills=find_skills(text),  # type: ignore[arg-type]
                numbers=_numbers(text), orgs=_orgs(text), dates=_dates(text), source_lines=lines, verified=False)


def _rules(lines: list[str]) -> list[Fact]:
    facts: list[Fact] = []
    section: Optional[str] = None
    header: Optional[tuple[int, str]] = None        # context line (title) for the bullets that follow
    n = 0
    nonblank = [i for i, ln in enumerate(lines) if ln.strip()]
    next_is_bullet = {i: any(j > i and _BULLET.match(lines[j]) for j in nonblank[nonblank.index(i) + 1: nonblank.index(i) + 2]) for i in nonblank}
    for i, raw in enumerate(lines):
        line = raw.strip()
        if not line:
            continue
        h = _heading(line)
        if h:
            section, header = h, None
            continue
        if section is None or section == "summary":
            continue                                        # name and contact block, objective: not facts
        is_bullet = bool(_BULLET.match(raw))
        body = _BULLET.sub("", raw).strip()
        if section == "skill":
            body = re.sub(r"^[A-Za-z /&]{2,30}:\s*", "", body) if ":" in body[:32] and not find_skills(body.split(":")[0]) else body
            n += 1
            facts.append(_make_fact(n, "skill", body, [i + 1]))
            continue
        if not is_bullet and next_is_bullet.get(i):
            header = (i, body)                              # title line: becomes context for its bullets
            continue
        if is_bullet and header:
            n += 1
            facts.append(_make_fact(n, section, f"{header[1]} - {body}", [header[0] + 1, i + 1]))
            continue
        if not is_bullet:
            header = None
        n += 1
        facts.append(_make_fact(n, section, body, [i + 1]))
    return facts


# ---------------------------------------------------------------- optional LLM refinement

_LLM_SYSTEM = ("You refine resume facts. Input: numbered resume lines and draft facts. Return JSON {\"facts\": [{\"id\", \"kind\", "
               "\"text\", \"source_lines\": [int]}]}. Every fact must quote only what the cited lines say; never add a skill, number, "
               "organisation or date that is not in them.")


def _llm_refine(lines: list[str], facts: list[Fact], youth_id: str) -> tuple[list[Fact], str]:
    from ..llm import client
    numbered = "\n".join(f"{i + 1}: {ln}" for i, ln in enumerate(lines) if ln.strip())
    draft = "\n".join(f"{f.id} [{f.kind}] lines {f.source_lines}: {f.text}" for f in facts)
    data, meta = client.complete_json("portal_resume", _LLM_SYSTEM, f"LINES:\n{numbered}\n\nDRAFT FACTS:\n{draft}", max_tokens=3000)
    kinds = {"education", "experience", "project", "skill", "certificate", "language", "achievement"}
    out: list[Fact] = []
    for item in (data or {}).get("facts", []) if isinstance(data, dict) else []:
        try:
            src = [int(x) for x in item["source_lines"]]
            kind, text = item["kind"], str(item["text"]).strip()
        except (KeyError, TypeError, ValueError):
            continue
        if kind not in kinds or not text or not src or any(s < 1 or s > len(lines) for s in src):
            continue
        cited = " ".join(lines[s - 1] for s in src)
        f = _make_fact(len(out) + 1, kind, text, sorted(set(src)))
        cl = cited.lower()
        if any(v.lower() not in cl for v in f.numbers + f.orgs + f.dates) or any(s not in find_skills(cited) for s in f.skills):
            continue
        out.append(f)
    if not out:
        raise ValueError("no usable refined facts")
    return out, client.answer_source(meta)


def parse_resume(text: str, youth_id: str = "", allow_ai: bool = True) -> ParsedResume:
    raw_lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    lines: list[str] = []
    total = 0
    for ln in raw_lines:
        clean, n = redact(ln.rstrip())
        lines.append(clean)
        total += n
    facts = _rules(lines)
    method, ai_source = "rules", "rules"
    if allow_ai and os.environ.get("SEWA_PORTAL_LLM") == "1" and facts:
        try:
            facts, ai_source = _llm_refine(lines, facts, youth_id)
            method = "llm"
        except Exception:
            method = "rules"
    terms: list[str] = []
    for f in facts:
        for s in f.skills:
            if s not in terms:
                terms.append(s)
    return ParsedResume(resume_lines=lines, facts=facts, skills=to_profile_skills(terms), redactions=total, method=method, ai_source=ai_source)
