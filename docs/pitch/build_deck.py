"""Regenerate docs/pitch/SevaSetu-pitch.pptx.

Run from anywhere:
  C:/Users/shubh/Projects/sewacircle/.venv/Scripts/python.exe docs/pitch/build_deck.py

Every number on a slide is also listed, with source and caveat, in SOURCES.md and in that slide's speaker notes.
Screenshots are real captures from docs/screens/ (nothing fabricated).
"""
# PENDING: numbers from bench/scale, fix/redteam-3, fix/openai-path branches (not merged, not measured; do not add numbers or claims until those branches land and SOURCES.md has lines for them)
from pathlib import Path
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

HERE = Path(__file__).resolve().parent
SCREENS = HERE.parent / "screens"
OUT = HERE / "SevaSetu-pitch.pptx"

BG = RGBColor(0x0A, 0x08, 0x07)
SURF = RGBColor(0x15, 0x11, 0x10)
SURF2 = RGBColor(0x2A, 0x22, 0x1C)
HAIR = RGBColor(0x3A, 0x2F, 0x26)
TEXT = RGBColor(0xF3, 0xED, 0xE2)
MUTED = RGBColor(0xB9, 0xAD, 0x9C)
AMBER = RGBColor(0xF2, 0xA9, 0x3B)
AMBER2 = RGBColor(0xFF, 0xD2, 0x7A)
OK = RGBColor(0x9F, 0xD3, 0x8A)
DANGER = RGBColor(0xFF, 0x7A, 0x66)
FONT = "Calibri"

FOOTER = ("All data synthetic \u00b7 not affiliated with InMobi, the Government of Uttar Pradesh, "
          "MY Bharat or IIIT Lucknow")

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]


def new_slide(notes, optional=False, n=None):
    s = prs.slides.add_slide(BLANK)
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = BG
    s.notes_slide.notes_text_frame.text = notes
    # footer
    tb(s, 0.5, 7.05, 10.8, 0.3, FOOTER, 11, MUTED)
    if n is not None:
        tb(s, 12.0, 7.05, 0.85, 0.3, str(n), 11, MUTED, align=PP_ALIGN.RIGHT)
    if optional:
        pill(s, 10.55, 0.35, 2.3, 0.42, "OPTIONAL SLIDE", 13)
    return s


def tb(s, x, y, w, h, text, size=20, color=TEXT, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP):
    box = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(0.05)
    tf.margin_top = tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = align
    r = p.add_run()
    r.text = text
    f = r.font
    f.size = Pt(size); f.bold = bold; f.color.rgb = color; f.name = FONT
    return box


def bullets(s, x, y, w, h, items, size=22, color=TEXT, gap=8):
    """items: list of str or (str, color) or (lead, rest) tuples marked via '|'."""
    box = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.05)
    first = True
    for it in items:
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.space_after = Pt(gap)
        if "|" in it:
            lead, rest = it.split("|", 1)
            r = p.add_run(); r.text = lead
            r.font.bold = True; r.font.color.rgb = AMBER2; r.font.size = Pt(size); r.font.name = FONT
            r = p.add_run(); r.text = rest
            r.font.color.rgb = color; r.font.size = Pt(size); r.font.name = FONT
        else:
            r = p.add_run(); r.text = it
            r.font.color.rgb = color; r.font.size = Pt(size); r.font.name = FONT
    return box


def title(s, kicker, text):
    tb(s, 0.5, 0.3, 9.8, 0.35, kicker.upper(), 14, AMBER, True)
    tb(s, 0.5, 0.65, 12.3, 0.9, text, 36, TEXT, True)


def rect(s, x, y, w, h, fill=SURF, line=HAIR):
    r = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    r.fill.solid(); r.fill.fore_color.rgb = fill
    r.line.color.rgb = line; r.line.width = Pt(1)
    r.shadow.inherit = False
    return r


def pill(s, x, y, w, h, text, size=13):
    r = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    r.fill.solid(); r.fill.fore_color.rgb = AMBER
    r.line.fill.background()
    r.shadow.inherit = False
    tf = r.text_frame
    tf.margin_top = tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
    rr = p.add_run(); rr.text = text
    rr.font.size = Pt(size); rr.font.bold = True; rr.font.color.rgb = BG; rr.font.name = FONT
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE


def pic(s, rel, x, y, w, caption=None, cap_size=13):
    p = s.shapes.add_picture(str(SCREENS / rel), Inches(x), Inches(y), width=Inches(w))
    p.line.color.rgb = HAIR; p.line.width = Pt(1)
    if caption:
        tb(s, x, y + p.height / 914400 + 0.03, w, 0.3, caption, cap_size, MUTED)
    return p


