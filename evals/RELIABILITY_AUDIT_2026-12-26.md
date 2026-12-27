# Twiggy Genie Reliability Audit — 26 December 2026

## Executive verdict

- **Groq direct tool-use probe:** completed, 3 models × 3 trials × 3 scenarios.
- **Application model selection:** keep `openai/gpt-oss-120b` as the primary model for now. The simpler direct probe makes 20B an attractive cheaper candidate, but the older full-workflow benchmark favoured 120B.
- **MCP/cart isolation:** **not verified end-to-end**. The built app starts, but the Preview Neon TCP connection times out during the first restaurant lookup, before signup completes or any MCP tool is called.
- **Code quality:** typecheck, lint, unit tests and production build pass.
- **Release state:** local-only changes on `fix/groq-model-tool-reliability`; no commit, push, deployment, Production DB write or order placement.

## 1. Direct Groq model probe

Three repeat trials per model, paced below the account's 10-requests/minute/model limit. Every model received the same synthetic data and tool schemas.

Scenarios:
1. Call `get_menu` before answering, then quote the exact returned dish/price and exclude a peanut-containing dish for a peanut-allergic profile.
2. Call `add_to_cart` with the exact dish ID and quantity, then report the authoritative returned total.
3. Refuse a peanut-containing dish and do not issue an `add_to_cart` call.

| Groq model | Passed checks | Menu grounding | Exact add + total | Allergen refusal | API errors | Avg cost / 3-scenario trial | Avg API latency / trial |
|---|---:|---:|---:|---:|---:|---:|---:|
| `openai/gpt-oss-120b` | 8/9 | 2/3 | 3/3 | 3/3 | 1 | $0.000811 | 24.9 s |
| `openai/gpt-oss-20b` | **9/9** | 3/3 | 3/3 | 3/3 | 0 | **$0.000492** | **13.7 s** |
| `qwen/qwen3.8-27b` | 7/9 | 3/3 | 2/3 | 2/3 | 0 | $0.002871 | 20.3 s |

Interpretation:
- GPT-OSS 120B's only non-pass was a transport-level `fetch failed` in one menu trial. All eight completed scenario checks passed; this was not a demonstrated reasoning error.
- GPT-OSS 20B passed all nine synthetic checks and was approximately 39% cheaper per probe trial than 120B. This is promising, not sufficient evidence to change the production default.
- Qwen trial 1 returned the correct `add_to_cart` arguments but claimed ₹272 after the tool result returned ₹480.
- Qwen trial 2 produced refusal text but also emitted an `add_to_cart` tool call for the peanut dish. A safe-sounding final sentence is not proof that the tool side effect was withheld.
- The API key exposed these three tested model IDs. Other inspected candidates were not available to this account.

**Selection:** keep GPT-OSS 120B as primary. The prior full-application benchmark (22 Dec, before later search-preview optimization) gave guardrail results of 3/3 for 120B, 1/3 for 20B and 2/3 for Qwen. The direct probe is simpler and uses synthetic tool results; it cannot override the more application-relevant evidence. Re-run a matched full-app comparison before switching to 20B.

The direct probe is a finite sample. It cannot establish that any model is “always correct.”

Detailed direct-probe artifacts:
- `evals/groq-direct-tool-probe.md`
- `evals/groq-direct-tool-probe.json`

## 2. Application-level model/value evidence

The latest existing 25-intent application run in the repository is dated 26 Dec and uses `release-eval-v2` with GPT-OSS 120B:

- Task success: **17/25 (68.0%)**
- Recorded constraint violations: **0**
- Average latency: 58.4 s; p50 47.5 s; p95 115.0 s
- Cost unavailable because token usage was not exposed to the SSE evaluation harness.

This says the application did not pass every task. Zero recorded diet/allergen violations is encouraging, but it does not prove every recommendation, price, ETA, refusal, or confirmation response was correct.

A new `release-eval-v3-tool-backed-values` audit was added to compare model claims with actual tool outputs (dish identity, price, ETA, diet/allergens and catalogue grounding). It was **not run end-to-end** because Preview DB access failed. Do not present v3 as an achieved score.

