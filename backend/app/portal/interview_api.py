"""HTTP surface of the mock interview (prefix /api/portal/interview). Practice is READ-ONLY on everything the product keeps: it reads the
posting, the profile and the verified record, and writes nothing (attempts live in the browser). Gated by the ``practise_interview``
capability (youth-facing roles; same X-Demo-Role switch as every portal route, a demo switch and not authentication)."""
from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import trust
from . import interview, profiles, record as record_mod, seed
from .api import _require
from .models import Opportunity, Profile, VerifiedRecord

router = APIRouter(prefix="/api/portal/interview", tags=["interview"])


class QuestionsReq(BaseModel):
    youth_id: str = Field(min_length=1, max_length=64)
    opportunity_id: str = Field(min_length=1, max_length=120)


class OpenReq(QuestionsReq):
    defer_ai: bool = False        # True: answer with the rules questions now (or the precomputed polished set) and let the browser ask POST /questions/ai


class ScoreReq(QuestionsReq):
    question_id: str = Field(min_length=1, max_length=160)
    answer: str = Field(max_length=interview.MAX_ANSWER_CHARS)
    lang: Literal["en", "hi"] = "en"
    defer_ai: bool = False        # True: answer with the rules score now and let the browser ask POST /score/ai for the coach's tips


def _context(req: QuestionsReq) -> tuple[Opportunity, Profile, VerifiedRecord]:
    prof = profiles.get_profile(req.youth_id)
    if not prof:
        raise HTTPException(404, "no profile for this youth_id: upload a resume first")
    opp = seed.get_opportunity(req.opportunity_id)
    if not opp:
        raise HTTPException(404, "unknown opportunity")
    if req.opportunity_id in trust.held_ids():            # held or scam-flagged: never practise on (or read) a posting under review
        raise HTTPException(404, "this posting is on hold for review")
    if opp.hazardous and prof.age < 18:
        raise HTTPException(404, "this opportunity is not available for your age")
    return opp, prof, record_mod.get_record(req.youth_id)


def _blocked(on: bool) -> dict[str, Any]:
    """The reason the screen shows where an AI answer would be: ``ai_blocked`` {code, en, hi}, or null when the model may be used."""
    return {"ai_blocked": dict(interview.AI_BLOCKED) if on else None}


def _questions_body(opp: Opportunity, rec: VerifiedRecord, qs: list[dict[str, Any]], ai_source: str, blocked: bool, ai_pending: bool) -> dict[str, Any]:
    return {**_blocked(blocked), "opportunity": {"id": opp.id, "type": opp.type, "title": opp.title}, "questions": [interview.public_question(q) for q in qs],
            "has_record": bool(rec.entries), "generated_by": "rules+ai" if ai_source != "rules" else "rules", "ai_source": ai_source, "ai_pending": ai_pending, "private": True,
            "note": {"en": interview.NOTE_EN, "hi": interview.NOTE_HI},
            "rubric": [{"key": k, "max": m, "label": {"en": interview.DIM_LABEL[k][0], "hi": interview.DIM_LABEL[k][1]}} for k, m in interview.DIMS.items()]}


@router.post("/questions")
def post_questions(req: OpenReq, demo_role: str = Depends(_require("practise_interview"))) -> dict[str, Any]:
    """4-6 questions, each citing its posting field or verified-record fact. Rules always; the model may only reword the text.
    ``defer_ai``: phase 1 of 2. A polish already precomputed for this exact input is returned at once (``ai_source`` live/saved); otherwise the rules
    questions with ``ai_pending`` true, and the browser asks POST /questions/ai for the polished set (same ids, only the text differs)."""
    opp, prof, rec = _context(req)
    blocked = interview.ai_blocked(prof)                  # under 18 and no guardian consent: the rules questions only, the model is never called
    draft = interview.build_questions(opp, rec)
    if blocked:
        return _questions_body(opp, rec, draft, "rules", True, False)
    if req.defer_ai:
        hit = interview.peek_polished(opp, draft)
        if hit is not None:
            return _questions_body(opp, rec, hit[0], hit[1], False, False)
        return _questions_body(opp, rec, draft, "rules", False, interview.ai_enabled())
    qs, ai_source = interview.polish_questions(opp, draft)
    return _questions_body(opp, rec, qs, ai_source, False, False)


@router.post("/questions/ai")
def post_questions_ai(req: QuestionsReq, demo_role: str = Depends(_require("practise_interview"))) -> dict[str, Any]:
    """Phase 2 of 2: the model-polished set for the same input as phase 1 (the model call, or the precomputed answer, waiting for one still running).
    ``ai_source`` is live/saved when the model reworded the text, "rules" when it did not (model off or failed): then these are the rules questions."""
    opp, prof, rec = _context(req)
    blocked = interview.ai_blocked(prof)
    draft = interview.build_questions(opp, rec)
    if blocked:
        return _questions_body(opp, rec, draft, "rules", True, False)
    qs, ai_source = interview.polish_questions(opp, draft)
    return _questions_body(opp, rec, qs, ai_source, False, False)


@router.post("/score")
def post_score(req: ScoreReq, demo_role: str = Depends(_require("practise_interview"))) -> dict[str, Any]:
    """Score one typed or spoken answer (a transcript is just text). Rules score always; the model may add tips and a comment."""
    opp, prof, rec = _context(req)
    q = interview.find_question(opp, rec, req.question_id)
    if q is None:
        raise HTTPException(404, "unknown question for this opportunity")
    base = interview.score_answer(q, req.answer)
    if interview.ai_blocked(prof):
        return {"question_id": q["id"], "private": True, **base, "feedback_by": "rules", "ai_source": "rules", "ai_pending": False, **_blocked(True)}
    if req.defer_ai:                                      # phase 1 of 2: rules score and rubric now, labelled "rules" until the coach answers
        return {"question_id": q["id"], "private": True, **base, "feedback_by": "rules", "ai_source": "rules",
                "ai_pending": interview.ai_enabled() and bool(req.answer.strip())}
    return {"question_id": q["id"], "private": True, **interview.llm_feedback(q, req.answer, base)}


@router.post("/score/ai")
def post_score_ai(req: ScoreReq, demo_role: str = Depends(_require("practise_interview"))) -> dict[str, Any]:
    """Phase 2 of 2: the AI coach's tips and comment for the same answer (the model call). Same body as /score; the score and rubric are the
    rules' and are identical to phase 1. ``ai_source`` is live/saved when the model answered, "rules" when it did not (model off or failed)."""
    opp, prof, rec = _context(req)
    q = interview.find_question(opp, rec, req.question_id)
    if q is None:
        raise HTTPException(404, "unknown question for this opportunity")
    base = interview.score_answer(q, req.answer)
    if interview.ai_blocked(prof):
        return {"question_id": q["id"], "private": True, **base, "feedback_by": "rules", "ai_source": "rules", "ai_pending": False, **_blocked(True)}
    return {"question_id": q["id"], "private": True, **interview.llm_feedback(q, req.answer, base), "ai_pending": False}