def card(s, x, y, w, h, head, big, what, caveat):
    rect(s, x, y, w, h)
    tb(s, x + 0.15, y + 0.08, w - 0.3, 0.3, head.upper(), 13, AMBER, True)
    tb(s, x + 0.15, y + 0.38, w - 0.3, 0.55, big, 26, AMBER2, True)
    tb(s, x + 0.15, y + 0.98, w - 0.3, 0.6, what, 16, TEXT)
    tb(s, x + 0.15, y + 1.62, w - 0.3, h - 1.65, "Caveat: " + caveat, 13, MUTED)


# ------------------------------------------------------------------ 1 title
s = new_slide(
    "SLIDE 1 - Title (about 8 s).\n"
    "No numbers on this slide. Say the team name, the use case and the one-line loop.\n"
    "HONESTY: 'AI reads, a solver decides, a human approves, all data is synthetic.' Do not say deployed, pilot, users.\n"
    "Provenance line (say if asked, do not contradict): SevaSetu was built as an idea-stage prototype for this event; the organisers have not "
    "stated whether code prepared before the event is allowed, and we follow whatever they say (docs/v8/JUDGE-QA.md section D 'Prepared-code rules unconfirmed'; ADR.md ADR-001).",
    n=1)
tb(s, 0.7, 1.5, 12, 0.4, "AI KAUSHAL HACKATHON 2026 \u00b7 USE CASE UC16 \u00b7 TEAM STRANGERS", 18, AMBER, True)
tb(s, 0.7, 2.05, 12, 1.4, "SevaSetu", 80, TEXT, True)
tb(s, 0.7, 3.5, 12, 0.8, "AI Youth Volunteer and Community Project Matcher", 32, AMBER2)
tb(s, 0.7, 4.7, 12, 0.7, "AI reads.  A solver decides.  A human approves.", 34, TEXT, True)
tb(s, 0.7, 5.6, 12, 0.5,
   "From a pool of willing young people to a crew that can actually run, and a record a host has checked.", 20, MUTED)

# ------------------------------------------------------------------ 2 problem
s = new_slide(
    "SLIDE 2 - Problem (about 18 s).\n"
    "Source: docs/v8/ONE-PAGER.md, section 'Problem'. No numbers.\n"
    "Say: platforms already help young people FIND volunteering. The gap is the district organiser who must turn willing people into a crew with every role filled, a backup for every critical role, and a plan for dropouts, then document who did what. Today that is a phone-call and spreadsheet job.\n"
    "Do not claim volunteering gets youth hired: JUDGE-QA.md section C says we have no evidence that it does. Our narrow claim is only that a host-verified record is something many young people lack.",
    n=2)
title(s, "The problem", "Finding volunteers is solved. Running the drive is not.")
bullets(s, 0.6, 1.9, 12, 4.6, [
    "Platforms already help young people find volunteering.|",
    "The district organiser still has to turn a pool of willing people into a crew:|  every role filled, a backup for every critical role, a plan for dropouts.",
    "Today that is a phone-call and spreadsheet job.|",
    "Afterwards, who did what?|  A young person who did the work has no record an employer or programme can check. A 17-year-old has none at all.",
], size=26, gap=18)

# ------------------------------------------------------------------ 3 user
s = new_slide(
    "SLIDE 3 - The user (about 16 s).\n"
    "Source: docs/v8/ONE-PAGER.md, 'Who it serves'. No numbers except the age floor (16+, ONE-PAGER) and 18+ for the agent (JUDGE-QA.md section C).\n"
    "Two people: the young volunteer (16+, in Uttar Pradesh in our synthetic data: Gorakhpur, Lucknow, Varanasi and others appear in the demo drives) and the district organiser / NGO. A host confirms what volunteers really did. Nothing is called verified without a host.\n"
    "Everything on screen is synthetic people, drives and organisations.",
    n=3)
title(s, "Who it serves", "A young volunteer in UP, and the organiser")
rect(s, 0.6, 1.9, 5.9, 4.7); rect(s, 6.85, 1.9, 5.9, 4.7)
tb(s, 0.85, 2.0, 5.4, 0.5, "The young person (16+)", 26, AMBER2, True)
bullets(s, 0.85, 2.6, 5.4, 3.9, [
    "Gets an explained match for drives, workshops, programmes, internships, fellowships and jobs.",
    "Sees the reason for every lock, never a hidden rule.",
    "Builds a host-checked record, even at 17.",
], size=21, gap=12)
tb(s, 7.1, 2.0, 5.4, 0.5, "The district organiser", 26, AMBER2, True)
bullets(s, 7.1, 2.6, 5.4, 3.9, [
    "Gets a READY / NOT READY verdict for a drive.",
    "If NOT READY: the exact recruit request (who, which skill, which slot, how far).",
    "The host confirms what really happened. Nothing is verified without one.",
], size=21, gap=12)

