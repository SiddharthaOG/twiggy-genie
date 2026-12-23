# Local browser E2E — 23 December 2026

## Scope and environment
- Local optimized Next.js production build, connected to the configured Neon branch.
- Browser: Playwright 1.66.1 / Chromium.
- App: http://localhost:3000
- Synthetic user email: e2e-1798034243860@example.test
- Password intentionally omitted from evidence.
- Build: passed. `next start` served the optimized app; Next emitted a warning because the project uses standalone output, although the server started and served routes.

## Browser transcript / HTTP evidence

| Step | Browser evidence |
|---|---|
| Signup initial render | `/signup` HTTP 200. The automated navigation had completed hydration before the first button-state observation, so this run does not independently prove the pre-hydration disabled state. |
| Signup POST | `POST /api/auth/signup` returned 201; redirected to `/onboarding`. |
| Session cookie | `twiggy_session` present and HttpOnly. |
| Onboarding | `PATCH /api/profile` returned 200; redirected to `/genie`. |
| Logout | `POST /api/auth/logout` returned 200. |
| Login | `POST /api/auth/login` returned 200; redirected to `/genie`. |
| Chat session | `POST /api/chat/session` returned 200 and a conversation ID. |
| Genie page | `/genie` rendered; chat composer visible. |
| Browser errors | Zero console errors and zero page errors. |

## Neon evidence before cleanup

- User ID: `e4a829e3-69b4-40e5-a068-eb67278f7d14`
- Profile: Hyderabad, veg, allergens `[peanuts]`, default budget ₹500.
- Session rows: 1.
- Conversation rows: 3 (one from the page flow and two explicit session-creation calls).
- All three conversations remained `IDLE`; zero messages, zero cart rows, zero orders.
- The session had a future expiry and the cookie was HttpOnly.
- The signup and onboarding DB writes are confirmed. No order flow is claimed.

## Cleanup
The synthetic user was deleted after capturing the evidence. Cascading cleanup removed its profile, session, conversations and dependent rows. Seed data was not modified.

## Result
**PASS:** local signup, profile onboarding, logout, login, session creation, authenticated Genie rendering, session cookie and corresponding Neon user/profile/session/conversation rows.

**NOT TESTED:** controlled pre-hydration state, chat model/tool turn, cart, preview, high-value first-yes/reconfirm/decline, second-yes placement, track/cancel and full Hinglish acceptance. The current browser run is authentication E2E only, not the full commerce acceptance required for release.
