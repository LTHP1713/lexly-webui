# Lexly webui — Step Process (current tasks)

Live tracker for the work in hand. The steps come from `Lexly-Frontend-Delivery-Plan.md`; the detailed record of each finished task goes in `progress/frontend_progress.md`.

**How to use:** keep one step **In progress** at a time. Tick a task when it's done and verified, add the date, and note blockers inline. When a step is finished, set it to Done, write its progress-log entry and move to the next step.

**Status values:** Not started · In progress · Blocked · Done

**Last updated:** 2026-12-10

---

## Now

**Current step:** Step 8 done (branch `feature/step8-csp-audit`). **Next:** Step 11 (visual polish).

| Task | Status | Notes |
|---|---|---|
| Sync the docs with the backend and the go-live list | Done 2026-12-01 | In the Step 1 PR (#15) |
| Re-check the step order against the backend and the code | Done 2026-12-09 | New execution order below |
| Owner: decide §0.6 proposals 5 and 7 | Done 2026-12-09 | See Decisions |
| Owner: decide §0.6 proposal 9 (timed-out payments) | Done 2026-12-09 | Accepted: flag them for review |
| Backend: `TIMED_OUT` review reason (proposal 9) | Done 2026-12-09 | `lexly-backend` PR #13 merged (`4254c49`): V26, reconcile job flags and audits, contract §14.4. Contract re-copied to `docs/Lexly-API-Contract.md` |
| Owner: approve the rest of plan §0 and its proposals | Blocked | Owner review |
| Owner: support address for refunds and contact | Blocked | Owner. Step 5 reads it from `VITE_SUPPORT_EMAIL`; the line is left out while unset. Must be set before E2 |

---

## Execution order (checked 2026-12-09)

Step numbers are IDs and keep their meaning in the delivery plan; this is the order to do them in. Checked against backend `main` (`c83aebb`; `4254c49` since PR #13) and webui `master` (`83f290b`).

| Order | Step | Can start | Why here |
|---|---|---|---|
| 1 | 2 Remove Solo practice | Now | No dependencies. Frees the S_STUDENT tab slot for Step 3 |
| 2 | 3 Library notes (F5d) | After Step 2 | Backend §11d is on `main`. Free for S_STUDENT (decision 2026-12-09), so no `PlanGate` here; needs a backend change, see Blockers |
| 3 | 4 Trial, plans and billing (F8a) | After Step 3 | Backend §14 on `main`, `/users/me` returns `access`. No auto-renew UI (decision 2026-12-09). Its e2e needs a DB seed helper (below) |
| 4 | 5 Checkout and return page (F8b.1) | After Step 4 | Uses Step 4's Buy and `refreshAccess()`. Support address is a placeholder until the owner gives it |
| 5 | 8 CSP and dependency audit | After Step 5 | Independent of backend work; the `<meta>` CSP fallback and `npm audit` need nothing else. Host headers wait for E1 |
| 6 | 11 Visual polish (P0–P9) | After Step 5 | After the billing screens exist, so they get the same pass. P10 waits for E4 and the landing-page decision |
| 7 | 6 C_ADMIN analytics (F6a) | When backend 6a lands, or on mocks once §12a is agreed | Backend has no analytics code yet |
| 7 | 7 Rate-limit copy | When backend Feature 8 lands | Only checkout raises `RATE_LIMITED` today, and nothing sends `Retry-After` |
| 7 | 9 Delete my account | When the backend endpoint lands | No endpoint yet |
| 7 | 10 `open-in-view` regression | When the backend branch exists | Not turned off anywhere in the backend yet |
| 8 | E3, E4 screens, P10 | When unblocked (owner inputs, backend E3) | |
| 9 | E1, then E2 and Step 12 | When hosting exists | Step 12's per-role e2e journeys can be written earlier; only the staging rehearsal needs E1 |

**Hidden work found:** Step 4's e2e needs an expired trial and a paid state. The backend has no test clock (`lexly.trial.days` is a whole number of days) and the e2e helpers can't write to the database, so add a small seed helper in `e2e/` that writes to the **local** Postgres (`docker exec … psql`). Safe only with the Step 0 overrides (never Supabase). About 0.25 day.

---

## Decisions (owner, 2026-12-09)

| Proposal | Decision | Effect |
|---|---|---|
| §0.6 proposal 7 and §11d.2 vs §14.1 | **Library notes are free for S_STUDENT for now** (not plan-gated) | Step 3 builds no `PlanGate` for `/library-notes`; Step 4 gates only `/tutor`, `/vocab`, `/maxims`. Backend still gates `/api/v1/library-notes` (`PlanRequiredFilter.GATED_PREFIXES`), so it needs a change, or students get `402` once the trial ends. The F8a "Done when" drops library notes. The free tab slot still goes to Library notes |
| §0.6 proposal 5 | **Remove auto-renew** from F8a | No auto-renew choice on `/plans`, no **Cancel auto-renew** on `/billing`, no `cancelSubscription` call. The mapper still reads `kind: AUTO_RENEW` and `cancelAtPeriodEnd` without breaking. Moved to E6. Plan F8a.5–F8a.6 to be corrected |
| §0.6 proposal 9 | **Accepted**: flag payments the reconcile job fails after 72 hours | Backend adds `reviewReason` `TIMED_OUT` (V26; 6a moves to V27). Step 4's Payments tab labels it ("No answer from PhonePe in 72 hours: check and refund if charged") and shows any other unknown reason by its raw name |

---

## Steps

| Step | Work | Status | Branch / PR | Notes |
|---|---|---|---|---|
| 0 | Test environment (local DB, gateway off, AI service on OpenAI, Chromium path) | Done 2026-12-01 | — | Backend on local Postgres, gateway off, UTC, AI on |
| 1 | Close out F4, F5a, F5c (Feature 2) | Done 2026-12-01 | `test/close-out-f4-f5a-f5c`, PR #15 merged | |
| 2 | Remove Solo practice (Feature 3) | Done 2026-12-09 | `chore/remove-solo-practice`, PR #16 merged | Order 1 |
| 3 | Library notes, F5d (Feature 4) | Done 2026-12-09 | `feature/f5d-library-notes`, PR #17 merged | Order 2. Free for S_STUDENT (backend PR #14 merged) |
| 4 | Trial, plans and billing, F8a (Feature 5) | Done 2026-12-09 | `feature/f8a-billing`, PR #18 merged | Order 3. No auto-renew. `TIMED_OUT` label. DB seed helper `e2e/db.ts` |
| 5 | Checkout and return page, F8b.1 (Feature 6) | Done 2026-12-09 | `feature/f8b1-checkout`, PR #19 merged | Order 4. Mocks plus a seeded local backend; support address from `VITE_SUPPORT_EMAIL` |
| 6 | C_ADMIN analytics, F6a (Feature 7) | Not started | — | Order 7. Waits for backend 6a or an agreed §12a |
| 7 | Rate-limit copy (Feature 8) | Not started | — | Order 7. Waits for backend |
| 8 | CSP and dependency audit (Feature 12) | Done 2026-12-10 | `feature/step8-csp-audit`, PR #20 | Order 5. Host header waits for E1. Node 26, audit clean |
| 9 | Delete my account (Feature 13) | Not started | — | Order 7. Waits for backend |
| 10 | e2e regression with `open-in-view` off (Feature 11) | Not started | — | Order 7. Waits for backend |
| 11 | Visual polish pass (P0–P12) | Not started | — | Order 6. Screenshot review (P0) first |
| 12 | One journey per role and a staging rehearsal | Not started | — | Order 9. Needs E1 for the rehearsal |
| E1 | Hosting and HTTPS staging | Blocked | — | Owner: provider, domain, D6 |
| E2 | PhonePe live | Blocked | — | E1 and PhonePe onboarding |
| E3 | Email verification and password reset screens | Blocked | — | Email provider and backend endpoints |
| E4 | Terms, privacy, refund and contact pages | Blocked | — | Legal text and support address |

---

## Current step checklist

Copy the next step's tasks here when it starts, and tick them as you go.

### Step 8 — CSP and dependency audit

- [x] Steps 0–5 checked complete; PR #19 merged into `master` (`a800953`) (2026-12-10)
- [x] CSP in `security-headers.ts`: `connect-src` the origin of `VITE_API_BASE_URL`, `frame-src blob:` for `PdfViewer`, no `data:` (build `assetsInlineLimit: 0`), no gateway origin (2026-12-10)
- [x] `<meta>` fallback in the built `index.html` (after `<meta charset>`); `vite preview` sends the full header set (CSP with `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`) for E1 to copy (2026-12-10)
- [x] Blob PDF in an iframe still renders under the policy in full Chromium (`object-src 'none'` doesn't block Chrome's PDF viewer) (2026-12-10)
- [x] `npm audit`: react-router 7.18.7 and vite 8.4.2 fixed (lockfile only). `undici` (jsdom, tests only) held at 8.11.2: the fixed versions need Node ≥ 22.19 and crash the test workers on this machine's 22.14 (2026-12-10)
- [x] `npm run test:e2e:csp` (production build under the CSP, `e2e/fixtures.ts` fails a test on any violation; probe confirmed it bites): every spec passes, F3/F4/F5a for real; F2's stale tab-bar expectation fixed (2026-12-10)
- [x] Commit and open a PR (PR #20, 2026-12-10)
- [ ] Host sends the headers from `securityHeaders()` (E1)
- [x] Node upgraded to 26.15.0 LTS (winget, owner approved); `npm audit fix` moved `undici` to 8.14.1, `npm audit` clean; vitest 5.1.2; test setup fix for Node 26's FormData and `File` (2026-12-11)

### Step 5 — Checkout and return page (F8b.1)

- [x] UI spec F8b.1 written (Buy's redirect and errors, the return page's states and polling) (2026-12-09)
- [x] Buy: same-tab redirect to an `https://` `redirectUrl` (was already in F8a); `403` converted-account copy added; `409`, `429`, `503` copy checked (2026-12-09)
- [x] `/billing/return?paymentId=`: `usePaymentPoll` (back-off 2 s → 15 s, "you can leave" after a minute, stops after 15 min with Check again; `404`/malformed → not found; `403` → converted), `refreshAccess()` and billing cache invalidation on `PAID`, refund line on `FAILED` (2026-12-09)
- [x] Support address as the build setting `VITE_SUPPORT_EMAIL` (left out while unset) (2026-12-09)
- [x] MSW tests: `PAID` (with refresh), queued pass, refresh failure, `FAILED` with and without the support address, long `PENDING` then Check again, network failure, `404`, malformed id, signed-out return through login, role guard, `403`; Buy redirect, non-https, `429`, `403` (2026-12-09)
- [x] `e2e/f8b1-return.spec.ts` 3/3 against the local backend (seeded payments); F8a and F0 e2e re-run (2026-12-09)
- [x] Commit and open a PR (2026-12-09)

### Step 4 — Trial, plans and billing (F8a)

- [x] UI spec F8a written (F8a.0, F8a.3–F8a.8); plan F8a rows corrected for no auto-renew and free library notes (2026-12-09)
- [x] 4a: `src/api/billing.ts`, `access` on the session user (missing → `NONE`, status read from the dates), `refreshAccess()` (2026-12-09)
- [x] 4b: access banner (trial, queued pass, last 3 days, ended on the Study hub); `PlanGate` on `/tutor` (question kept), `/vocab`, `/maxims` with Check again; locked Study hub placards (2026-12-09)
- [x] 4c: `/plans` (one-time passes, start date, 503 / 409 / 429 copy, refund line) and `/billing`; Profile link (2026-12-09)
- [x] 4d: SUPERADMIN `/admin/billing` (Plans in rupees, Subscriptions with Revoke, Payments with Needs review, `TIMED_OUT` label, Mark resolved); Billing nav item, off the phone tab bar; Overview "Payments to review" placard (2026-12-09)
- [x] 4e: billing audit summaries; unit tests; DB seed helper `e2e/db.ts` (F5d spec uses it too); `e2e/f8a-billing.spec.ts` 6/6; F0, F1, F5a, F5b, F5d e2e re-run (2026-12-09)
- [x] Commit and open a PR (2026-12-09)

### Step 3 — Library notes (F5d)

- [x] Backend: library notes ungated (`lexly-backend` PR #14, merged `0f6abd2`); contract re-copied (2026-12-09)
- [x] UI spec F5d written (2026-12-09)
- [x] `src/api/libraryNotes.ts`, `queryKeys.libraryNotes`; `NoteBase` and the shared card frame, list, upload plumbing (2026-12-09)
- [x] S_STUDENT `/library-notes` (category chips, debounced search, URL state, View / Download) and the **Notes** tab (2026-12-09)
- [x] SUPERADMIN `/admin/library-notes` under Content: upload with category suggestions, edit, replace, delete (2026-12-09)
- [x] `LIBRARY_NOTE` audit summaries (2026-12-09)
- [x] Unit tests; `e2e/f5d-library-notes.spec.ts` 6/6; F0 and F5c e2e re-run (2026-12-09)
- [x] Commit and open a PR (2026-12-09)

### Step 2 — Remove Solo practice

- [x] Delete `src/pages/PracticePage.tsx` and the `/practice` route (2026-12-09)
- [x] Remove the Practice nav item and the `/practice` area from `roles.ts`; update `roles.test.ts` (2026-12-09)
- [x] Remove the Study hub "coming soon" line; correct the `CONVERTED` note in `UsersImportPage.tsx` (2026-12-09)
- [x] Update `e2e/f0-session.spec.ts` (`/practice` is Not Found) and the UI spec F0.1, F0.3 and later mentions (2026-12-09)
- [x] Build, lint, unit tests, F0 e2e against the local backend (2026-12-09)
- [x] Commit and open a PR (2026-12-09)

### Step 0 — Test environment

- [x] Postgres (5432), Redis (6379), AI service (8000) and its DB (5433) up in docker (2026-12-01)
- [x] AI service on OpenAI: `gpt-5-mini`, `text-embedding-3-small` (`LLM_PROVIDER` blank in `.env`, so it falls back to OpenAI) (2026-12-01)
- [x] Chromium at `…/ms-playwright/chromium_headless_shell-1243/…/chrome-headless-shell.exe`; set `PW_CHROMIUM_PATH` inline per run (2026-12-01)
- [x] Backend restarted with overrides (2026-12-01). The one on 8080 had been started plainly from `C:\LIS\Lexly` (Supabase + PhonePe sandbox, no UTC) and was stopped. Start it with env `SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/lexly`, `SPRING_DATASOURCE_USERNAME/PASSWORD=lexly`, `LEXLY_AI_SERVICE_URL=http://localhost:8000`, `LEXLY_AI_SERVICE_API_KEY=<SERVICE_API_KEY>` and `./mvnw spring-boot:run "-Dspring-boot.run.jvmArguments=-Duser.timezone=UTC -Dlexly.billing.gateway= -Dlexly.billing.phonepe.client-id= -Dlexly.billing.phonepe.client-secret="`
- [x] Verified 2026-12-01: login as SUPERADMIN works (e2e password `lexly-superadmin-e2e-1`), the student checkout answers `503 PAYMENTS_UNAVAILABLE`, rows land in local Postgres

### Step 1 — Close out F4, F5a and F5c

- [x] Step 0 environment ready (backend on local Postgres, gateway blank, AI service up) (2026-12-01)
- [x] Write `e2e/f5c-notes.spec.ts` (2026-12-01)
- [x] F5c e2e passes against backend `main` (7/7, 2026-12-01)
- [x] `e2e/f3-assessments.spec.ts` and `e2e/f4-grading.spec.ts` pass on `master` (11/11 desktop, 2026-12-01)
- [x] Re-index the tutor; `e2e/f5a-tutor.spec.ts` passes (after three drift fixes, 2026-12-01)
- [x] F5a "Done when" checked in the browser (quota, AI unavailable, re-index 409, spend chart) (2026-12-01)
- [x] Mark F4, F5a and F5c Done in the plan, the status report and the progress log (2026-12-01)
- [x] Commit and open a PR (2026-12-01)

---

## Blockers and open questions

| Date raised | Item | Waiting on |
|---|---|---|
| 2026-11-02 | Go-live list (plan §0) and its proposals | Owner |
| 2026-11-02 | Support address for refunds | Owner |
| 2026-12-01 | Public landing page at `/` (new screen) | Owner decision |
| 2026-12-01 | Backend contract inconsistencies (plan §0.6 item 8) | Backend repo |
| 2026-12-09 | Delivery plan and implementation plan still list auto-renew (F8a.5–F8a.6), gated library notes and the old step order | Docs follow-up |

---

## Log

Newest first, one line each.

- 2026-12-11: Node 26.15.0 installed; `undici` audit fixed, `npm audit` clean; upload tests fixed for Node 26 (`File` swap in the test setup); 373 unit tests, F0/F5d/F8b.1 e2e under the CSP.
- 2026-12-10: Step 8 Done; CSP (meta + preview headers), audit fixed except dev-only `undici` (Node 22.14), full e2e under the CSP passes (F2 expectation fixed), 373 unit tests.
- 2026-12-10: Steps 0–5 confirmed complete; PR #19 merged (`a800953`).
- 2026-12-09: Step 5 Done; F8b.1 return page built, 371 unit tests, F8b.1 e2e 3/3, F8a 6/6, F0 pass against the local backend (gateway off, seeded payments).
- 2026-12-09: Step 4 Done; PR #18 merged (`a7ecf75`).
- 2026-12-09: Step 3 Done; F5d built, library notes free (backend PR #14), F5d e2e 6/6, F0 4/4, F5c 6/6. Backend restarted on `main` `0f6abd2` (V26 applied locally).
- 2026-12-09: Step 2 Done; `/practice` removed and Not Found, F0 e2e 4/4 (2 skipped as before).
- 2026-12-09: Proposal 9 accepted and merged in the backend (PR #13, `TIMED_OUT`, V26); contract re-copied.
- 2026-12-09: Step order re-checked against backend `main`; new execution order. Owner: library notes free for S_STUDENT, auto-renew removed from F8a; proposal 9 open.
- 2026-12-01: Step 1 Done; F5c spec written, F3/F4/F5c/F5a e2e pass against backend `main`; F5a Done-when checked.
- 2026-12-01: Step 0 Done; backend restarted on local Postgres with the gateway off, checkout 503 and local writes verified.
- 2026-12-01: Step 0 started; docker services and AI service (OpenAI) confirmed; backend still on Supabase, restart pending.

- 2026-12-01: Docs synced with backend `c83aebb`; `Lexly-Frontend-Delivery-Plan.md` and this tracker created.
