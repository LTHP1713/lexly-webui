# Lexly Frontend — Status Report

**Date:** 2026-12-01
**Repo state:** `master` at `0cb8c86` (PR #14, F5c review fixes). Backend `main` at `c83aebb` (2026-11-02). `lexly-ai-service` `main` at `225699d`.
**Compared against:** `Lexly-Frontend-Implementation-Plan.md` (go-live list §0, revised 2026-11-02), `Lexly-API-Contract.md` (re-copied from the backend on 2026-12-01) and `docs/progress/frontend_progress.md`.
**Method:** docs, git history and code. The app, the backend and the tests were not run for this report. The last recorded runs are listed in §3.
**History:** the earlier reports (2026-10-13 to 2026-10-18, phase by phase) are in git history; the progress log has every task.

---

## 1. Summary

| Phase | What it is | State |
|---|---|---|
| F0 | Clean-up & foundations | **Done** 2026-10-14 |
| F1 | Identity, roles, SUPERADMIN & content admin | **Done** 2026-10-14 |
| F2 | College administration | **Done** 2026-10-14 |
| F3 | Assessments & answering | **Done** 2026-10-16 (F3.9 dropped) |
| F4 | Manual grading & student results | **Done** 2026-12-01: e2e passed against backend `main` |
| F5 | AI evaluation UI | **On hold** with backend Phase 5 (2026-10-19) |
| F5a | AI legal tutor | **Done** 2026-12-01: real re-index on OpenAI, e2e passed; quota, AI unavailable, re-index `409` and spend chart checked in the browser |
| UR | UI refresh (shell, role homes, brand) | **Done** (PR #7, 2026-10-22) |
| F5b | Vocab & Maxims | **Done** 2026-10-26 |
| F5c | Subject notes | **Done** 2026-12-01: `e2e/f5c-notes.spec.ts` written, passes against backend `main` |
| F5d | Library notes | **Done** 2026-12-09: `/library-notes` (S_STUDENT, free) and `/admin/library-notes`; e2e passes against backend `main` |
| F8a | Trial, plans & billing | **Done** 2026-12-09: access banner, `PlanGate` on the tutor, Vocab and Maxims, `/plans`, `/billing`, `/admin/billing` (plans, subscriptions, payments review); no auto-renew; e2e passes against backend `main` with the gateway off |
| F8b | Checkout & hardening | F8b.1 **built** 2026-12-09 against mocks and a seeded local backend: Buy redirects to PhonePe, `/billing/return` polls the payment and refreshes access. The real gateway test is E2. F8b.2–F8b.7 not started |
| F6a | C_ADMIN analytics (Sync) | Not started (backend not built; contract §12a PROPOSED) |
| F6a-2, F6b | Rankings; AI analysis | Optional after launch |
| F7 | Solo practice | **Deferred** 2026-11-02; the `/practice` placeholder was removed on 2026-12-09 (Step 2) |

## 2. What a user can do today, per role

- **SUPERADMIN:** colleges and their C_ADMINs; acts, sections and case laws (edit, link, bulk JSON import); library notes; plan prices, revoking a plan and the payments review (billing); audit log; tutor re-index and AI spend; Overview home.
- **C_ADMIN:** users (add, edit, reset, remove, CSV/XLSX import), subjects and professor mapping, notes (metadata, delete), audit log; Overview home.
- **C_PROFESSOR:** assessment drafts, publish, submissions grid, answer review with the PDF, draft and approve grades, subject notes (upload, edit, replace, delete); Teaching desk home.
- **C_STUDENT:** assessments with per-question upload and submit, results, subject notes (view, download); My studies home.
- **S_STUDENT:** the Library (bare acts, sections, case laws, search), library notes (free), Vocab & Maxims, the tutor; Study hub home. A 3-day trial with a countdown banner; once it ends the tutor, Vocab and Maxims show `PlanGate`. Plans (Buy answers "not available yet" until the gateway is on and Step 5 adds the redirect) and Plan & billing.
- **Every role:** the tutor, the Library, Vocab & Maxims, Profile, change password.

## 3. Last recorded checks

| Check | Result | When, on what |
|---|---|---|
| Lint, build, unit tests | Lint clean (one older warning), build passes, 352 tests pass (a few time out under full load; they pass alone) | 2026-12-09, branch `feature/f8a-billing` |
| `e2e/f8a-billing.spec.ts` | 6 passed (desktop) | 2026-12-09, backend `main` `0f6abd2` on local Postgres, gateway off |
| `e2e/f5d-library-notes.spec.ts`, F0, F1, F5a, F5b | Passed (F1's C_ADMIN tab list corrected) | 2026-12-09, same setup |
| `e2e/f3-assessments.spec.ts`, `e2e/f4-grading.spec.ts` | 11 passed (desktop; the phone project skips these stateful specs) | 2026-12-01, `master` + branch `test/close-out-f4-f5a-f5c`, backend `c83aebb` on local Postgres |
| `e2e/f5c-notes.spec.ts` | 7 passed | 2026-12-01, same setup |
| `e2e/f5a-tutor.spec.ts` | 3 passed (re-index test in one run, setup + student test in the next) | 2026-12-01, same setup, AI service `225699d` on OpenAI |
| `e2e/f5a-tutor.spec.ts` | 3 skipped (no AI service) | 2026-11-02 |
| `e2e/f5b-glossary.spec.ts` | 6 passed | 2026-10-26, backend `fbe14dd` |
| `e2e/f5c-notes.spec.ts` | Not written | — |
| F0–F3 e2e | Passed | 2026-10-20 (UR), backend `feature/phase5a` |
| Axe | No violations on about 40 screens | 2026-10-20 (UR) |

## 4. Gaps and risks

- **Backend local config:** running `lexly-backend` from its root uses hosted Supabase and the PhonePe sandbox. Override both before any e2e (CLAUDE.md).
- **No public pages:** no terms, privacy, refund, contact or landing page; `/` redirects to sign-in.
- **No password recovery for S_STUDENTs** (E3): no backend endpoint yet.
- **Tests:** with 352 tests, a full `npm test` run times out 3-10 first-in-file tests at 5 s under load (a different set each run); the same files pass alone. Worth raising `testTimeout` or the pool settings.
- **Contract master leftovers** (plan §0.6 item 8): §11d.2 vs §14.1 was fixed by backend PR #14; §14.1 still says "after a payment or a grant"; §2.1 doesn't show `access`.

## 5. Next

`Lexly-Frontend-Delivery-Plan.md` has the steps. In short: ~~close out F4, F5a and F5c → remove Solo → F5d → F8a~~ (done) → checkout → F6a → CSP and account deletion → polish → E1–E4 with the owner's inputs.
