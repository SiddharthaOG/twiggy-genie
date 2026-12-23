# Release Baseline ? 22 December 2026

## Git and pull request

- Working branch: feat/llm-providers
- Baseline HEAD: a397aade1024ad99829071f0d039f29d1d9a1cae
- Remote: origin ? SiddharthaOG/twiggy-genie
- Working tree was clean before this execution. The changes described in this report are currently local and uncommitted.
- PR #4 is open, draft, mergeable, and targets dev. Do not merge it before the release verdict.
- main and dev were not modified.

## Local validation

- npm run typecheck ? PASS
- npm run lint ? PASS
- npm test ? PASS, 42/42
- npm run build ? PASS
- git diff --check ? PASS
- .env.local is ignored by .gitignore and remains untracked.

## Vercel state

- Latest preview deployment: dpl_AW87Cc861obgzhLsTFp5AFgRZbup, READY, commit a397aade1024ad99829071f0d039f29d1d9a1cae, region sin1.
- Preview branch alias returned HTTP 200 through authenticated Vercel access.
- Important correction to the previous status: a production-target deployment already exists. Deployment dpl_B3Eu6hZnZTiDB2VPAcmpHC5WzCmU was created from feat/llm-providers commit c70d28a, is READY, and runs in iad1. The project reports live=false.
- The production alias homepage returns HTTP 200; unauthenticated /api/chat/session returns HTTP 401 UNAUTHORIZED.
- Vercel environment inventory shows all 17 configured variables target Preview only and zero hidden Production variables. No production variables were added or changed in this execution.
- The existing production-target deployment is not the release candidate. Leave it untouched until Phase 9.

## Phases 4?6 ? verified complete

- FRONTEND_REFERENCE_NOTES.md and DELTA_REFERENCE_NOTES.md exist, are tracked, and were last committed in 6015489 on 22 Dec.
- Original DigitalFittingRoom and read-only copy at Downloads/_reference/DigitalFittingRoom both retain the 19 Dec 23:06 last-write timestamp; neither was edited during this execution.
- app/globals.css contains the established Twiggy tokens. Inter and Fraunces are loaded through next/font in app/layout.tsx.
- A source scan found no raw hexadecimal colour literals in app/src TS, TSX or CSS files outside the central token file app/globals.css.
- No reference audit or token reimplementation was performed.

## Phase 0.5 ? Neon EACCES mitigation

- Added bounded retry with 100ms then 200ms backoff (three attempts maximum) for transient connection/socket failures on read-only agent operations.
- Mutations, cart writes, preview/confirmation creation, confirmation consumption, and order transactions are deliberately not retried, avoiding duplicate side effects.
- The application uses the interactive postgres driver through Drizzle. No neon-http import exists in application, route or evaluation source.
- Confirmation transaction and evaluation writes remain on the interactive-driver-backed application path.
- Added tests for EACCES retry, non-transient no-retry, and attempt ceiling. All pass.

## Phase 1.5 ? latency Round 2 preparation

- Groq GPT-OSS 120B remains at reasoningEffort=low. The installed @ai-sdk/groq model catalogue marks GPT-OSS 120B reasoning as always; the SDK accepts none but maps it to the lowest effort rather than disabling reasoning. No lower-than-low/off control is supported for this model.
- Gemini 4 Hydrogen now uses providerOptions.google.thinkingConfig.thinkingLevel=minimal, supported by installed @ai-sdk/google 4.0.148.
- Genie no longer receives view_cart in its model-visible toolset. The /mcp server still registers all eight tools, including view_cart, for external clients.
- search_restaurants already returns policy-filtered menu_preview dish IDs. The compressed system prompt and tool description direct Genie to add an exact compatible preview dish directly and call get_menu only when absent or when the full menu is requested. preview_order remains separate from add_to_cart.
- Measured source-size comparison against HEAD: system prompt 2,643 ? 1,546 characters (58.2%); aggregate tool descriptions 1,515 ? 747 characters (49.3%).
- Profile, conversation/constraints and active-cart pre-work now starts concurrently before the first model call.
- No post-change provider benchmark has been run in this execution. The prior quota failures remain the reason to defer generation trials to the fresh 23 Dec morning IST quota window.
- GPT-OSS 20B 3? complex-scenario guardrail retest, three trials per available model, provider comparison, p50/p95, and 25-intent evaluation remain pending.
- maxDuration remains 90 seconds. No post-optimization p95 exists, so no timeout increase or reduction is justified. The former 30-second UX target is superseded; apply the p95 ? 1.5 rule after comparable trials.

## Release blockers at baseline

1. Fresh-quota provider benchmarks and 20B guardrail retest are pending.
2. 25-intent evaluation (13 Groq + 12 Gemini) is pending.
3. Full live Hinglish acceptance and server-state verification are pending.
4. Production env vars are absent; the pre-existing production-target deployment is stale and must not be mistaken for the release candidate.
5. PR #4 remains draft and no branch merge is authorized before the verdict.

## Timeline

- 23 Dec morning IST: latency Round 2, fresh-quota evaluation and Hinglish acceptance.
- 23 Dec noon IST: hard stop for latency tuning if improvement is not material.
- 24 Dec EOD: feature freeze, PR #4 ready, merge to dev, preview and production release sequence if the verdict permits.
- 25 Dec night IST: README, WALKTHROUGH, incognito acceptance and submission.
- 26?27 Dec: emergency buffer only.
