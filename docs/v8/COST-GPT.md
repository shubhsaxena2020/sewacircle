# Model cost per demo journey on the OpenAI (GPT) path: an estimate

**Headline (estimate, not a measured journey):** about **Rs 1.4 to 1.6 per demo journey** on `gpt-5.6-luna` at OpenAI list price ($0.20 per 1M input, $1.20 per 1M output), against Rs 13.9 on Claude Sonnet 5.5 (`docs/v8/COST.md`). If the organisers give a bigger model the figure is Rs 12 to 38 (table below). The organisers' model name is unknown, so the real number depends on it.

What is measured and what is not: only 2 of the 6 model flows have GPT token counts (3 live calls, one run). The other 4 flows use the Claude token counts as a stand-in. Nobody ran the full 12-call journey on GPT.

## Method

1. Where the Rs 13.9 comes from (`docs/v8/COST.md`): one "journey" is one run of the demo path with every AI step live (`docs/v8/dryrun/live.mjs`, `SEWA_LLM_MODE=live`), which makes 12 model calls: `extract` 2, `draft` 1, `voice_profile` 1, `interview_questions` 6, `interview_feedback` 1, `scam_review` 1. Tokens come from the provider `usage` field, logged per call to `llm_usage.jsonl` and summed by `ops/cost_report.py`. Price $2 / $10 per 1M tokens, USD/INR **93.0431** (RBI reference rate, 4 Dec 2026). Median of 3 journeys: 31,433 input and 8,643 output tokens, Rs 13.89.
2. This file keeps the same 12-call journey and the same 93.0431 rate, and swaps in GPT token counts where they exist and GPT prices.
3. GPT token counts: `docs/v8/gpt-walk/gpt-run1-llm_usage.jsonl` (the stage API walk, model `cx/gpt-5.6-luna` through the local 9Router gateway, 6 Dec 2026). It has 3 live calls: `extract`, `draft`, `portal_resume`. The other beats were cached or rules-only on that run. `docs/v8/openai-eval/` and `docs/extraction_gpt_5_6_luna.json` were checked and hold no token counts (quality results only). No other usage log in the repo has GPT tokens.
4. Per-call GPT tokens are multiplied by the Claude journey's call count for that flow (`extract` x2, `draft` x1).

## Per-flow table (tokens per journey, `gpt-5.6-luna` price)

| Flow | Calls | Input | Output | Source of the tokens | Rs at $0.20 / $1.20 |
|---|---|---|---|---|---|
| extract | 2 | 2,720 | 820 | **Measured GPT**, 1 call (1,360 / 410) x 2 | 0.14 |
| draft | 1 | 332 | 411 | **Measured GPT**, 1 call | 0.05 |
| voice_profile | 1 | 2,455 | 203 | Claude proxy | 0.07 |
| interview_questions | 6 | 15,616 | 5,819 | Claude proxy | 0.94 |
| interview_feedback | 1 | 2,370 | 729 | Claude proxy | 0.13 |
| scam_review | 1 | 2,419 | 180 | Claude proxy | 0.07 |
| **Total** | **12** | **25,912** | **8,162** | mixed | **1.39** |

Claude tokens here are the per-flow split of the first run in `COST.md` (31,411 / 8,308).

Range: if every flow used the Claude token counts at the GPT price, the journey is 31,411 in / 8,308 out = Rs 1.51 (with the 3-run median tokens, 31,433 / 8,643, Rs 1.55). So the estimate is **Rs 1.39 (GPT tokens where measured) to Rs 1.55 (all Claude tokens)**. `interview_questions` is 68 percent of it.

Extra, not in the 12-call journey: `portal_resume` (resume tailoring with `SEWA_PORTAL_LLM=1`) measured 713 in / 483 out on GPT, about Rs 0.07 per call. The Claude journey had no such call, so it is not added to the total.

## Price used

- Source: OpenAI developer pricing page https://developers.openai.com/api/docs/pricing (https://platform.openai.com/docs/pricing redirects there) and the model page https://developers.openai.com/api/docs/models/gpt-5.6-luna, both read 6 Dec 2026. Standard tier, prompts up to 272K tokens.
- `gpt-5.6-luna`: $0.20 input, $0.02 cached input, $1.20 output per 1M tokens (a price cut from the launch rate of $1 / $6 per OpenAI's launch post, https://openai.com/index/advancing-the-price-performance-frontier-with-gpt-5-6/, found by search, not re-read). No cached-input discount is applied here, as in the Claude figure.
- The organisers' model is unknown, so these other listed Standard prices (same page, same date) give the range. Same tokens, same 93.0431 rate; the first column uses the measured-where-available tokens, the second all-Claude tokens:

| Model | $ in / out per 1M | Rs per journey (mixed tokens) | Rs (all-Claude tokens) |
|---|---|---|---|
| gpt-6-luna | 0.10 / 0.50 | 0.62 | 0.68 |
| gpt-5.6-luna | 0.20 / 1.20 | 1.39 | 1.51 |
| gpt-5.4-mini | 0.75 / 4.50 | 5.23 | 5.67 |
| gpt-6.2-sol | 2.00 / 10.00 | 12.42 | 13.58 |
| gpt-5.6-terra | 2.00 / 12.00 | 13.93 | 15.12 |
| gpt-5.6-sol | 5.00 / 30.00 | 34.84 | 37.80 |

These are estimates for models nobody ran here: the token counts of a larger model will differ from luna's. Treat luna's row as the best-supported one and the rest as a price range only.

## Projection (arithmetic only, not a forecast)

Journeys per month times the per-journey estimate on `gpt-5.6-luna` (Rs 1.39 to 1.55). Not a deployment quote.

| Journeys per month | Rs per month on gpt-5.6-luna | Same on Claude (Rs 13.89) |
|---|---|---|
| 1,000 | Rs 1,390 to 1,550 | Rs 13,890 |
| 100,000 | Rs 1,39,000 to 1,55,000 | Rs 13,89,000 |

## Not measured

- A full 12-call journey on GPT: never run. 4 of 6 flows use Claude token counts as a stand-in; token counts differ by tokenizer.
- The GPT `draft` input (332 tokens) is much smaller than Claude's (2,509). It comes from a different run (the stage API walk, not `live.mjs`); we did not establish whether the prompt or the input differed, so the 0.05 for draft may be low. The all-Claude column covers that.
- Reasoning tokens: the OpenAI model page does not say how they are billed. We assumed they are inside `completion_tokens` (which the log records) and so priced; not verified against a bill.
- The real `api.openai.com`: no key was used, so no actual invoice. The measured calls went through a local gateway.
- The organisers' model name and price: unknown. Cache-write pricing (reported 1.25x input on a developer forum; the model page says the same) and cached-input discount: not applied.
- Retries, failed calls, longer real-user resumes, and anything beyond one scripted journey.
- Quality on GPT beyond `docs/v8/OPENAI-PATH.md`.