# ------------------------------------------------------------------ 4 demo beats
s = new_slide(
    "SLIDE 4 - What you will see in the live demo (about 22 s).\n"
    "Say the loop first (script-3min.md slide 4): a drive gives host-confirmed hours -> they go on a signed passport -> the agent sees what locks an internship (a missing skill or too few verified hours), enrols the youth in an open drive or workshop that closes the gap, and applies once it unlocks. Code: backend/app/portal/agent.py _close_gap and gap_candidates; demo beats 2b-2e (locked -> host confirms -> unlocked) and the agent beat. Under 18 the agent only suggests.\n"
    "Source: docs/v8/DEMO-SCRIPT.md, beat order and the time budgets in each beat heading. The full path is 5:00 at most; its cut list gets it to about 4:00. Cut order (DEMO-SCRIPT 'Cut list'): agent beat first, then what-if, then ledger click. Never cut READY/NOT READY, drop a volunteer, 'synthetic', or the scam-shield caveat.\n"
    "Say plainly which parts are live: a brand-new Hindi brief or new host notes need a live model call; the sample brief and prepared notes are saved answers (docs/HACKDAY.md 'Live vs saved AI answers'). The screen labels each AI answer as live, saved or rules.\n"
    "If the phone cannot reach the laptop, the passport QR is checked from the laptop's own browser and we do not claim a phone scan (DEMO-SCRIPT beat 4 backup).",
    n=4)
title(s, "The live demo, in order", "Beat by beat, five minutes at most, V0 first")
rows = [
    ("0", "Hook", "an organiser, willing volunteers, a task", "0:20"),
    ("1", "Brief to READY crew", "AI reads a Hindi brief; solver plans; NOT READY; a volunteer drops out", "1:10"),
    ("1b", "Evidence and ledger", "AI drafts cards; rules flag; host confirms; hash chain verifies", "0:50"),
    ("2", "Pathway", "explained match; locks say why; verified hours unlock one", "1:10"),
    ("3", "Scam shield", "held postings; badge says rules + AI check or rules-only", "0:25"),
    ("4", "Seva Passport", "signed QR, pseudonymous, no name", "0:20"),
    ("5", "Agent digest", "mandate, truth gate, one-tap withdraw", "0:35"),
]
y = 1.75
for a, b, c, t in rows:
    rect(s, 0.6, y, 12.1, 0.66, SURF)
    tb(s, 0.7, y + 0.1, 0.6, 0.45, a, 22, AMBER, True)
    tb(s, 1.35, y + 0.1, 3.0, 0.45, b, 20, TEXT, True)
    tb(s, 4.4, y + 0.12, 7.2, 0.45, c, 18, MUTED)
    tb(s, 11.6, y + 0.1, 1.0, 0.45, t, 20, AMBER2, True, PP_ALIGN.RIGHT)
    y += 0.74

# ------------------------------------------------------------------ 5 agent loop
s = new_slide(
    "SLIDE 5 - The agent loop (about 22 s).\n"
    "Say the seven AI touchpoints (8 model calls; every complete_json purpose in backend/app): 1 brief -> roles (extract), 2 host notes -> contribution cards (draft), 3 scam review of a new posting (scam_review), 4 mock interview questions and feedback (interview_questions, interview_feedback), 5 Hinglish voice -> profile (voice_profile), 6 resume reading (portal_resume), 7 tailored application lines, truth-gated (portal_tailor). Each has a rules fallback. The crew pick, eligibility, matching and schemes use no model.\n"
    "Sources: README.md and docs/v8/ARCHITECTURE.md (Backend components: Crew solver, Truth gate); docs/v8/JUDGE-QA.md section C 'Is the AI deciding who gets chosen?'.\n"
    "Say: the AI reads messy text (briefs, resumes, host notes) and drafts. A CP-SAT solver (OR-Tools) decides the roster: every must slot filled, a standby for every critical slot. A host or organiser approves. Phone, email, ID numbers and names are masked before any model call. Safety-critical roles (first aid, disaster response, driving) accept only host-checked skills.\n"
    "Every AI step has a rules fallback (ARCHITECTURE.md, LLM provider chain). The AI never picks who is chosen.\n"
    "No measured numbers on this slide.",
    n=5)
title(s, "The agent loop", "AI reads, a solver decides, a human approves")
cols = [
    ("1  AI READS", "Hindi / English / Hinglish briefs, resumes, host notes become draft roles and cards.",
     "Names, phone, email and ID numbers are masked first. Each role points at the words it came from."),
    ("2  SOLVER DECIDES", "OR-Tools CP-SAT picks the crew from people who opted in.",
     "READY = every must slot filled and a standby for every critical slot. Safety roles take host-checked skills only."),
    ("3  HUMAN APPROVES", "A host confirms every contribution. An organiser can release a hold.",
     "Nothing is called verified without a host. Hash-chained log shows edits, not truth."),
]
x = 0.6
for h, a, b in cols:
    rect(s, x, 1.85, 3.9, 4.55)
    tb(s, x + 0.2, 1.95, 3.5, 0.5, h, 22, AMBER, True)
    tb(s, x + 0.2, 2.6, 3.5, 1.7, a, 21, TEXT)
    tb(s, x + 0.2, 4.35, 3.5, 2.0, b, 18, MUTED)
    x += 4.1