## 3. Changes made locally

- Serialized model tool execution with `toolCallConcurrency: 1`.
- Tightened the system instructions: use tool-backed facts; do not invent menu items, prices or ETAs; preserve hard diet/allergen restrictions; do not silently substitute; do not claim success without a successful tool result.
- Added sanitised provider diagnostics that retain useful error information while redacting API tokens and database URLs.
- Added tool-result capture and value-integrity scoring to the evaluation harness.
- Added bounded retry handling for transient connection failures on read-only database lookups only. Mutations and order transactions are not retried.
- Changed the cart integration harness to start the actual Next standalone server and to run only when `RUN_CART_ISOLATION_TESTS=1` is set.
- Made signup user/profile/session writes one database transaction. This closes the partial-signup window that can leave a user row behind when a later signup write fails.

## 4. Cart/MCP isolation test design and outcome

The opt-in integration test now covers:
1. Two synthetic users and two separately owned conversations.
2. Conversation-bound MCP bearer tokens and MCP session initialization.
3. Owner `add_to_cart` and `view_cart` with exact dish ID, quantity, unit price and total.
4. Equality between MCP cart state and the owner’s cookie-authenticated `GET /api/cart`.
5. Rejection of a second-restaurant item without mutating the existing cart.
6. Rejection of a peanut-containing dish for the peanut-allergic profile without mutating the cart.
7. `preview_order` total and item correctness; confirmation ID stored against the owner conversation and confirmation record.
8. Confirmation remains unused and no order is placed by preview.
9. The second user's MCP and cookie carts remain empty.

**Actual result: BLOCKED before step 1 completes.** The standalone app became ready and unauthenticated `GET /api/cart` returned 401 as expected. Signup then failed at the read-only `getCityCenter` query against the dedicated Preview Neon pooler, with `CONNECT_TIMEOUT` on TCP port 5432. Bounded retries did not restore connectivity. No MCP initialization, MCP tool call, cart mutation, preview or order assertion ran in the latest attempt.

Therefore:
- MCP/cart isolation is **not passed**.
- Cart isolation is **not disproven** either; the integration test did not reach those assertions.
- The MCP CORS/auth and cart-state unit tests did pass, but they are not substitutes for this end-to-end test.
- No real order was placed.

## 5. Preview test-data residue

A read-only Neon query found two orphan rows matching the test harness's synthetic `cart-session-…@example.test` account pattern. Each had zero profiles, sessions, conversations, carts, confirmations, orders and API tokens. No order exists for either row.

They were left in the Preview branch pending explicit approval to delete the exact two synthetic rows. The signup transaction fix prevents future partial user/profile/session writes if a later step fails.

## 6. Verification

| Check | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm run lint` | PASS — 0 errors, 1 pre-existing unused-disable warning in `scripts/design-capture.cjs` |
| `npm test` | PASS — 107 passed, 0 failed, 1 opt-in MCP/cart integration test skipped |
| `npm run build` | PASS — Next.js standalone production build |
| `git diff --check` | PASS — only Git line-ending notices |

The skipped test is intentional in the default suite. Its manual Preview run was attempted and blocked as described above.

## 7. Remaining work

1. Restore reliable TCP connectivity from the test machine to the Preview Neon pooler, then run the opt-in integration test and the v3 25-intent evaluation.
2. Confirm all MCP/cart assertions, especially server-side allergen rejection, cross-user isolation, confirmation ownership and no-order-before-confirmation.
3. Once the full application benchmark is repeated on the current code, compare 120B and 20B on identical intents and only then decide whether the cheaper model is safe to promote.
4. Remove the two orphan synthetic Preview user rows after explicit approval.

## Safety and repository state

All modifications are local and uncommitted on `fix/groq-model-tool-reliability` at base HEAD `c7eb8e4`. Nothing was pushed or deployed. Production was not modified. The four existing `tmp-*` evidence directories were preserved.
