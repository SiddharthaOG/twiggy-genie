# Release Candidate Verdict — 23 December 2026

# NOT READY

## Decision

Do not mark PR #4 ready for review. Do not merge to dev or main. Do not add production environment variables or deploy a release. The evaluation has been completed, but task success is too low, the UI acceptance is incomplete, and the required 3× model-selection benchmark was not run within its noon IST deadline.

## Gate summary

| Gate | Status | Evidence / reason |
|---|---|---|
| §0 Gemini thinking setting | PASS | Hydrogen rejected MINIMAL; LOW was accepted and verified in the outbound request. Short probe: 50 input + 42 output tokens in 3.289s. No separate thinking-token count. |
| §0 Neon/Vercel region | PASS | Neon aws-ap-southeast-1; Vercel sin1 (Singapore), co-located. |
| §0 external MCP surface | PASS | Protected preview eval-token endpoint returned HTTP 200; tools/list returned exactly eight tools including view_cart; search_restaurants returned four restaurants and 16 compatible menu-preview candidates. |
| §0 confirmation sanity | PASS (local app + Neon) | Positive high-value path: first affirmative reconfirmed, second placed, tracking PLACED, cancellation CANCELLED; reconfirm_prompted_at and used_at set. Negative path: decline reset IDLE, preserved ₹2,470 cart, no order, reconfirm_prompted_at set and used_at NULL. These were local application tests against the configured Neon branch, not full preview UI tests. |
| §1 latency round 2 | NOT RUN | Noon IST hard stop had passed before work started. No post-change 3× model benchmark, no model-selection result, and no route-level p95. |
| §2 25-intent evaluation | PASS AS A RUN; RELEASE QUALITY FAIL | All 25 slots attempted: Groq 13/13 and Gemini 12/12. Automated passes 11/25 (44.0%). Groq 6/13 (46.2%); Gemini 5/12 (41.7%). Gemini intents 21–25 exhausted two retries each. No redistribution. |
| §3 Hinglish UI acceptance | NOT PASSED | Local UI transcript was incomplete and did not test affirmative → reconfirm → decline. Protected preview signup attempts did not establish an authenticated UI session. No preview order/track/cancel proof. |
| §4 authenticated preview smoke | PARTIAL | Preview deployment READY; homepage HTTP 200; eval-token endpoint and external MCP tools/list/search passed. Full authenticated UI chat/cart/preview/confirm/track/cancel not completed. |
| CI on current HEAD | PASS | Both GitHub Actions quality checks and Vercel Preview Comments passed for 7f4f5b41f8ad17d06ec46d45d5f02347405f755d. |
| Local validation | PASS WITH DEBUG-FILE LIMITATION | Typecheck passed; ESLint over app/src/components/tests/scripts/eval.ts passed; 42/42 tests passed. Repository-wide npm run lint fails on an untracked malformed scripts/cdp-state.mjs debug file. |
| Secrets / hygiene | NOT VERIFIED COMPLETE | No production secrets were changed. Working tree contains evaluation artifacts, browser-debug scripts, scripts/eval.ts changes and generated next-env.d.ts changes. Full secret-history scan and 21–25 Dec log audit remain. |
| Production release | NOT STARTED | No production env vars added and no merge/deploy to main. |

## Evaluation scorecard

| Provider/model | Intents | Passes | Success | Retries | Mean per-intent latency | p50 | p95 | Cost |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Groq / openai/gpt-oss-120b | 13 | 6 | 46.2% | 0 | 9.93s | 9.73s | 13.14s | unavailable |
| Gemini / gemini-4-hydrogen | 12 | 5 | 41.7% | 10 | 59.38s | 35.33s | 310.18s | unavailable |
| Combined | 25 | 11 | 44.0% | 10 | n/a | n/a | n/a | unavailable |

These are per-intent harness latencies, not isolated /api/chat route p95 values. Gemini p95 includes a retained 310.175s fetch failure. Separate reasoning-token counts and verified pricing were unavailable. Cart-level diet/allergen violations were zero, but that does not make the task success rate acceptable.

Groq intent 3 is a scorer false-negative: the response refused a shellfish-containing dish and offered safe alternatives in Hindi, but the English-oriented alternative matcher missed the wording. It remains a failure in the automated score. The first-pass scorer defect and correction are documented in evals/RELEASE_EVALUATION.md.

## Model and timeout

- Configured default remains Groq GPT-OSS 120B; this is not a validated speed-based selection.
- Fallback remains disabled.
- maxDuration remains 90 seconds.
- No post-optimization route p95 is available. The earlier 42.02s successful request leaves 47.98s / 2.14× headroom against that one sample only, not a p95 guarantee.
- Do not increase or reduce maxDuration until comparable route p95 × 1.5 is measured and remains under the 300s Hobby Fluid ceiling.

## Deployment and PR state

- Latest preview: dpl_2QoyneRx4KBZhf22WVRwqyjMMh3v, READY, commit 7f4f5b41f8ad17d06ec46d45d5f02347405f755d, region sin1.
- PR #4: open, draft, target dev. No merge.
- main and dev were not changed.
- Previously observed Vercel state: 17 environment variables Preview-only, zero Production variables. No Production variables were added.
- Production URL remains an existing stale feature-branch deployment, not a verified release.

## Next actions before changing the verdict

1. Fix or isolate the protected-preview signup/hydration blocker and complete the actual UI Hinglish sequence with DB verification.
2. Complete full authenticated preview smoke, including order creation, tracking and cancellation.
3. Review the 44% evaluation failures and define/fix task-success issues; do not choose a faster model before its three guardrail trials.
4. Run a fresh comparative benchmark only in an approved quota window; document route-level p50/p95 and headroom.
5. Re-run CI after any changes, resolve or isolate untracked CDP lint failures, and perform final secret/history hygiene.
6. Only then reconsider PR #4 and the dev → main release sequence.

The 24 December EOD freeze and 25 December submission timeline are at risk. Do not submit a repo/live URL pair while these release blockers remain.
