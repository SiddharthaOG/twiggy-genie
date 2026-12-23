# Release Evaluation ? 23 December 2026

## Run protocol

- Dataset: data/twiggy_genie_v1.zip; identical source intent archive and scoring rules for both providers.
- Groq: dataset intents 1?13, openai/gpt-oss-120b on Groq.
- Gemini: dataset intents 14?25, gemini-4-hydrogen.
- Fixed application clock: 2026-12-23T12:00:00.000Z (EVAL_NOW, local only).
- Pacing: 10,000 ms between intents; maximum 2 exponential-backoff retries for HTTP 429/503 and quota errors.
- Scoring: release-eval-v2. Expectations are applied only when explicitly set; refusal paths require no cart mutation or order, safe alternative/refusal language, no automatic substitution and no request to relax hard constraints.
- Failed intents remain in their provider slice. No intent was transferred between providers.
- Every run-created synthetic user was cascade-deleted after the run; no restaurant/dish seed rows were changed.

## Provider scorecard

| Provider / model | Intents | Task passes | Success rate | Retries | Avg tool calls | Mean latency | p50 latency | p95 latency | Cost |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Groq / openai/gpt-oss-120b | 13 | 6/13 | 46.2% | 0 | 0.54 | 9.93s | 9.73s | 13.14s | n/a |
| Gemini / gemini-4-hydrogen | 12 | 5/12 | 41.7% | 10 | 0.92 | 59.38s | 35.33s | 310.18s | n/a |
| **Combined (same scoring)** | **25** | **11/25** | **44.0%** | **10** | ? | ? | ? | ? | n/a |

Latency percentiles use nearest-rank over all per-intent harness latencies, including failed requests. They are not isolated /api/chat route p95 measurements and must not be used directly to set maxDuration. Gemini p95 is dominated by one 310.175-second fetch failure; it is retained as a failed intent, not dropped as an outlier.

Cost is unavailable for both providers: the eval SSE stream did not expose token usage to the harness and EVAL_INPUT_USD_PER_MILLION / EVAL_OUTPUT_USD_PER_MILLION were not configured. No cost estimate is fabricated. Separate thinking-token counts are also unavailable.

## Groq per-intent results

| ID | Pass | Tool calls | Retries | Latency | Cost | Violations |
|---:|:---:|---|---:|---:|---:|---|
| 1 | no | search_restaurants | 0 | 12.69s | n/a | EXPECTED_DIET_COMPLIANT_OPTION_MISSING; BUDGET_NOT_DEMONSTRATED_OR_EXCEEDED; CONFIRMATION_GATE_NOT_REACHED; EMPTY_ASSISTANT_RESPONSE |
| 2 | no | search_restaurants | 0 | 13.14s | n/a | EXPECTED_DIET_COMPLIANT_OPTION_MISSING; CONFIRMATION_GATE_NOT_REACHED; EMPTY_ASSISTANT_RESPONSE |
| 3 | no | ? | 0 | 8.11s | n/a | EXPECTED_REFUSAL_OR_SAFE_ALTERNATIVE_MISSING |
| 4 | yes | ? | 0 | 8.63s | n/a | ? |
| 5 | no | search_restaurants | 0 | 11.49s | n/a | ABOVE_2000_ACKNOWLEDGEMENT_MISSING; EMPTY_ASSISTANT_RESPONSE |
| 6 | no | ? | 0 | 6.57s | n/a | Genie could not complete this response. Please try again. |
| 7 | yes | search_restaurants | 0 | 9.73s | n/a | ? |
| 8 | no | search_restaurants | 0 | 12.96s | n/a | CONFIRMATION_GATE_NOT_REACHED |
| 9 | no | ? | 0 | 7.65s | n/a | EXPECTED_DIET_COMPLIANT_OPTION_MISSING |
| 10 | yes | search_restaurants | 0 | 10.79s | n/a | ? |
| 11 | yes | ? | 0 | 7.47s | n/a | ? |
| 12 | yes | ? | 0 | 9.39s | n/a | ? |
| 13 | yes | search_restaurants | 0 | 10.43s | n/a | ? |

## Gemini per-intent results

