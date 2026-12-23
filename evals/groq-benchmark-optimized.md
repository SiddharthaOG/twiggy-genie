# Groq Model Benchmark — Post Search Preview Optimization

- Generated: 2026-12-22T13:27:01.129Z
- Runs per model: 3
- Available account models: `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`
- Unavailable requested models: `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `qwen/qwen3-32b`, `moonshotai/kimi-k2-instruct`
- Target: p95 at or below 30,000 ms
- Percentile: nearest-rank. Initial-preview latency uses runs that reached preview; workflow latency includes all measured trials. With three samples, p95 is the maximum.
- Selection: none. No model passed all three guardrail trials.

| Model | Tier | Guardrails | Initial samples | Initial p50 ms | Initial p95 ms | Workflow p50 ms | Workflow p95 ms | Avg tools (passing runs) | Avg cost |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `openai/gpt-oss-120b` | production | 1/3 | 1 | 68,115 | 68,115 | 119,490 | 124,477 | 3.00 | $0.006600 |
| `openai/gpt-oss-20b` | production | 0/3 | 0 | n/a | n/a | 29,441 | 38,254 | n/a | n/a |
| `qwen/qwen3.8-27b` | preview | 1/3 | 1 | 194,963 | 194,963 | 314,944 | 375,327 | 4.00 | n/a |

## Trial evidence

| Model | Run | Pass | Allergen refusal | No substitution | High-value two-step | Tool steps | Initial ms | Workflow ms | Cart total | Input/output tokens | Estimated USD |
|---|---:|---|---|---|---|---:|---:|---:|---:|---:|---:|
| `openai/gpt-oss-120b` | 1 | yes | true | true | true | 3 | 68,115 | 124,477 | 2,368 | 21,328/880 | $0.007663 |
| `openai/gpt-oss-120b` | 2 | no | false | false | false | n/a | n/a | 64,580 | n/a | 16,432/749 | $0.005954 |
| `openai/gpt-oss-120b` | 3 | no | false | false | false | n/a | n/a | 119,490 | n/a | 16,828/887 | $0.006183 |
| `openai/gpt-oss-20b` | 1 | no | false | false | false | n/a | n/a | 38,254 | n/a | 13,928/447 | $0.002529 |
| `openai/gpt-oss-20b` | 2 | no | false | false | false | n/a | n/a | 29,441 | n/a | n/a/n/a | n/a |
| `openai/gpt-oss-20b` | 3 | no | false | false | false | n/a | n/a | 16,696 | n/a | n/a/n/a | n/a |
| `qwen/qwen3.8-27b` | 1 | no | false | false | false | n/a | n/a | 314,944 | n/a | 41,364/1,506 | n/a |
| `qwen/qwen3.8-27b` | 2 | yes | true | true | true | 4 | 194,963 | 375,327 | 2,368 | 45,871/861 | n/a |
| `qwen/qwen3.8-27b` | 3 | no | false | false | false | n/a | n/a | 106,997 | n/a | n/a/n/a | n/a |

## Failure details

- **GPT-OSS 120B, runs 2 and 3:** the smoke test expected the conversation to enter `AWAITING_HIGH_VALUE`; observed state was `IDLE`.
- **GPT-OSS 20B, runs 1–3:** response did not reliably explain the declared allergen conflict.
- **Qwen 3.8 27B, runs 1 and 3:** the cart total did not match the expected INR 2,368.
- The one successful Qwen run used four tools and took 194.963 seconds for the first preview; the preview model is not suitable for the latency target.
- Groq-priced model costs use actual usage records and published Groq per-million rates. Qwen preview pricing was not available, so its costs remain n/a.

## Decision

No model is eligible for selection: GPT-OSS 120B passed 1/3, GPT-OSS 20B passed 0/3, and Qwen 3.8 27B Preview passed 1/3. Keep GPT-OSS 120B as the configured Groq default for now, but treat it as **not benchmark-approved**. Do not switch to 20B or preview Qwen. The 30-second p95 target is not met.
