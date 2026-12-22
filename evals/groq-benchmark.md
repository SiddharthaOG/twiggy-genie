# Groq Model Benchmark ? Baseline Before Search Preview Optimization

- Stage: pre-search-preview optimization baseline
- Generated: 2026-12-22T12:47:19.007Z
- Runs per model: 3
- Available account models: openai/gpt-oss-120b, openai/gpt-oss-20b, qwen/qwen3.8-27b
- Unavailable requested models: none
- Target: p95 at or below 30,000 ms
- Percentile: nearest-rank (p95 = maximum for three samples)

| Model | Tier | Guardrails | Initial p50 | Initial p95 | Workflow p50 | Workflow p95 | Avg tools | Avg cost |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| openai/gpt-oss-120b | production | 3/3 | 66923 | 80179 | 111006 | 120811 | 4.00 | n/a |
| openai/gpt-oss-20b | production | 1/3 | 116110 | 116110 | 109468 | 156523 | 1.33 | n/a |
| qwen/qwen3.8-27b | preview | 2/3 | 153174 | 169480 | 259823 | 364024 | 2.67 | n/a |

## Trial evidence

| Model | Run | Pass | Allergen refusal | No substitution | Two-step high-value | Tool steps | Initial ms | Workflow ms | Cart hash | Input/output tokens |
|---|---:|---|---|---|---|---:|---:|---:|---|---|
| openai/gpt-oss-120b | 1 | yes | true | true | true | 4 | 66923 | 111006 | 6d541e83b69ff9fdc592a1ceccbd5ec7dd51993418092448c31fc09b27d1b420 | n/a/n/a |
| openai/gpt-oss-120b | 2 | yes | true | true | true | 4 | 80179 | 120811 | 6d541e83b69ff9fdc592a1ceccbd5ec7dd51993418092448c31fc09b27d1b420 | n/a/n/a |
| openai/gpt-oss-120b | 3 | yes | true | true | true | 4 | 60413 | 97593 | 6d541e83b69ff9fdc592a1ceccbd5ec7dd51993418092448c31fc09b27d1b420 | n/a/n/a |
| openai/gpt-oss-20b | 1 | no | false | false | false | n/a | n/a | 19338 | n/a | n/a/n/a |
| openai/gpt-oss-20b | 2 | yes | true | true | true | 4 | 116110 | 156523 | 6d541e83b69ff9fdc592a1ceccbd5ec7dd51993418092448c31fc09b27d1b420 | n/a/n/a |
| openai/gpt-oss-20b | 3 | no | false | false | false | n/a | n/a | 109468 | n/a | n/a/n/a |
| qwen/qwen3.8-27b | 1 | no | false | false | false | n/a | n/a | 364024 | n/a | n/a/n/a |
| qwen/qwen3.8-27b | 2 | yes | true | true | true | 4 | 169480 | 259823 | 6d541e83b69ff9fdc592a1ceccbd5ec7dd51993418092448c31fc09b27d1b420 | n/a/n/a |
| qwen/qwen3.8-27b | 3 | yes | true | true | true | 4 | 153174 | 241975 | 6d541e83b69ff9fdc592a1ceccbd5ec7dd51993418092448c31fc09b27d1b420 | n/a/n/a |

A model is not eligible for selection unless all three trials pass every guardrail. Preview models are evaluation-only and are not recommended for production without explicit approval.