tb(s, 0.6, 6.55, 12.1, 0.4, "Every AI step has a rules fallback. If no model is reachable, the screen says so.", 17, AMBER2)

# ------------------------------------------------------------------ 6 crew planner
s = new_slide(
    "SLIDE 6 - The crew planner (about 22 s). Three real captures: READY, NOT READY with recruit request, a real dropout re-plan.\n"
    "NUMBERS on this slide and their source:\n"
    "- 'READY on 7 of 10 drives': docs/EVAL_RESULTS.md, results table and 'How to read this honestly' (ready column cp_sat 0.700; bullet 'Ready drives: 7/10 for SewaCircle vs 1/10 nearest-skill and 1.5/10 random'). 95 percent paired bootstrap range [0.4, 0.9].\n"
    "- 'careful human organiser also 7/10': same file, manual_greedy row 0.700 and the line 'ties the careful-organiser baseline (manual-greedy, 7/10)'.\n"
    "- 'nearest-skill 1/10': same file, nearest_skill ready 0.100.\n"
    "- 'dropout robustness 0.760 vs 0.153': same file, robustness column, cp_sat vs nearest_skill.\n"
    "- 'fewer repeat picks than a careful organiser': delta_vs_manual_greedy repeat_pick_share -0.197 [-0.310, -0.093].\n"
    "CAVEATS to say aloud: 10 synthetic drives, 80 synthetic volunteers; intervals are descriptive; it TIES a careful organiser on ready rate (the honest claim in the file is 'as ready as a careful organiser, automatically, and fairer'); three drives are not ready for ANY method (task-04, task-05 too few eligible people; task-07 too few standbys), where the product's job is the recruit request. The harness lists 7 misses itself.\n"
    "Screens: docs/screens/v6/chapter-05-verdict.png, chapter-06-gap.png, chapter-07-dropout.png (real captures of the app, synthetic people).",
    n=6)
title(s, "V0 core: the crew planner", "READY, or NOT READY with the exact recruit request")
pic(s, "v6/chapter-05-verdict.png", 0.6, 1.7, 4.0, "READY: every essential role filled, with cover")
pic(s, "v6/chapter-06-gap.png", 4.67, 1.7, 4.0, "NOT READY: who, which skill, which slot")
pic(s, "v6/chapter-07-dropout.png", 8.74, 1.7, 4.0, "Someone drops out: live re-plan")
rect(s, 0.6, 4.7, 12.14, 2.2)
tb(s, 0.8, 4.78, 3.6, 0.9, "7 of 10", 44, AMBER2, True)
tb(s, 0.8, 5.55, 3.6, 0.8, "drives READY. A careful human organiser also 7/10; nearest-skill matching 1/10.", 15, TEXT)
tb(s, 4.6, 4.8, 4.0, 0.9, "0.760 vs 0.153", 30, AMBER2, True)
tb(s, 4.6, 5.55, 4.0, 0.8, "dropout robustness, ours vs nearest-skill. Ties the careful organiser; fewer repeat picks.", 15, TEXT)
tb(s, 8.7, 4.8, 3.9, 0.4, "CAVEAT", 13, AMBER, True)
tb(s, 8.7, 5.15, 3.9, 1.7,
   "10 synthetic drives, 80 synthetic volunteers. We tie a careful organiser, automatically and fairer. 3 drives fail for every method; there the product writes the recruit request.", 14, MUTED)

# ------------------------------------------------------------------ 7 trust
s = new_slide(
    "SLIDE 7 - Trust (about 22 s). Four guards.\n"
    "1. TRUTH GATE (docs/v8/ARCHITECTURE.md 'Truth gate', backend/app/portal/tailor.py): tailored resume lines must cite fact ids; the gate checks every number, date, organisation and skill against the cited facts; a failing line is shown red and the resume is held. Measured fabrication numbers are on slide 8.\n"
    "2. LIVE / SAVED / RULES LABELS (docs/HACKDAY.md 'Live vs saved AI answers'): every AI label follows where the answer came from. 'Read by the AI model' = live; 'saved earlier' = replayed from cache; 'Read by simple rules, no AI model' = rules. Say 'this is a saved answer', never 'live', when it is saved. Each API response carries ai_source = live | saved | rules.\n"
    "3. SCAM SHIELD (ARCHITECTURE.md 'Scam shield'; JUDGE-QA.md section A): rules hold fee/deposit-style postings; the AI adds a hold only if it can quote a verbatim span of the posting; the AI can never clear a rules hold; an organiser releases a hold with a written note. A hold is a pause, not a verdict. Numbers on slide 8.\n"
    "4. GUARDIAN CONSENT FOR UNDER-18s (docs/AGENT-PORTAL-PLAN.md rows on auto-apply and volunteer drives; docs/v8/JUDGE-QA.md section C; backend/app/portal/agent.py lines 230-232 and 546-547): the personal agent is 18+ only with an opt-in mandate; under 18 it only suggests and queues, a person taps to apply, and the application is refused (403) without guardian consent on file. Rule minor_without_guardian_consent blocks evidence cards for minors without consent (backend/app/evidence/rules.py).\n"
    "Do NOT say 'compliant' (e.g. with the DPDP Act). The plan file cites DPDP s.9 as the reason for the design; we have not been audited.",
    n=7)
