# Why beat 1f said "saved earlier" on an empty cache (6 Dec 2026)

Observation (`bench/gpt-stage-walk`, `docs/v8/TIMINGS-GPT.md` note A): empty cache, `record` mode, one live `extract` call logged before beat 1f, and 1f showed "AI model answer (saved earlier)" after 1.9 s.

## Trace (read from code; the run itself was not repeated, no model calls made)
- The label comes from `answer_source(meta)` in `backend/app/llm/client.py`: `saved` when `meta["cached"]`, else `live`. `cached` is true for any cache-file hit, including a file written seconds ago.
- The Console badge is `extraction.cached && t("cached")` in `frontend/src/Console.tsx`, text "AI model answer (saved earlier)".
- The first extract is not from the Console. `frontend/src/Story.tsx` (the `/` page, loaded by beat 0) runs `api.extract(task.brief_text)` in an effect as soon as the task loads, to highlight source phrases. That is the same task-01 brief the Console "Hindi sample" button loads (`site.brief_text`), so it is the identical prompt and the same cache key. With a cold cache that page-load call was the one live `extract` (9.0 s, in `llm_usage.jsonl`). Beat 1f then hit the entry just written.
- This also explains the slow 1d/1e (6.7 / 6.9 s): the Story page's model call and the page's other requests were in flight during those beats. (Inferred from code order, not measured separately.)

## Verdict: B, plus a small honesty gap
- The answer genuinely came from the cache, so "saved" is accurate and must not become "live".
- But "saved earlier" implied an entry from a previous session. It had been produced live by this same server process moments before. The wording was misleading.

## Change
- `client.py` records which cache files this process wrote live (`_WRITTEN_THIS_RUN`). A later hit on one returns `meta["fresh"] = True`.
- `ExtractionResult.reused_this_run` (additive, default false) carries it. `ai_source` stays `saved`, so nothing treats it as live, and the offline-drill / replay checks are unchanged (in replay nothing is written by the process, so the flag is always false).
- Console badge shows "AI model answer (made a moment ago, reused)" / "AI मॉडल का उत्तर (अभी कुछ देर पहले बना, दोबारा इस्तेमाल)" when the flag is set, otherwise the old "saved earlier".
- Boundary is the server process start. There is no stage/demo reset hook that clears it; restarting the backend (what `start.ps1 -Stage` does) starts a new run.
- Scope: only the extract badge. Other flows (draft, resume, interview, voice) still say "saved earlier" for a same-run reuse; they are not hit by a page-load prefetch.

## Cost note
Opening the Story page fires a real `extract` model call on a cold cache (9 s on GPT). Not changed (it feeds the phrase highlighting); `prewarm.ps1` removes it for the demo brief.

## Prewarm facts (`ops/prewarm.py`, `ops/demo-inputs.json`)
- Extract: warms task index 0 `brief_text`, the same text as both the Hindi sample and the Story prefetch.
- Sample notes: warms the `evidence.host_notes` that the Console "Use sample notes" button fills (locked by `sampleNotes.test.ts`).
- Resume: uploads `frontend/scripts/fixtures/sample-resume.txt` with the stage profile, the same fixture `walk-stage.mjs` uses. It calls the running backend, so the model call is only warmed if that backend has `SEWA_PORTAL_LLM=1` (prewarm.py says "no model unless SEWA_PORTAL_LLM=1"); `start.ps1 -Stage` sets it.
- Cache keys include the model name, so prewarm must run against a backend configured with the stage model. A Claude-warmed cache does not serve GPT.