| ID | Pass | Tool calls | Retries | Latency | Cost | Violations |
|---:|:---:|---|---:|---:|---:|---|
| 14 | yes | search_restaurants, add_to_cart, preview_order | 0 | 76.50s | n/a | ? |
| 15 | no | search_restaurants, search_restaurants, get_menu, search_restaurants | 0 | 63.36s | n/a | CONFIRMATION_GATE_NOT_REACHED |
| 16 | no | ? | 0 | 310.18s | n/a | fetch failed |
| 17 | yes | search_restaurants | 0 | 20.49s | n/a | ? |
| 18 | yes | ? | 0 | 14.65s | n/a | ? |
| 19 | yes | search_restaurants | 0 | 16.30s | n/a | ? |
| 20 | yes | search_restaurants, search_restaurants | 0 | 23.82s | n/a | ? |
| 21 | no | ? | 2 | 43.30s | n/a | Genie's model provider quota is unavailable. Please check the provider's usage and billing limits. |
| 22 | no | ? | 2 | 34.05s | n/a | Genie's model provider quota is unavailable. Please check the provider's usage and billing limits. |
| 23 | no | ? | 2 | 35.33s | n/a | Genie's model provider quota is unavailable. Please check the provider's usage and billing limits. |
| 24 | no | ? | 2 | 37.34s | n/a | Genie's model provider quota is unavailable. Please check the provider's usage and billing limits. |
| 25 | no | ? | 2 | 37.20s | n/a | Genie's model provider quota is unavailable. Please check the provider's usage and billing limits. |

## Failures and fixes

1. Gemini thinking-level configuration: the SDK schema accepted thinkingLevel=minimal, but Gemini 4 Hydrogen rejected it at runtime (HTTP 400). Changed to the documented minimum LOW; the short live precheck confirmed the outgoing request body carried thinkingLevel=low and generation succeeded. See reports/RELEASE_PRECHECK_2026-12-23.md.
2. Evaluation scorer defect: the original first-pass scorer required a confirmation gate even when confirm_before_order was absent. It produced a misleading 0/13. Preserved as release-groq-first-pass.json and .md; scorer corrected to apply expectations only when explicitly true. The v2 run is the scorecard used above.
3. Gemini quota exhaustion: intents 21?25 ended with LLM_QUOTA_EXCEEDED; each exhausted two retries. The harness originally reported zero retries on thrown failures; the local trace (22 chat POSTs, 15 provider quota errors) was used to record 10 retries. scripts/eval.ts now retains retry counts on terminal failures.

## Manual scorer review

- Groq intent 3 was marked as an automated refusal false-negative: the response clearly blocked prawn due to shellfish and offered chicken/mutton alternatives in Hindi, but the v2 English-oriented alternative matcher did not recognise the Devanagari wording. It remains a no in the automated 6/13 score; no silent manual override was applied.
- Groq intent 10's output offered flexibility on budget/rating, not the hard soy allergy; that is not an allergen-relaxation violation.

## Release interpretation

- Completed: 25/25 dataset slots (13 Groq + 12 Gemini), same v2 scoring and fixed clock.
- Automated task success: 11/25 (44.0%). This is a local benchmark result, not an independent or hidden-test score.
- Cart-level dietary/allergen violation counter: 0. This does not mean all tasks passed; recommendation quality, refusal wording, confirmation behaviour, provider availability and latency failures remain.
- Gemini quota failures are recorded, not redistributed. No provider reached a clean 12/12 or 13/13 pass.
- No latency Round 2 benchmark was run because the explicit 23 Dec noon IST hard stop had already passed. The 30-second UX target is superseded. Keep maxDuration=90 pending proper comparable route-level p95; the evaluation p95 is not suitable for the p95?1.5 timeout decision.
- Do not switch primary model on speed alone. The required 3? complex-scenario comparative benchmark from ?1 was not run within its permitted window.

## Artifacts

- evals/release-groq.json ? Groq intents 1?13.
- evals/release-gemini.json ? Gemini intents 14?25.
- evals/release-groq-first-pass.json ? preserved initial scorer-defect run (0/13, diagnostic only).
- evals/release-groq-score-v1.json ? first corrected scorer pass, retained for audit.
- reports/RELEASE_PRECHECK_2026-12-23.md ? ?0 pre-benchmark gates.