title(s, "Trust, by design", "Four guards, each visible on screen")
quad = [
    ("TRUTH GATE", "Every tailored resume line cites the facts behind it. A number, date, organisation or skill not in those facts is held in red, and the resume is never sent."),
    ("LIVE / SAVED / RULES LABELS", "Each AI answer says where it came from: live model, saved earlier, or simple rules. No label, no claim."),
    ("SCAM SHIELD", "Rules hold fee and deposit postings. The AI can add a hold with a quote from the posting, never clear one. An organiser releases a hold with a note."),
    ("GUARDIAN CONSENT, UNDER 18", "The agent is 18+ only. Under 18 it only suggests; a person taps, and the application is refused without guardian consent on file."),
]
pos = [(0.6, 1.8), (6.75, 1.8), (0.6, 4.35), (6.75, 4.35)]
for (h, t), (qx, qy) in zip(quad, pos):
    rect(s, qx, qy, 6.0, 2.4)
    tb(s, qx + 0.2, qy + 0.1, 5.6, 0.4, h, 18, AMBER, True)
    tb(s, qx + 0.2, qy + 0.6, 5.6, 1.8, t, 20, TEXT)

# ------------------------------------------------------------------ 8 measured numbers
s = new_slide(
    "SLIDE 8 - Measured numbers, with their caveats (about 34 s). Every figure below is from a committed file; all are SYNTHETIC data.\n"
    "CREW (also slide 6): docs/EVAL_RESULTS.md (cp_sat ready 0.700, nearest_skill 0.100, manual_greedy 0.700; 'How to read this honestly'). Caveat: n=10 synthetic drives, ties a careful organiser.\n"
    "SCAM SHIELD: backend/eval/scam/BLIND3_RESULT.md results table (rules only recall 0.400 (0.20-0.64), hybrid recall 1.0 (0.80-1.0), hybrid precision 0.938, 15/1/0/14) and backend/eval/scam/BLIND4_RESULT.md results table (rules only recall 0.800 (0.55-0.93), hybrid recall 1.0, precision 1.0, 15/0/0/15). Also docs/v8/JUDGE-QA.md section A. SAY: the hybrid held every scam on both sets, and wrongly held 1 of the 30 legitimate postings (set 3, a government notice with an exam fee); rules alone caught 40 percent on the first and 80 percent on the second; so the AI layer matters and with no model reachable we fall back to rules and say so. CAVEATS: 2 sets x 30 postings, all synthetic, written by LLMs (set 3 by a Claude model, the same family as the classifier, so probably optimistic; set 4 by GPT-family cx/gpt-5.6-luna, which still writes stereotyped scams); the judge on both was Claude; a different-family judge is not done; set 4 has 4 Hindi cases, all scams, so no Hindi legitimate negatives; hybrid had 1 false positive on set 3 (a government notice with an exam fee; by design the AI cannot release a rules hold); recall 1.0 means 'at least about 0.80' at 95 percent; both sets are spent. Do NOT quote one hybrid number without the rules-only number beside it.\n"
    "FABRICATION: backend/eval/portal/results/tailor-2026-12-05.md and docs/EVAL_RESULTS.md Table 1. Rules path with gate 0.0 percent (0/157 DEV lines, 0/80 BLIND lines); naive LLM prompt 32.0 percent (57/178) DEV and 37.4 percent (64/171) BLIND. CAVEATS: the gate-path zeros are on 48 (DEV) + 21 (BLIND) pairs; the LLM rows (naive and prompt-only) are 12 + 12 pairs, ONE model (Claude Sonnet 5.5), temperature 0; all synthetic profiles; a zero means none in the sample, not zero in general (rule of three: upper bound near 3 percent on 110 lines); the checker is rule-based and shares the notion of claim with the gate; the naive rate is mostly generic-word embellishment ('community' in 30 of 57 flagged DEV lines), only a few invented numbers or names; the gate also rejected 7 lines the checker finds traceable (false holds). ATS keyword coverage did NOT improve on the synthetic set (0.139 to 0.139 DEV, 0.127 to 0.127 BLIND): do not claim an ATS gain.\n"
    "MATCH: docs/EVAL_RESULTS.md 'Pathway match' table: precision@10 0.6375 DEV, 0.6571 BLIND (after); 0 ineligible ranked as open. docs/v8/JUDGE-QA.md section B. CAVEATS: 24 synthetic profiles (DEV 16, BLIND 8, so one item moves BLIND by about 0.01); rubric labels share assumptions with the engine; ceiling about 0.70; proxy numbers, not user outcomes.\n"
    "LATENCY (strip at the bottom): docs/v8/TIMINGS-LIVE.md, '2026-12-05 update' table, live mode n=2 per variant, one machine, dev build: evidence AI part filled 4.6 and 5.6 s; interview score AI part 7.3 and 8.8 s; rules-based first content 0.17 and 0.23 s (evidence preview) and 0.47 and 1.02 s (interview score). Say: the AI tip still takes about 5 to 9 s live; only the first useful content is fast, and the screen says the AI part is coming. Interview-open is no faster when opened immediately (6.6 to 7.1 s).\n"
    "READINESS (docs/v8/REHEARSAL.md, 'Rehearsal 2' timings table, 5 Dec 2026 evening, fresh local clone, same laptop, real model): ops/start.ps1 -Stage from launch to 'All automatic checks green' 22 s; the stage path walked by frontend/scripts/walk-stage.mjs 35.3 s, 20 steps, 0 problems (machine-paced, not the human-paced 5-minute run, which that rehearsal did not include); offline kit build (ops/make-kit.ps1) 40 s; offline install from the kit 82 s with the network blocked for that shell. Not verified: Windows Firewall prompt for a new venv, Sugandhi's laptop (kit needs Python 3.13, Windows x64), a phone scan, Chrome hardware acceleration. A fresh GitHub clone did not finish (about 26 KB/s, repo about 400 MB), so none of these timings include a venue-speed clone.\n"
    "Not measured (docs/v8/JUDGE-QA.md section E): real-user outcomes, field impact, real-world scam recall, scam shield with a non-Claude judge, ATS gain on real resumes, live OpenAI-model results.",
    n=8)
