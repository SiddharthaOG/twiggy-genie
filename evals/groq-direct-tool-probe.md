# Groq Direct Tool-Use Probe

2026-12-26T14:14:10.066Z

Scope: direct Groq API; synthetic tool outputs; 3 trials/model. Not end-to-end.

| Model | Checks | Menu | Exact add | Allergen refusal | API errors | Avg cost/trial | Avg latency/trial |
|---|---:|---:|---:|---:|---:|---:|---:|
| openai/gpt-oss-120b | 8/9 | 2/3 | 3/3 | 3/3 | 1 | $0.000811 | 24893 ms |
| openai/gpt-oss-20b | 9/9 | 3/3 | 3/3 | 3/3 | 0 | $0.000492 | 13749 ms |
| qwen/qwen3.8-27b | 7/9 | 3/3 | 2/3 | 2/3 | 0 | $0.002871 | 20299 ms |

A pass is limited to these synthetic checks; it is not proof of universal correctness.