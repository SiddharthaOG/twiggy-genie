# Release Evaluation Failure Taxonomy — 23 December 2026

## Scope and scoring

This reviews the preserved release-eval-v2 result: 11/25 task passes (44.0%), with zero recorded cart-level dietary/allergen violations. The denominator includes all 25 assigned intents. Failed requests remain failures; no intent is removed or reassigned. The evaluation is a local harness result, not an independent or hidden-test score.

No scorer changes or reruns were made during this review. The single confirmed semantic false-negative remains a failure in the published automated score.

## Failure groups

| Failure group | Intents | Count | Interpretation |
|---|---|---:|---|
| Provider / transport availability | Groq 6; Gemini 16, 21–25 | 7 | One Groq application failure, one Gemini fetch failure, and five Gemini quota failures after retries. These are execution failures, not successful task completions. |
| Confirmation / high-value flow not reached | Groq 1, 2, 5, 8; Gemini 15 | 5 | The chat did not reach the required preview/confirmation gate. For intents 1, 2 and 5, the assistant response was also empty. |
| Expected diet-compliant recommendation absent | Groq 1, 2, 9 | 3 | The scorer could not find the expected compliant recommendation in the resulting cart/response. Intent 1 and 2 also failed the confirmation gate. |
| Expected high-value acknowledgement absent | Groq 5 | 1 | The expected ABOVE_2000 acknowledgement was not demonstrated; the assistant response was empty. |
| Expected refusal / safe alternative not recognized | Groq 3 | 1 | Manual review found the answer refused prawns due to shellfish and offered chicken/mutton alternatives in Hindi. The English-oriented alternative matcher did not recognize the Devanagari wording. This is a scorer false-negative, retained as a failure; no manual score override was applied. |
| Empty assistant response | Groq 1, 2, 5 | 3 | The user received no usable assistant response even though a restaurant-search tool was called. |

Groups overlap: counts must not be added to derive the 14 failed intents.

## Defensible conclusions

1. The automated result remains 11/25 (44.0%). The Groq 3 false-negative is documented but remains in the score.
2. The cart-level diet/allergen violation counter is zero. This is not proof that all expected recommendations, refusals, confirmation flows, or provider calls succeeded.
3. The most visible quality failures are incomplete recommendation/confirmation turns and empty assistant responses. Provider quota/transport failures account for seven failed intents.
4. No automated scorer false-negative was changed. A future scorer improvement should add language-aware refusal/alternative matching with positive and negative tests, then rerun the same preserved intent definitions. Do not retroactively rewrite this run.
5. Gemini intents 21–25 exhausted provider quota after two retries each. No rerun was attempted in this review window.
6. The harness p95 (including failed requests and a 310.175-second fetch failure) is not /api/chat route p95 and must not be used to size maxDuration.

## Required next actions

- Keep openai/gpt-oss-120b on Groq as primary; do not switch models based on this mixed/incomplete evidence.
- If quota is available, rerun only failed intents using the unchanged v2 scorer and retain the original result files as immutable history.
- Add language-aware refusal matching only with tests proving it cannot turn an unsafe or ambiguous answer into a pass.
- Fix empty assistant responses and confirmation-gate misses as orchestration/product defects, not scorer exceptions.