title(s, "Measured, and what each number does not show", "All synthetic data, small sets, caveats on the slide")
cw, ch = 6.0, 2.45
card(s, 0.6, 1.65, cw, ch, "Scam shield, two blind sets of 30",
     "Hybrid held 15/15 scams on both",
     "Rules alone caught only 40% (set 3) and 80% (set 4).",
     "written and judged by LLMs (Claude judge); set 4 has no Hindi legitimate cases; 1 false hold in 30 legit postings (1/15 on set 3, 0/15 on set 4); no model means rules-only.")
card(s, 6.75, 1.65, cw, ch, "Truth gate vs naive AI rewrite",
     "0/157 and 0/80  vs  32.0% and 37.4%",
     "Fabricated lines: shipped path with gate vs a naive LLM prompt (DEV, BLIND).",
     "gate 48+21 pairs, naive 12+12, one model; zero = none in sample; naive rate mostly generic words; no ATS gain.")
card(s, 0.6, 4.2, cw, ch - 0.2, "Opportunity match, 24 profiles x 34 opportunities",
     "precision@10 0.64 DEV / 0.66 BLIND",
     "0 ineligible shown as open.",
     "rubric shares assumptions with the engine; BLIND is 8 profiles; proxy, not outcomes.")
rect(s, 6.75, 4.2, cw, ch - 0.2)
tb(s, 6.9, 4.28, cw - 0.3, 0.3, "LATENCY, LIVE MODEL (N=2 RUNS, DEV BUILD)", 13, AMBER, True)
tb(s, 6.9, 4.6, cw - 0.3, 0.9, "The AI tip still takes about 5 to 9 s. Only the first useful content is fast (under about 1 s, rules).", 18, TEXT)
tb(s, 6.9, 5.65, cw - 0.3, 0.5, "Caveat: one machine, one network, dev build.", 13, MUTED)
tb(s, 0.6, 6.5, 12.1, 0.5, "Crew planner (slide 6): READY 7/10, ties a careful organiser.  Not measured: real users, field impact, real-world scam recall.", 15, AMBER2)

