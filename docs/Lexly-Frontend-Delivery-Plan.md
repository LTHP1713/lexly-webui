# Lexly — Frontend Delivery Plan

**Date:** 2026-12-01
**Checked against:** webui `master` at `0cb8c86`, backend `main` at `c83aebb` (unchanged since 2026-11-02), `lexly-ai-service` `main` at `225699d`, and the backend's day plan (`docs/Lexly-Day-Plan-2026-11-16.md`, uncommitted there).
**Relation to other docs:** the go-live list in `Lexly-Frontend-Implementation-Plan.md` §0 says *what* must ship and in which order (Features 1–23, E1–E8). This document turns the frontend part of that list into steps, and adds what is needed before going live plus a visual polish list. Task IDs (F5d, F8a.4 …) are the plan's. Screen detail belongs in `Lexly-UI-Spec.md`, which must be written for each phase before it is built (working agreement, plan §10).
**Method:** code and docs only. Nothing was run, and the polish list comes from reading the CSS and screens, not from screenshots (step P0 adds a screenshot review).

---

## 1. Where things stand

| Area | State |
|---|---|
| F0–F3, F5b, UR | **Done** (built, merged, e2e passed against the live backend) |
| F4 grading | Merged. e2e passed 6/6 on 2026-11-02; re-run on `master` to mark Done |
| F5a tutor | Merged. **Never verified live**: needs the AI service on OpenAI, a re-index and `e2e/f5a-tutor.spec.ts` |
| F5c subject notes | Merged 2026-11-23 (PRs #12, #14, review done). **`e2e/f5c-notes.spec.ts` not written, no live run** |
| F5d | Done 2026-12-09 (Step 3); library notes free for S_STUDENT |
| F8a | Done 2026-12-09 (Step 4); no auto-renew; e2e with a DB seed helper (`e2e/db.ts`) |
| F8b.1, F6a | Not started. Backend for F8b is merged; 6a backend isn't built |
| Solo practice | Deferred 2026-11-02. `/practice` placeholder removed 2026-12-09 (Step 2) |
| F5 AI grading | On hold |
| Docs | Synced 2026-12-01: contract re-copied, plan and CLAUDE.md state lines, UI spec stubs, status report, progress log |

---

## 2. Step-by-step: frontend work that can be built now

Every step: a branch cut from an up-to-date `master`, the UI spec section written first where the step adds screens, `npm run build`, `npm run lint`, `npm test`, the step's e2e against backend `main`, a progress-log entry, a PR. Day estimates are one developer with tests; review time is extra.

### Step 0 — Test environment (half a day, once)

1. Backend: override the gitignored `config/application.yml` so it uses local Postgres (docker, 5432) instead of Supabase, and leave `lexly.billing.gateway` blank. Without this, test data goes to Supabase and checkout won't answer `503`.
2. Start Postgres and Redis (`docker compose up -d`), then the backend with `-Duser.timezone=UTC`.
3. AI service: `.env` with the OpenAI key and `SERVICE_API_KEY`, `docker compose up -d`; backend started with `LEXLY_AI_SERVICE_URL` and `LEXLY_AI_SERVICE_API_KEY`.
4. `PW_CHROMIUM_PATH` set for Playwright.

### Step 1 — Close out F4, F5a and F5c (Feature 2; 2–3 days)

1. Write `e2e/f5c-notes.spec.ts` (plan F5c.9): professor uploads a PDF and a DOCX, replaces one and edits the other; a student of the college views the PDF and downloads the DOCX; a student of another college gets Not Found; the C_ADMIN filters by professor and deletes one. Use `e2e/api.ts` helpers for setup and clean up what the run creates.
2. Run it against backend `main` and fix any drift.
3. Re-run `e2e/f4-grading.spec.ts` and `e2e/f3-assessments.spec.ts` on `master`.
4. Re-index from `/admin/tutor`, then run `e2e/f5a-tutor.spec.ts`. In the browser, check the plan's F5a "Done when": the 11th question (quota), AI service stopped (`AI_UNAVAILABLE`), re-index while running (`409`), the spend chart.
5. Mark F4, F5a and F5c Done in the plan, the progress log and the status report.

**Done when:** the F3, F4, F5a and F5c specs pass against backend `main`.

### Step 2 — Remove Solo practice (Feature 3; half a day)

1. Delete `src/pages/PracticePage.tsx` and the `/practice` route (`src/App.tsx`).
2. Remove the Practice item from `src/auth/roles.ts` (nav and tabs) and update `roles.test.ts`.
3. Remove the Study hub mention (`src/pages/home/HomePage.tsx`) and correct the untrue "solo practice data was deleted" copy in `src/pages/college/users/UsersImportPage.tsx`.
4. Update `e2e/f0-session.spec.ts` and the UI spec's F0.1 placeholder section.

**Done when:** `/practice` is Not Found and nothing mentions practice.

### Step 3 — Library notes, F5d (Feature 4; 2–2.5 days)

1. Write the F5d UI spec section (stub exists). Decide the free S_STUDENT tab slot (plan §0.6 proposal 7: Library notes).
2. `src/api/libraryNotes.ts` (contract §11d): `LibraryNote` mapper, student list, categories and file calls, SUPERADMIN list, upload, update, replace, delete and file calls; `queryKeys.libraryNotes`.
3. S_STUDENT `/library-notes`: category chips, debounced search, URL state, `NoteCard` reuse, PDF in `PdfViewer`, DOCX/PPTX through `saveDownload`. A `402` falls back to the generic error until Step 4 adds `PlanGate`.
4. SUPERADMIN `/admin/library-notes`: upload dialog (category with suggestions from existing categories, title, description, file with progress and cancel), edit, replace, delete with confirm. Reuse `NoteDialogs` and `checkNoteFile`.
5. Audit summaries for `NOTE_*` with entity `LIBRARY_NOTE`.
6. Unit tests and `e2e/f5d-library-notes.spec.ts`: SUPERADMIN uploads under "Torts", an S_STUDENT finds and opens it, a C_STUDENT is refused.

### Step 4 — Trial, plans and billing, F8a (Feature 5; 4–5 days)

Before starting: write the F8a UI spec; decide plan §0.6 proposals 5 (auto-renew out of F8a) and 9 (flag timed-out payments, a backend change of about 0.25 day).

1. **4a, foundations:** `src/api/billing.ts` (plan F8a.1); `access` on the session user from `/users/me` (missing → `NONE`); `refreshAccess()` = `/auth/refresh` + refetch `/users/me`, under the existing refresh lock.
2. **4b, banner and gate:** access banner for S_STUDENT (trial countdown, "Starts {startsAt}" for a queued pass, expired); `PlanGate` on `/tutor` (keeping a typed question), `/vocab` and `/maxims` (library notes are free, owner 2026-12-09), with **Check again**.
3. **4c, student screens:** `/plans` (cards from `GET /billing/plans`, Buy → "Payments aren't available yet" on `503`, refund line: none, except a payment deducted but failed); `/billing` (current access, subscription, paged payment history, a `MANUAL` row with a null plan shows dates only). Entry points: Profile and the banner (D10).
4. **4d, SUPERADMIN `/admin/billing`:** Plans tab (₹ → paise, at least ₹1, activation needs a price), Subscriptions tab (search, status, Revoke with the 15-minute note), Payments tab (search, status, Needs review, `reviewReason` labels, Mark resolved). No grant action.
5. **4e, audit and tests:** `BILLING_*` and `PAYMENT_*` audit summaries; unit tests for each access status; e2e with a seeded expired trial and a seeded paid state.

**Done when:** the plan's F8a "Done when" passes against backend `main`.

### Step 5 — Checkout and return page, F8b.1 (Feature 6; 1.5–2 days)

1. Write the F8b.1 UI spec.
2. Buy → `POST /billing/checkout` → `window.location.assign(checkout.redirectUrl)`.
3. `/billing/return?paymentId=`: poll `GET /billing/payments/{id}` (back off; stop at `PAID` or `FAILED`), call `refreshAccess()` on `PAID`, show "still confirming, you can leave this page" after about a minute, and the refund line and support address on `FAILED`.
4. Friendly text for `409 PLAN_NOT_AVAILABLE`, `429 RATE_LIMITED`, `503 PAYMENTS_UNAVAILABLE`, `403` (converted account).
5. MSW tests for `PAID`, `FAILED`, long `PENDING`, and a session that survives the full-page redirect.

**Done when:** all states work against mocks. The real test is E2.

### Step 6 — C_ADMIN analytics, F6a (Feature 7; 3–4 webui days)

Backend 6a (V26, Sync, endpoints, CSV) comes first, about 5 backend days. The webui can start against MSW mocks of contract §12a once §12a is agreed.

1. Write the F6a UI spec.
2. `src/api/analytics.ts` and the Sync button with running, failed and cooldown states (plan F6a.5).
3. `/college/analytics` overview with URL filters, stat tiles, by-subject and by-professor tables, the submission split bar (F6a.2).
4. Assessments table and `/college/analytics/assessments/:id` non-submitters with CSV export (F6a.3–F6a.4).
5. Tests and an e2e against the backend's hand-computed fixture (F6a.6).

### Step 7 — Rate-limit copy (webui part of Feature 8; a quarter of a day, after the backend)

Show `429 RATE_LIMITED` with the `Retry-After` wait ("Try again in 2 minutes") on sign-in, register, uploads and the tutor. The client maps the code already; it needs to read the header.

### Step 8 — Security checks (webui part of Feature 12; 0.5–1 day)

1. CSP (plan F8b.5): `default-src 'self'`, `connect-src` the API origin from a build setting, `frame-src blob:` for `PdfViewer`'s iframe, fonts self-hosted. Deliver it as a response header from the host (E1); keep a `<meta>` fallback for preview builds.
2. `npm audit`, fix or record findings.
3. Run every e2e with the CSP on; nothing may be blocked.

### Step 9 — Delete my account (webui part of Feature 13; half a day, after the backend endpoint)

Profile → "Delete my account" (S_STUDENT only) with a password confirm and a typed confirm, then sign out. Copy says payments are kept without the account and the trial can't be reused.

### Step 10 — Regression after `open-in-view` is turned off (Feature 11b; half a day)

Run the whole e2e suite against the backend branch that turns it off, before it merges.

### Step 11 — Visual polish pass (half of section 5; 3–4 days)

Section 5 lists the items. Do it after Steps 1–5, so the billing screens get the same pass, and before staging.

### Step 12 — One journey per role and a staging rehearsal (plan §0.6 proposal 1; 2–3 days)

One Playwright journey per role (F8b.7) and "wrong role opens a URL → redirected" per area, then the §0.9 checklist on staging.

---

## 3. Blocked frontend work (group B)

| Item | Blocked on | Frontend steps once unblocked |
|---|---|---|
| **E1 Hosting and HTTPS staging** | Owner: hosting provider, domain, D6 layout (`app.` + `api.` subdomains or one origin), production secrets. Backend Features 14 and 15 | `.env.production` with `VITE_API_BASE_URL`; host config with SPA fallback to `index.html`, long-cache hashed assets, `no-cache` on `index.html`; the CSP and security headers from Step 8; HTTPS-only; check that the refresh cookie survives a reload on the real domain; `robots.txt` (index the public pages only) |
| **E2 PhonePe live** | E1's HTTPS address; owner: PhonePe merchant onboarding, the webhook in PhonePe's dashboard, production credentials | Run Step 5's return page against the sandbox: success, failure, lost webhook. Then one real low-value payment |
| **E3 Email verification and password reset** | Owner: email provider and sending domain. Backend endpoints and a contract section (none exist) | UI spec section; "Check your email" after register with **Resend**; `/verify-email?token=`; **Forgot password?** on sign-in → `/forgot-password` → `/reset-password?token=` (the token stays out of logs and is removed from the URL after reading); error copy for expired and used tokens |
| **E4 Legal pages** | Owner or lawyer: terms, privacy and refund text; the **support address** (still open, plan §0.8) | Public routes `/terms`, `/privacy`, `/refunds`, `/contact` outside `RequireAuth`; a footer on the auth pages and the app; links from Register ("By creating an account you agree…"), Plans and the failed-payment message |
| **E5 AI cost figures** | Owner: OpenAI rates and the budget ceiling | None (config) |

---

## 4. Everything needed before going live

One list, frontend-facing, including the polish items from section 5 (marked **Polish**). "Blocks launch" means plan §0's groups A and B, plus items this review adds.

| # | Item | Type | Who | Blocks launch | State |
|---|---|---|---|---|---|
| 1 | Approve the go-live list (plan §0) and decide its proposals 1–9 (§0.6) | Decision | Owner | Yes | Awaiting review since 2026-11-02 |
| 2 | Support address for refunds and contact | Owner input | Owner | Yes (E4, Step 5) | Open |
| 3 | Close out F4, F5a, F5c (Step 1) | Build | Dev | Yes | Done 2026-12-01 (PR #15) |
| 4 | Remove Solo practice (Step 2) | Build | Dev | Yes | Done 2026-12-09 |
| 5 | Library notes F5d (Step 3) | Build | Dev | Yes | Done 2026-12-09 |
| 6 | Trial, plans, billing F8a (Step 4) | Build | Dev | Yes | Done 2026-12-09 |
| 7 | Checkout and return page (Step 5) | Build | Dev | Yes | Done 2026-12-09 (support address is a build setting, unset until the owner gives it) |
| 8 | C_ADMIN analytics F6a (Step 6) | Build | Dev (backend first) | Yes (Feature 7) | Not started |
| 9 | Rate-limit copy (Step 7) | Build | Dev | Yes | Waits for backend |
| 10 | CSP and dependency audit (Step 8) | Build | Dev | Yes | Done 2026-12-10 (`<meta>` and preview headers; the host header waits for E1; `undici` advisory, dev-only, open until Node is upgraded) |
| 11 | Delete my account (Step 9) | Build | Dev | Yes | Waits for backend |
| 12 | Hosting, domain and D6 layout (E1) | Owner input + build | Owner, dev | Yes | Not started |
| 13 | PhonePe onboarding and webhook (E2) | Owner input | Owner, PhonePe | Yes | Sandbox credentials only |
| 14 | Email provider; verification and reset screens (E3) | Owner input + build | Owner, dev | Yes | No backend yet |
| 15 | Terms, privacy, refund and contact pages (E4) | Owner input + build | Owner, lawyer, dev | Yes | No text yet |
| 16 | Plan prices set and plans activated in `/admin/billing` | Data | Owner (as SUPERADMIN) | Yes | No prices yet |
| 17 | Re-index the tutor on production with OpenAI; rates and ceiling (E5) | Ops | Owner, dev | Yes | Not started |
| 18 | Production content loaded (acts, sections, case laws, vocab) and spot-checked | Data | Owner | Yes | Unknown: worth confirming |
| 19 | **Page titles per screen** (every tab says "Lexly"; WCAG 2.4.2) | Polish | Dev | **Yes** (proposed) | Not started |
| 20 | **Notifications bell** shows an always-empty panel; there is no notifications feature (TDD §1). Hide it | Polish | Dev | **Yes** (proposed) | Not started |
| 21 | **Public landing page** at `/` for signed-out visitors (what Lexly is, plan prices, links to the legal pages). `/` now redirects to sign-in, and payment gateways usually check for a public site with products, prices and policies | Polish + decision | Owner, dev | Proposed: yes, check PhonePe's onboarding list | Not started; needs owner approval (new screen) |
| 22 | **Account page**: Profile is a plain card; it will hold Plan & billing, Change password and Delete account. Redesign as sections | Polish | Dev | Proposed: yes (with Steps 4 and 9) | Not started |
| 23 | Remaining hard-coded colours to tokens (section 5) | Polish | Dev | No (needed before dark mode) | Not started |
| 24 | Other polish items in section 5 | Polish | Dev | No | Not started |
| 25 | Web app manifest and `apple-touch-icon` (home-screen icon on phones); share image and `og:` tags for the public pages | Polish | Dev | No | Not started |
| 26 | One e2e journey per role; staging rehearsal of §0.9 (Step 12) | Test | Dev | Yes (proposed) | Not started |
| 27 | Flaky unit tests: `tutor.test.tsx` and `subjects.test.tsx` time out under load; the one lint warning in `AuthContext.tsx` | Hygiene | Dev | No | Open |
| 28 | Error monitoring (E8) | Build | Dev | No: after launch (owner, 2026-11-02) | Deferred |
| 29 | Accessibility AA pass and mobile performance budget (Feature 21) | Test | Dev | No (optional after launch) | Not started |

Backend-only launch items (Features 8, 9, 11, 12, 13, 14, 15, 16) are tracked in plan §0.2 and the backend's day plan.

---

## 5. Visual polish (beautification)

Found by reading the code on 2026-12-01. **P0 comes first**, because a screenshot review may change the order.

| # | Screen or area | Finding | Proposed change | Size |
|---|---|---|---|---|
| P0 | Every screen | No screenshot review since the UI refresh (2026-10-22); notes, vocab and the tutor admin were built later | Screenshot every route per role at 390 px and 1440 px (a throwaway Playwright script, as in the UR homes check) and add findings here | 0.5 day |
| P1 | Every screen | `document.title` is always "Lexly" | A `usePageTitle('Assessments')` hook → "Assessments · Lexly"; dynamic titles use ids or titles, never student names (§9.3) | 0.5 day |
| P2 | Top bar | Notifications bell with a permanent empty state | Remove it (or hide it behind a flag) until a notifications feature exists | 0.1 day |
| P3 | Library reading screens: `CaseLawDetail`, `StudyPanel`, `SectionDetail`, `Browse`, `Content` (about 50 hex colours) | Hard-coded greys, white and per-tone colours that UR.4/UR.5 didn't convert | Move to `--lx-*` tokens (add `--lx-surface`, `--lx-text-muted` if missing); keep the serif for legal text | 1 day |
| P4 | Shell and shared parts: `AppLayout`, `ui.module.css`, `Dashboard`, auth, Home, tutor (about 60 hex colours and rgba shadows) | Same | Tokens for surfaces, shadows and chart strokes | 0.5 day |
| P5 | Profile (`SimplePage.module.css`) | One card with a definition list; used by every role | Account page with sections (Profile, Plan & billing for S_STUDENT, Security, Delete account), matching the UR cards | 0.5 day |
| P6 | Study hub | The Bare acts table isn't `HomeTable` yet (UR review note) | Use `HomeTable` for the same table/card switch at 768 px | 0.25 day |
| P7 | SUPERADMIN Overview | Two requests for colleges (UR review note) | One shared query | 0.1 day |
| P8 | Loading states | `LoadingState` (41 screens) draws the same grey bars everywhere, so tables, cards and detail pages jump when data arrives | Shape-matched skeleton variants (`table`, `cards`, `detail`) for the busiest screens: Library lists, assessment lists, grading grid, notes | 0.5 day |
| P9 | Empty states | Plain text except the assessment lists' maxim title | One `EmptyState` pattern with an icon, a title and the next action on every list (notes, library notes, billing history, analytics) | 0.5 day |
| P10 | Signed-out pages | Only sign-in and register exist; no footer | Footer with legal links and the support address (E4); a landing page if item 21 is approved, built from the auth hero and the brand | 1 day (landing) |
| P11 | New billing screens | None exist yet | Design in the UR language: plan cards with the pastel tones, a clear "Starts {date}" and trial countdown, and the return page using the pulsing spark only for AI (UR rule), so a normal spinner while confirming | part of Step 4 |
| P12 | Reading on paper | Students print sections and case laws | A print stylesheet for section and case-law pages (hide the shell, serif text, URL footnotes) | 0.25 day, optional |

---

## 6. Suggested order and calendar

| Week | Frontend | Backend (for reference) | Owner |
|---|---|---|---|
| 1 | Step 0, Step 1, Step 2 | none | Approve §0 and its proposals; give the support address; start PhonePe onboarding, hosting, email provider and legal text (long lead times) |
| 2 | Step 3, start Step 4 | proposal 9 (timed-out payments) if approved | Set plan prices on a staging account |
| 3 | Step 4, Step 5 | 6a starts | none |
| 4 | Step 11 polish (P0–P9), Step 7 | 6a, rate limits | Legal text, landing-page decision |
| 5 | Step 6 (F6a) | rate limits, AI cost controls | OpenAI rates, budget |
| 6 | Step 8, Step 9, Step 10 | open-in-view, security, account deletion | Hosting account and domain |
| 7–8 | E3 screens, E4 pages, P10 | object storage, production config, CI, email | Email provider |
| 9–10 | E1 deployment, E2 sandbox then live, Step 12 | E1, E2 | Go-ahead |

This follows the backend day plan's order (about 52 working days to launch from its Day 1). The frontend alone is about 25–30 days of it.
