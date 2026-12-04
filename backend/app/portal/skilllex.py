"""Skill lexicon: canonical skill terms, alias folding and taxonomy mapping, shared by resume parsing and matching."""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from ..taxonomy import SKILLS

_PATH = Path(__file__).resolve().parent / "data" / "skills_lexicon.json"


@lru_cache(maxsize=1)
def _lex() -> dict:
    data = json.loads(_PATH.read_text(encoding="utf-8"))
    terms = set(data["tech"]) | set(data["soft"])
    tax = dict(data["taxonomy"])
    # taxonomy labels: "Posters and graphic design" -> pieces; pieces map back to the taxonomy id
    for sid, label in SKILLS.items():
        for piece in re.split(r"[/,()]| and ", label.lower()):
            piece = piece.strip()
            if len(piece) >= 6 and " " in piece and piece not in tax:
                terms.add(piece)
                tax[piece] = sid
    return {"terms": terms, "aliases": dict(data["aliases"]), "taxonomy": tax}


def lexicon_terms() -> set[str]:
    return set(_lex()["terms"])


def canon(term: str) -> str:
    """Fold a skill term to its canonical form: alias -> canonical term -> taxonomy id when one exists."""
    t = re.sub(r"\s+", " ", term.strip().lower())
    lex = _lex()
    t = lex["aliases"].get(t, t)
    return lex["taxonomy"].get(t, t)


@lru_cache(maxsize=512)
def variants(skill: str) -> tuple[str, ...]:
    """Every lexicon term and alias that folds to ``skill`` (plus the skill itself), so a listing that says "canva" is found for
    the canonical skill graphic_design. Used to find opportunities that teach a skill."""
    lex = _lex()
    out = {skill}
    for t in lex["terms"] | set(lex["aliases"]):
        if canon(t) == skill:
            out.add(t)
    return tuple(sorted(out))


def label(term: str, lang: str = "en") -> str:
    return SKILLS.get(term, term.replace("_", " "))


@lru_cache(maxsize=1)
def _pattern() -> re.Pattern[str]:
    lex = _lex()
    words = sorted(lex["terms"] | set(lex["aliases"]), key=len, reverse=True)
    alt = "|".join(re.escape(w) for w in words)
    return re.compile(rf"(?<![a-z0-9+#])({alt})(?![a-z0-9+#])")


def find_skills(text: str) -> list[str]:
    """Lexicon terms (as written, alias-folded to the canonical TERM, not taxonomy id) found in text, in order, unique."""
    lex = _lex()
    out: list[str] = []
    for m in _pattern().finditer(text.lower()):
        term = lex["aliases"].get(m.group(1), m.group(1))
        if term not in out:
            out.append(term)
    return out


def to_profile_skills(terms: list[str]) -> list[str]:
    """Terms plus the taxonomy ids they map to (so drive matching works), unique, order kept."""
    tax = _lex()["taxonomy"]
    out: list[str] = []
    for t in terms:
        for x in (t, tax.get(t)):
            if x and x not in out:
                out.append(x)
    return out


@lru_cache(maxsize=1)
def _pattern_ci() -> re.Pattern[str]:
    return re.compile(_pattern().pattern, re.I)


def find_skill_spans(text: str) -> list[tuple[int, int, str]]:
    """Like find_skills but keeps where each hit is: (start, end, canonical TERM) with offsets into ``text`` as written (case kept),
    so a caller can quote the exact words. Repeats are kept."""
    aliases = _lex()["aliases"]
    return [(m.start(1), m.end(1), aliases.get(m.group(1).lower(), m.group(1).lower())) for m in _pattern_ci().finditer(text)]


def fold(term: str) -> str:
    """Alias -> canonical lexicon TERM (not the taxonomy id; see canon for that). Unknown terms come back lower-cased."""
    t = re.sub(r"\s+", " ", term.strip().lower())
    return _lex()["aliases"].get(t, t)