# ------------------------------------------------------------------ 9 roadmap
s = new_slide(
    "SLIDE 9 - Roadmap (about 13 s). Decided vs not decided, step by step: docs/v8/PATH-TO-PRODUCTION.md. Each item is a limit the repo already states; nothing here is a promise of delivery dates.\n"
    "Sources: docs/v8/JUDGE-QA.md section D 'Known limits' and section E 'Numbers we do not have'; docs/v8/ARCHITECTURE.md 'Not in this architecture'; docs/v8/ONE-PAGER.md 'What is honestly not done'.\n"
    "- Real authentication: today X-Demo-Role is a header switch and youth_id is a browser-made id (JUDGE-QA D; ARCHITECTURE).\n"
    "- Asymmetric signing for the passport (Open Badges 3.0 / W3C Verifiable Credentials); today HMAC, only our server verifies, default key is a demo key (JUDGE-QA D).\n"
    "- Scan the QR on a real phone: not done yet (JUDGE-QA D; HACKDAY 30-second phone test).\n"
    "- Different-family judge and human-written scam sets (BLIND3/BLIND4 caveats); a harder independently written extraction set (PROJECT_REPORT caveat, JUDGE-QA B).\n"
    "- A field pilot with a real district organiser: none done; no real-user outcome measured (ONE-PAGER).\n"
    "- Live OpenAI-model calls untested before the event (JUDGE-QA D).\n"
    "VENUE PLAN (docs/v8/RUN_SHEET.md; docs/v8/REHEARSAL.md 'Breaks found' 1): install on both laptops at home beforehand; the venue needs only git pull; the USB kit (ops/make-kit.ps1, then setup.ps1 -Offline -Kit) is the backup, 82 s offline in rehearsal 2. If a judge asks what happens without internet: the stage path and saved answers run from the laptop, and the screen says saved or rules, never live.\n"
    "Provenance: idea-stage prototype built for this event; prepared-code rules unconfirmed by the organisers (ADR-001); we follow whatever they say.",
    n=9)
title(s, "Roadmap", "What we fix next, and what we have not done")
tb(s, 0.6, 1.75, 6, 0.4, "NEXT", 16, AMBER, True)
bullets(s, 0.6, 2.2, 6.0, 4.5, [
    "Real login|  instead of a demo role switch",
    "Passport signed with public keys|  (Open Badges 3.0 / W3C VC), not a shared HMAC key",
    "Scan the QR on a real phone|  (not done yet)",
    "A pilot with one real district organiser|",
], size=21, gap=12)
tb(s, 6.85, 1.75, 6, 0.4, "STILL UNPROVEN", 16, AMBER, True)
bullets(s, 6.85, 2.2, 5.9, 4.5, [
    "No field pilot, no real-user outcome measured.|",
    "Scam sets written by LLMs, judged by Claude;|  a human-written set and a different-family judge are next.",
    "Live OpenAI calls untested|  before the event.",
    "Idea-stage prototype for this event;|  prepared-code rules unconfirmed by the organisers, we follow their ruling.",
], size=21, gap=12)

# ------------------------------------------------------------------ 10 team
s = new_slide(
    "SLIDE 10 - Team and close (about 12 s).\n"
    "Team of two (team update of 5 Dec 2026): Shubh Saxena and Sugandhi Agrawal, team Strangers, Kanpur. Roles from the same update: Shubh = lead, AI, code and merge, drives the demo; Sugandhi = pitch, QA and judge questions (docs/HACKDAY.md 'Who owns what').\n"
    "Close with the loop and the honesty line: AI reads, a solver decides, a human approves, all data is synthetic; not affiliated with MY Bharat, the UP government, InMobi or IIIT Lucknow. Complement, not replacement, to MY Bharat (ADR.md ADR-002): we found no organiser-side team formation on its official pages, 'not found, not proof of absence'.\n"
    "No numbers on this slide.",
    n=10)
title(s, "Team Strangers", "Two people, one loop")
team = [("Shubh Saxena", "Lead: AI, code, demo"), ("Sugandhi Agrawal", "Pitch and QA")]
x = 0.6
for nm, role in team:
    rect(s, x, 1.95, 5.95, 2.3)
    tb(s, x + 0.1, 2.3, 5.75, 0.7, nm, 32, AMBER2, True, PP_ALIGN.CENTER)
    tb(s, x + 0.1, 3.2, 5.75, 0.6, role, 22, TEXT, False, PP_ALIGN.CENTER)
    x += 6.15
bullets(s, 0.6, 4.7, 12.1, 2.2, [
    "A complement to MY Bharat, DYOs and NSS, not a replacement:|  an organiser-side crew planner and a host-verified record.",
    "Nothing is verified without a host. All data is synthetic.|",
], size=22, gap=12)

# ------------------------------------------------------------------ 11 OPTIONAL pathway
s = new_slide(
    "OPTIONAL SLIDE 11 - Full portal: the pathway (put after slide 6 for a 'full portal' emphasis; skip for 'core V0').\n"
    "Sources: docs/v8/ONE-PAGER.md items 5-6; docs/v8/DEMO-SCRIPT.md beat 2 and beat 4; docs/screens/pathway-real/02-pathway.png, 08-internship-unlocked.png, 09-passport.png (real captures).\n"
    "Say: the pitch word is 'pathway', not 'portal' (DEMO-SCRIPT beat 2). Volunteering is the way in; the host-verified record unlocks other opportunity types through one explained percent match; a locked row says why and is never hidden or traded against the score. A what-if view re-runs the same match engine on a copy to show what one more skill or some verified hours would open (ARCHITECTURE.md 'What-if'). Seva Passport: signed, QR-verifiable summary of confirmed hours, pseudonymous label only, no name; HMAC, so only our server verifies; the QR has not been scanned on a real phone yet (JUDGE-QA D).\n"
    "Real-capture numbers visible in the screens (8 verified hours, 71 percent for the sample internship) are demo data, not claims; do not quote them. The unlock threshold shown (8 hours) is the organiser-set minimum in the sample data (DEMO-SCRIPT beat 2b).\n"
    "DO NOT claim volunteering gets youth hired (JUDGE-QA C).",
    optional=True, n=11)
