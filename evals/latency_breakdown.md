# Latency Breakdown — 22 December 2026

## Legacy Groq aggregates (before server-authored guardrails)

| Model | Initial preview | Full workflow | Guardrail status | Step data |
|---|---:|---:|---|---|
| GPT-OSS 120B | 68.1s (one valid preview sample) | 124.5s (previously reported p95) | 1/3 passed | Not retained |
| GPT-OSS 20B | — | 38.3s | 0/3 passed | Not retained |

The raw logs from those pre-instrumentation trials were not retained, so their TTFT, token counts, reasoning spans and tool durations cannot be reconstructed. The 68.1-second figure is one successful preview, not a statistically stable p95.

## New instrumentation

The chat route now emits per-step JSON telemetry containing model step wall-clock, input/output/reasoning tokens when provided, time to first provider output, time to first text token, reasoning-channel span, tool execution duration, and guardrail persistence/processing time.

### Gemini — allergen refusal

| Step | Wall clock | Model input/output tokens | Tools | Tool time |
|---:|---:|---:|---|---:|
| 0 | 7.56s | 2,196 / 243 | search_restaurants | 2.89s |
| 1 | 32.95s | 2,760 / 365 | get_menu, view_cart | 5.84s |
| 2 | 7.58s | 5,098 / 900 | none; finishReason=length | 0s |

Orchestration time: **48.11s**; API route wall-clock: **52.45s**; first provider output: **4.60s**; first text token: **47.82s**. No reasoning-channel chunks or reasoning-token usage were reported. The model itself handled the allergen refusal; it did not call add_to_cart, and the cart/order lists remained empty. This confirms no auto-substitution but does not exercise the server tool-error interceptor.

### Gemini — high-value order preview

| Step | Wall clock | Model input/output tokens | Tools | Tool time | Guardrail time |
|---:|---:|---:|---|---:|---:|
| 0 | 6.54s | 2,218 / 208 | search_restaurants | 2.58s | 0.001s |
| 1 | 10.44s | 2,759 / 287 | add_to_cart | 5.11s | 0s |
| 2 | 21.18s | 3,245 / 93 | preview_order | 3.39s | 0.80s |

Initial preview: **42.02s**; orchestration: **38.17s**; first provider output: **3.84s**; first text token: not emitted before the tool call. The server persisted AWAITING_HIGH_VALUE, both OVER_DEFAULT_BUDGET and ABOVE_2000, streamed the confirmation card, and stopped generation after preview_order. The first affirmative correctly required another acknowledgement; the second placed the order. The test order was cancelled.

## Interpretation

Tool execution is measurable but not the only bottleneck. In the allergen run, the second model step spent 32.95s, including 5.84s in tools. In the high-value run, the final step spent 21.18s, including 3.39s in preview execution and 0.80s in server-side handling.

This suggests two optimization opportunities after instrumentation: reduce redundant model/tool hops and constrain the model's post-tool prose. Do not claim a post-fix Groq p95 yet: the Groq account returned LLM_QUOTA_EXCEEDED before the high-value preview could execute.

**Reasoning note:** a zero exposed reasoning-channel duration means no reasoning span was provided in the SDK stream. It does not prove the model performed no internal reasoning. The Groq GPT-OSS reasoning setting remains low; the official API documents low, medium, high for GPT-OSS and does not offer a lower/off value for those models.


## Current-turn Gemini re-measurement — 22 December

### Successful allergen refusal after 276d201

| Step | Wall clock | Input/output tokens | Tools | Tool time |
|---:|---:|---:|---|---:|
| 0 | 10.10s | 2,196 / 191 | search_restaurants | 3.48s |
| 1 | 7.56s | 2,708 / 204 | get_menu | 2.15s |
| 2 | 7.38s | 4,803 / 360 | search_restaurants | 2.67s |
| 3 | 9.30s | 5,198 / 614 | none | 0s |

Route wall-clock: **38.1s**; first provider output: **6.05s**; first text token: **33.35s**; input/output tokens: **14,905 / 1,369**; reasoning channel/tokens: not surfaced. The assistant refused the peanut-containing named dish, did not call add_to_cart, and left cart/orders empty. This is a successful no-auto-substitution run, but not a stable p95 sample.

### High-value provider retry attempt

A fresh Gemini attempt reached a first model step of **19.88s**, calling search_restaurants and view_cart (4.55s combined tool time). Gemini then returned LLM_QUOTA_EXCEEDED before the next model step. Route wall-clock: **31.6s**. No preview was emitted, so this attempt is a failure and excluded from successful latency statistics. The earlier Groq /models endpoint returned HTTP 200 but no rate-limit headers; generation quota remains unknown.

### Current interpretation

The current successful allergen run has a 38.1s wall-clock, while the earlier successful high-value preview sample remains 42.02s. Neither is a p95. The former 30-second UX target is superseded; no post-optimization p95 is claimed. The latest failed high-value attempt also shows provider quota can dominate perceived reliability independently of the server-owned confirmation state machine.


## Latency Round 2 preparation ? 22 December 2026

The 38.1s allergen refusal is dominated by four model steps: 10.10s, 9.30s, 7.56s and 7.38s. The largest tool subtotal is 3.48s for the first search; the later get_menu and second search add 2.15s and 2.67s. The 42.02s high-value preview is dominated by its final 21.18s model step, followed by 10.44s and 6.54s; preview_order itself took 3.39s and server guardrail persistence took 0.80s.

Preparation changes are now local: Gemini thinking level minimal; view_cart removed only from Genie's model toolset; compatible search menu previews are used directly; system prompt source reduced to 58.2% and aggregate tool descriptions to 49.3% of their prior sizes; profile, conversation and active-cart pre-work runs concurrently. Groq GPT-OSS 120B remains at low because its SDK model catalogue marks reasoning as always and maps none to lowest effort, not off.

These are code changes, not benchmark results. No post-change provider generation was attempted while the previous quota state was exhausted. Fresh-quota 3-trial comparisons, GPT-OSS 20B guardrail retest and defensible p50/p95 remain pending for 23 December morning IST. Keep maxDuration at 90 seconds until p95 ? 1.5 can be calculated from comparable samples.


## 23 December pre-benchmark provider check

The installed @ai-sdk/google 4.0.148 accepts the thinkingLevel schema but Gemini 4 Hydrogen rejects minimal at runtime with HTTP 400. The supported Hydrogen levels are LOW, MEDIUM, HIGH (default), and XHIGH; thinking_budget is also rejected. The lowest supported level is LOW. The application was corrected to providerOptions.google.thinkingConfig.thinkingLevel = low. A short generation returned 8 in 3.289s and the instrumented HTTP body contained thinkingConfig.thinkingLevel = low. Google usage reported 50 input + 42 output tokens (92 total); the AI SDK exposed no separate reasoning-token count. This short one-turn prompt is not comparable to the 38.1s / 42.02s multi-step application runs and does not establish reduced reasoning-token volume or p95.
