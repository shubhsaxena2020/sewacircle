# Voice / Hinglish profile builder: one live model run on the dev utterances

**What:** the 16 dev utterances in `backend/tests/test_voice.py` (`DEV`) went through the real provider chain once on 5 Dec 2026:
- model `cc/claude-sonnet-5-5` via 9Router, `SEWA_LLM_MODE=record`, not a fake model
- the mix is Hinglish, Devanagari Hindi and English, including an injection sentence, a phone number, an empty case, and 5 negation/learning cases

The answers are cached in `backend/data/llm_cache/voice_profile-*`, so `SEWA_LLM_MODE=replay` reproduces them. Script: `backend/eval/voice/live_dev.py`.

**Findings from the first pass (before fixes):**
- The span gate held: every kept model chip quoted the youth's words literally. The strict, byte-for-byte check that `confirm` uses passed on all of them.
- The model paraphrased 5 spans, and the gate rightly refused them. Examples: "Tailoring" quoting "सिलाई"; "Class 12 pass" quoting "बारहवीं पास" (a "12" the youth did not write); "Computer use" quoting "computer aata hai"; "Excel (currently learning)".
- The gate's language check only compared the value with the *first* language named in the span, so "I speak Hindi and English" lost English.
- **A real bug for judges:** the rules reader's own "Class 12" chip from "बारहवीं" failed the strict number check, so confirm returned 422 for that Hindi sentence even in rules-only mode.

**Fixes (same branch):**
1. Language check: any language named in the span may match.
2. Rules top-up: if the model answered, rules chips are added where the model has no chip of the same kind over the same words.
3. Education: a level the words spell ("बारहवीं") is not treated as an invented number. A model label like "BCA (pursuing)" or "Graduation completed" gets its level from the words (ug_student / graduate).
4. Negation and learning are scoped to the chip's own clause, for both readers. "Excel nahi aata", "I don't know Excel", "मुझे Excel नहीं आता", "English nahi aati" and "Excel seekh raha hoon" make no skill or language chip.

**After the fixes (same cached answers, replayed):**
- 42 chips over the 16 utterances. 0 fail the strict confirm gate, and 0 forbidden chips appear.
- **Chip precision by hand: 42/42.** That is 34 model chips plus 8 rules top-ups: tutoring ×3, English, computer basics, Class 12, sewing.
- The two no-skill utterances give no chips: "hello how are you today", and "abhi Excel seekh raha hoon" (learning).

**Caveats:**
- 16 utterances, written by us (dev set, not blind). The precision judgement is our own reading against the labels in the test file.
- One model, one run.
- Rules negation is clause-scoped: "I don't know Excel and Tally" splits at "and", so Tally would still be read. The youth removes it before confirm.
- The real browser microphone was not tested, only a stub. Chrome's speech recognition sends audio to the browser vendor's service, and the UI says so.