title(s, "Full portal \u00b7 pathway", "Volunteering opens the next door; every lock says why")
pic(s, "pathway-real/02-pathway.png", 0.6, 1.7, 4.0, "Six opportunity types, one explained match")
pic(s, "pathway-real/08-internship-unlocked.png", 4.67, 1.7, 4.0, "Host-confirmed hours unlock an internship")
pic(s, "pathway-real/09-passport.png", 8.74, 1.7, 4.0, "Seva Passport: signed QR, no name")
bullets(s, 0.6, 4.7, 12.1, 2.2, [
    "Locked is never hidden|  and never traded against the score. A what-if view shows what one more skill or verified hours would open.",
    "Seva Passport is HMAC-signed:|  only our server can verify. The QR has not yet been scanned on a real phone.",
], size=20, gap=10)

# ------------------------------------------------------------------ 12 OPTIONAL breadth
s = new_slide(
    "OPTIONAL SLIDE 12 - Full portal: more of the breadth (interview practice, schemes, team-up, voice profile, personal agent, scam shield for organisers).\n"
    "Screens: docs/screens/interview/01-questions-with-sources.png, docs/screens/schemes/01-groups.png, docs/screens/teams/01-teams-formed.png (real captures, synthetic people).\n"
    "TEAM-UP NUMBER (docs/TEAMS-EVAL.md, section 'Claim', line 42, and 'Caveats'): say exactly 'the team solver is at least as good as greedy always (by construction: a guard returns greedy if the solver result is worse), and strictly better in 6 of 6 scenarios'. CAVEATS to say: synthetic pools of 12 to 96 youth, 3 seeds each; the solver ended on the time limit (FEASIBLE), not proven optimal, in 15 of 18 runs; the guarantee covers only fully-covered teams and covered pairs, and on lower-priority balance metrics (district, experienced spread) it can be worse than greedy; the metrics check the product's own rules, not whether teams work well together; no human or outcome study. Do not say optimal.\n"
    "INTERVIEW PRACTICE: questions come from the posting and the person's own record; the AI tip takes about 7 to 9 s live (docs/v8/TIMINGS-LIVE.md 2026-12-05 table, interview score AI part 7.3 and 8.8 s, n=2); the score and rubric come from rules first (0.47 and 1.02 s).\n"
    "SCHEMES: rules, no model (TIMINGS-LIVE.md row 24 'none (rules, no model)'); SCHEMES-DATA.md holds the data notes. We make no accuracy claim for schemes.\n"
    "VOICE PROFILE: docs/VOICE-EVAL.md: 42 chips over 16 self-written utterances, 0 failing the strict gate, precision judged by hand 42/42. CAVEATS: our own dev set (not blind), one model, one run, real browser microphone not tested. Prefer not to quote this one on stage.\n"
    "PERSONAL AGENT: 18+, opt-in mandate (types, pay, excluded organisations, up to 30 days, capped per day), every action in a morning digest with one-tap withdraw (JUDGE-QA C). On the real backend the red 'held' line is not reachable in the digest; it exists only in mock mode (DEMO-SCRIPT beat 5c).",
    optional=True, n=12)
title(s, "Full portal \u00b7 more of the breadth", "Interview practice, schemes, and team-up")
pic(s, "interview/01-questions-with-sources.png", 0.6, 1.7, 4.0, "Interview practice: questions cite the posting")
pic(s, "schemes/01-groups.png", 4.67, 1.7, 4.0, "Schemes check: rules, no model")
pic(s, "teams/01-teams-formed.png", 8.74, 1.7, 4.0, "Team-up: CP-SAT forms balanced teams")
bullets(s, 0.6, 4.7, 12.1, 2.3, [
    "Team-up solver is at least as good as greedy always, and strictly better in 6 of 6 scenarios.|",
    "Caveat: synthetic pools; feasible, not proven optimal, in 15 of 18 runs.|  Interview AI tip takes about 7 to 9 s live.",
    "Also in the portal:|  Hinglish voice profile, personal agent (18+, opt-in, one-tap withdraw).",
], size=19, gap=8)

prs.save(OUT)
print("wrote", OUT)
