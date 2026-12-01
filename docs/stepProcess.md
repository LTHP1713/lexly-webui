# Lexly webui — Step Process (current tasks)

Live tracker for the work in hand. The steps come from `Lexly-Frontend-Delivery-Plan.md`; the detailed record of each finished task goes in `progress/frontend_progress.md`.

**How to use:** keep one step **In progress** at a time. Tick a task when it's done and verified, add the date, and note blockers inline. When a step is finished, set it to Done, write its progress-log entry and move to the next step.

**Status values:** Not started · In progress · Blocked · Done

**Last updated:** 2026-12-01

---

## Now

**Current step:** Step 1 done, PR open for review (branch `test/close-out-f4-f5a-f5c`). **Next:** Step 2.

| Task | Status | Notes |
|---|---|---|
| Sync the docs with the backend and the go-live list | Done 2026-12-01 | In the Step 1 PR |
| Commit `docs/sync-2026-12` and open a PR | Done 2026-12-01 | Folded into the Step 1 PR (branch `test/close-out-f4-f5a-f5c`) |
| Owner: approve plan §0 and its proposals (§0.6) | Blocked | Owner review |
| Owner: support address for refunds and contact | Blocked | Owner |

---

## Steps

| Step | Work | Status | Branch / PR | Notes |
|---|---|---|---|---|
| 0 | Test environment (local DB, gateway off, AI service on OpenAI, Chromium path) | Done 2026-12-01 | — | Backend on local Postgres, gateway off, UTC, AI on |
| 1 | Close out F4, F5a, F5c (Feature 2) | Done 2026-12-01 | `test/close-out-f4-f5a-f5c` | PR open |
| 2 | Remove Solo practice (Feature 3) | Not started | — | |
| 3 | Library notes, F5d (Feature 4) | Not started | — | UI spec first |
| 4 | Trial, plans and billing, F8a (Feature 5) | Not started | — | Decide §0.6 proposals 5 and 9 first |
| 5 | Checkout and return page, F8b.1 (Feature 6) | Not started | — | Against mocks |
| 6 | C_ADMIN analytics, F6a (Feature 7) | Not started | — | Waits for backend 6a or an agreed §12a |
| 7 | Rate-limit copy (Feature 8) | Not started | — | Waits for backend |
| 8 | CSP and dependency audit (Feature 12) | Not started | — | |
| 9 | Delete my account (Feature 13) | Not started | — | Waits for backend |
| 10 | e2e regression with `open-in-view` off (Feature 11) | Not started | — | Waits for backend |
| 11 | Visual polish pass (P0–P12) | Not started | — | Screenshot review (P0) first |
| 12 | One journey per role and a staging rehearsal | Not started | — | Needs E1 |
| E1 | Hosting and HTTPS staging | Blocked | — | Owner: provider, domain, D6 |
| E2 | PhonePe live | Blocked | — | E1 and PhonePe onboarding |
| E3 | Email verification and password reset screens | Blocked | — | Email provider and backend endpoints |
| E4 | Terms, privacy, refund and contact pages | Blocked | — | Legal text and support address |

---

## Current step checklist

Copy the next step's tasks here when it starts, and tick them as you go.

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

---

## Log

Newest first, one line each.

- 2026-12-01: Step 1 Done; F5c spec written, F3/F4/F5c/F5a e2e pass against backend `main`; F5a Done-when checked.
- 2026-12-01: Step 0 Done; backend restarted on local Postgres with the gateway off, checkout 503 and local writes verified.
- 2026-12-01: Step 0 started; docker services and AI service (OpenAI) confirmed; backend still on Supabase, restart pending.

- 2026-12-01: Docs synced with backend `c83aebb`; `Lexly-Frontend-Delivery-Plan.md` and this tracker created.
