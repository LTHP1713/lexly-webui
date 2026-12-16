# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`lexly-webui`: the React web frontend for Lexly, a law intelligence platform (bare acts and sections, case laws, and the planned college assessments with AI grading). It is a Vite + React 19 + TypeScript SPA with React Router 7 and CSS Modules, and no UI kit. Its only runtime dependencies are React, the router and the self-hosted Source Serif 4 font. It talks to the Spring Boot backend `lexly-backend` (separate repo, locally at `C:\LIS\Lexly`) at `http://localhost:8080/api/v1`.

## Commands

```bash
npm install
cp .env.example .env    # first time only
npm run dev             # http://localhost:5173 (the only origin the backend's CORS allows)
npm run build           # tsc -b type-check + vite build — the main correctness check
npm run lint            # oxlint (.oxlintrc.json)
npm run preview         # the build, with the host's security headers (CSP)
```

- Tests: `npm test` (Vitest + Testing Library + MSW; route tests render the real `App` via `src/test/renderApp.tsx`, and any unmocked request fails the test). `npm run test:e2e` runs the Playwright golden paths in `e2e/` against a running backend (see Current state for the Chromium path). `npm run test:e2e:csp` runs the same suite on the production build under the CSP (`playwright.csp.config.ts`: builds, then `vite preview` on 5173, so stop `npm run dev` first); specs import `test` from `e2e/fixtures.ts`, which fails a test on any CSP violation.
- Node: 26 LTS on this machine since 2026-12-11 (jsdom needs `^22.22.2`, `^24.15` or `>=26`). On Node 26 the built-in fetch looks up the global `File` (jsdom's in tests) when Node's `FormData` wraps a Blob and when it parses a multipart body; `src/test/setup.ts` swaps Node's `File` in for just those calls. Without it every upload test fails.
- To run the backend locally: in `lexly-backend`, `docker compose up -d`, then `./mvnw spring-boot:run "-Dspring-boot.run.jvmArguments=-Duser.timezone=UTC"`. The dev SUPERADMIN is `superadmin@lexly.local` / `lexly-superadmin-dev` and must change its password on first login.
- No formatter is configured. Match the surrounding code (single quotes, semicolons and 2-space indent; only the Vite template files `main.tsx` and `vite.config.ts`, and the Playwright files in `e2e/`, `playwright.config.ts` and `playwright.csp.config.ts`, omit semicolons).

## Source of truth / design docs

- `docs/Lexly-Frontend-Implementation-Plan.md`: phases F0–F8, target architecture, error-code catalogue (§3.6), security rules (§9) and working agreement (§10). Read it before starting a task.
- `docs/Lexly-UI-Spec.md`: layout, data, states and copy per screen. Each phase's spec is written before that phase starts (F0 and F1 are written).
- `docs/Lexly-API-Contract.md`: a **copy** of the backend's `docs/Lexly-API-Contract_backend.md`, which is the master. Re-copy it when it changes; don't edit it here first.
- `docs/Lexly-Frontend-Status-Report.md`: what is built against the plan.
- `docs/Lexly-Frontend-Delivery-Plan.md`: the step-by-step build order for what is left, what is needed before going live, and the visual polish list.
- `docs/stepProcess.md`: the live tracker of current tasks (current step, its checklist, blockers). Read it at session start and update it as tasks finish.
- `docs/progress/frontend_progress.md`: every task gets an entry (date, status, what changed, how it was verified against the live backend, notes). At session start, read it and continue from In Progress / Blocked.
- The design (TDD v2) was frozen on 2026-10-12 in the backend repo (`docs/Lexly-TDD.md`, `docs/Lexly-Implementation-Plan.md`). Don't reopen settled decisions. Open decisions D1–D9 are in plan §7; ask the user before deciding one.
- Frontend phase F*n* mirrors backend Phase *n*. It starts once that phase's contract is agreed and is Done only after the backend phase is merged and the task has been exercised against the live backend.
- **Current state (2026-12-09):** backend `main` (`0f6abd2`) has Phases 0–4, 5a, 5b, 5c, 5d (library notes, free for S_STUDENTs since PR #14), 8a (trial & billing) and 8b (PhonePe adapter, gateway **off**; payments pending 72 h are flagged `TIMED_OUT`, PR #13), with grants removed and paid time starting after the trial. Frontend: F0–F5d, F8a, F8b.1 and the UI refresh are Done (F5 aside); Solo practice was removed (Step 2), F5d (Step 3) and F8a (Step 4) are merged, and F8b.1 checkout and the `/billing/return` page are on `feature/f8b1-checkout` (Step 5). Next is Step 8, CSP and dependency audit. Phase 5 (AI grading) / F5 are **on hold** and Solo practice (Phase 7 / F7) is **deferred** (2026-11-02): don't build either. The build order is the go-live list in plan §0, broken into steps in `docs/Lexly-Frontend-Delivery-Plan.md`: close out F4/F5a/F5c → remove Solo → F5d → F8a → checkout (F8b.1) → F6a → CSP, account deletion → E3/E4 screens. Lexly goes live only once online payment works on staging. The backend you test against must be running the phase's code: an older running build answers `No endpoint GET …` for newer routes.
- **Backend local config (check before any e2e):** the backend's gitignored `config/application.yml` points it at **hosted Supabase** and turns on the **PhonePe sandbox**, even with `docker compose up`. Override both (local Postgres, blank `lexly.billing.gateway`) before an e2e run, or test data lands in Supabase.
- **AI service (F5a):** the browser never calls `lexly-ai-service` (`C:\Users\ashwa\lexly-ai-service`, FastAPI + pgvector, **OpenAI** since PR #3 on 2026-11-20, Gemini before); only the backend does, with an API key. To run it: set its `.env` (OpenAI key, `SERVICE_API_KEY`) and `docker compose up -d` there (`http://localhost:8000`). Start the backend with `LEXLY_AI_SERVICE_URL=http://localhost:8000` and `LEXLY_AI_SERVICE_API_KEY` = the service's `SERVICE_API_KEY`, then Re-index once from `/admin/tutor` (until then every answer is "not found"). Without the service every ask is `503 AI_UNAVAILABLE`, which is handy for the failure UI. Its Postgres is on 5433; the backend's own Postgres (5432) and Redis must be up too, or login fails with `INTERNAL_ERROR`.
- **E2E:** `npm run test:e2e` needs the backend running and `PW_CHROMIUM_PATH` pointing at the installed `chromium_headless_shell-1243` (`…/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-win64/chrome-headless-shell.exe`). `e2e/f3-assessments.spec.ts` waits for a real due date and the close job, so it takes about 4 minutes; `e2e/f4-grading.spec.ts` grades on an open assessment and takes under a minute. `e2e/f5a-tutor.spec.ts` needs the AI service too (it skips with a message when the service or the tutor endpoints are missing), re-indexes for real and uses real quota on a fresh student; `E2E_TUTOR_QUESTION` overrides its question. Shared API setup helpers are in `e2e/api.ts`; database seeding (local Postgres only) is in `e2e/db.ts`. `e2e/f8a-billing.spec.ts` changes the plans' prices and puts them back afterwards. `e2e/f8b1-return.spec.ts` seeds payments in the local Postgres and drives `/billing/return` (the gateway stays off).

## Architecture

`@/` maps to `src/` (in both `vite.config.ts` and `tsconfig.app.json`).

- `src/api/`: one module per backend area (e.g. `auth`, `users`, `content`, `caselaws`, `colleges`, `collegeUsers`, `subjects`, `audit`, `professor`, `grading`, `student`, `tutor`, `vocab`; `assessments` holds what the professor and student modules share). Each defines the UI model types and `to<Model>()` mappers that normalise DTOs (blank → `null`, missing list → `[]`), so components never see raw backend quirks. Keep the backend's list order (`display_order`); don't re-sort.
- `src/api/client.ts`: `apiClient.get/post/put/delete`, the only way to call the backend.
  - Attaches `Authorization: Bearer` from the session store, and sets JSON `Content-Type` when there is a body.
  - Non-2xx responses become `ApiError { code, message, status }` from the backend's `{ error, message }` body. A failed fetch becomes `NETWORK_ERROR`. **Branch on `code`, never on `message` or HTTP status.**
  - On a 401 it refreshes silently once and retries. All refreshes share one in-flight promise per tab and a Web Lock (`lexly-auth-refresh`) across tabs, because each refresh rotates the cookie and a parallel one would fail.
  - Cache modes for GETs: `no-cache` in dev (backend edits show at once; a cheap 304 via ETag); `reload` for 5 minutes after a logout or an expired session (a timestamp in `localStorage`), so the next user never sees the previous user's cached responses.
  - `skipAuthHandling` + `credentials: 'include'` are used only by the auth endpoints. The refresh cookie is scoped to `/api/v1/auth`.
- `src/auth/`:
  - `session-store.ts` holds the session in module memory. It is not React state and not Web Storage, so `client.ts` can use it outside React.
  - `AuthContext` mirrors the store via `useSyncExternalStore`. The status starts as `loading`, then `bootstrapSession()` calls `/auth/refresh` + `GET /users/me`, and `SessionPending` shows meanwhile.
  - Guards: `RequireAuth`, `RedirectIfAuthenticated` (signed-in users → their role home) and `RequireRole` (role list per route group in `App.tsx`; homes and nav in `auth/roles.ts`). UI role checks are only a convenience; the server enforces access.
- Routing: `main.tsx` uses a data router (`createBrowserRouter` with one `*` route rendering `App`) so `useBlocker` works. The actual routes live in `App.tsx` `<Routes>`. Authenticated pages render inside `AppLayout`: from 768 px a black frame with a collapsible sidebar (`sidebarFor`, collapsed by default, kept in `localStorage` `lexly.sidebar`) and a white panel with a top bar; below 768 px a top bar and a floating tab bar (`navFor`, ≤ 5 items); and a wide layout for the work areas (`isWidePath`: `/sections/*`, `/caselaws/*`, `/admin/**`, `/college/**`, `/professor/**`, …).
- Data fetching: `hooks/useApiQuery(key, fetcher)` runs the fetch when `key` changes (`null` means don't fetch), exposes `idle/loading(staleData)/success/error` + `retry`, and drops superseded responses. `fetcher` must be fully determined by `key`. Lists and anything mutations must refresh use `hooks/useCachedQuery` (TanStack Query, same result shape) with keys from `lib/queryClient.ts` `queryKeys` (its `refetchInterval` option polls); the cache is cleared when the signed-in user changes.
- `config/features.ts`: `VITE_API_*` flags gate Home cards for endpoints that aren't in TDD v2. Keep them `false` (D3). `VITE_HOME_MOCKS` (dev only) renders sample Home states from `dev/homeMocks.ts`.
- Pages are under `src/pages/<area>/`: `auth`, `content` (Library), `home` (S_STUDENT), `admin` (SUPERADMIN), `college` (C_ADMIN), `professor`, `student`, `audit`, `tutor`, `glossary` (Vocab and Maxims, every role, like the Library), `notes` (subject notes, shared by three roles), `libraryNotes`, `billing` (S_STUDENT plans and billing). Each role area is a lazily loaded route chunk (plan §3.1–3.2). Role homes (UI spec UR.3): `/admin` and `/college` Overview, `/professor` Teaching desk, `/student` My studies, `/dashboard` Study hub, built from `components/dashboard/` (hero, placards, action card, `HomeTable`); the professor and student lists are `/professor/assessments` and `/student/assessments`. Home tests mock what each home loads with `src/test/homes.ts`.
- Tutor (F5a): `src/api/tutor.ts` (§11a: ask, quota, conversations, index runs, AI spend). `pages/tutor/` is `/tutor/:conversationId?`, one optional-segment route open to every role (like the Library, not in `AREAS`), so the in-flight question survives a new chat getting its id. `tutorFormat.ts` holds the `[n]` marker parser (answers are rendered as text nodes only) and the quota/expiry formats. `pages/admin/tutor/` is `/admin/tutor?tab=index|spend` (re-index with 5 s polling while a run is `RUNNING`, a hand-drawn SVG spend chart; no chart library). Test fixtures and MSW handlers for §11a are in `src/test/tutor.ts`.
- Notes (F5c): `src/api/notes.ts` (§11c; `NoteBase`, `checkNoteFile`, `saveDownload`) and `pages/notes/` (`NoteCard` / `NoteCardFrame`, `NoteResults`, `NoteDialogs`, `NoteFormParts`, `noteUpload.ts`, `useOpenNote`) serve `/professor/notes`, `/student/notes` and `/college/notes`. `auth/roles.ts` has `navFor` (sidebar, every item) and `tabsFor` (phone tab bar, ≤ 5). Fixtures in `src/test/notes.ts`.
- Library notes (F5d): `src/api/libraryNotes.ts` (§11d) and `pages/libraryNotes/` serve S_STUDENT `/library-notes` (the **Notes** tab; free, no plan gate, owner 2026-12-09) and SUPERADMIN `/admin/library-notes` (under Content). They reuse the F5c card frame, list and upload plumbing. Fixtures in `src/test/libraryNotes.ts`; `e2e/f5d-library-notes.spec.ts` ends a trial through `e2e/db.ts` on the **local** Postgres.
- Trial and billing (F8a): `src/api/billing.ts` (§14; paise, `formatPaise`, `rupeesToPaise`). The session user carries `access` (`NONE` for other roles and old backends); read it with `accessStatusAt` (from the dates) through `components/billing/useStudentAccess` / `usePlanGate`. `refreshAccess()` (on `useAuth`) refreshes the token and `/users/me` after a purchase or **Check again**. `components/billing/` has `AccessBanner` (in `AppLayout`) and `PlanGate` (on `/tutor`, `/vocab`, `/maxims`; library notes are free). `pages/billing/` is S_STUDENT `/plans` and `/billing` (reached from Profile and the banner, not the tab bar); `pages/admin/billing/` is `/admin/billing?tab=plans|subscriptions|payments`. **No auto-renew** (owner, 2026-12-09) and no grants. Fixtures in `src/test/billing.ts`. Checkout (F8b.1): Buy redirects the tab to PhonePe's `https://` `redirectUrl`; `pages/billing/PaymentReturnPage` + `usePaymentPoll` serve `/billing/return?paymentId=` (polls the payment with back-off, `refreshAccess()` on `PAID`). The support address is the build setting `VITE_SUPPORT_EMAIL` (`config/support.ts`; line left out while unset). `e2e/db.ts` seeds the **local** Postgres through `docker exec psql` (ended trial, paid pass, flagged payment); never use it against a hosted database.
- Run Vitest from PowerShell (or a shell started in the repo root): from a Bash shell whose working directory moved, every test failed with "Vitest failed to find the runner" (2026-12-09). A full run times out a few first-in-file tests at 5 s under load (a different set each time); rerun those files alone.

## Conventions

- **Styling:** CSS Modules only. Colocate `<Name>.module.css` next to the component, or use a shared one such as `AuthForm.module.css`. Use the `--lx-*` design tokens in `src/index.css` (UI refresh palette, UI spec UR.1): `--lx-sans` (Manrope) for all interface text, `--lx-serif` (Source Serif 4) only for legal reading text; pastels (`--lx-lavender` / `-mint` / `-cream` / `-sky`) mark categories and pair only with their `-ink`. Pair status colours with a text label.
- **URL state:** filters, query and page live in the URL. The page is 1-based in the URL and 0-based on the wire. Router state is only an optional "back to results" hint.
- **States:** every card and list has loading, empty and error states (`components/QueryStates`). One failing card never blanks a page.
- **Errors in the UI:** map backend codes and messages to friendly text (`pages/auth/authForm.ts`, `pages/admin/contentForm.ts`). Never show raw bodies or stack traces. Map server `VALIDATION_ERROR` paths to inline field and row errors plus an error summary. Client-side limits mirror the server's `@Size` constraints.
- **Forms:** no form library. Build on `Field`, `contentForm.ts`, `RepeatableList` and `useUnsavedChangesGuard` (`useBlocker` + `beforeunload`).
- **Accessibility:** one `<h1>` per screen, landmarks, `aria-live` for async results, `aria-busy` while refetching, everything keyboard-operable, and colour never the only signal.
- **TypeScript:** `verbatimModuleSyntax` is on, so use `import type` / inline `type` imports for types. `erasableSyntaxOnly` is on, so don't use enums, namespaces or parameter properties; use string-literal unions. `noUnusedLocals` / `noUnusedParameters` are on.
- **Comments:** JSDoc on exported types and non-obvious functions, explaining the *why* (see `client.ts`, `session-store.ts`).

## Security rules (plan §9)

- The CSP and security headers live in `security-headers.ts` (root): the build puts the policy in a `<meta>`, `vite preview` sends the full headers, and the host must send them too (E1). A new origin (API, fonts, scripts, frames) needs a change there, and the owner's approval first.
- The access token stays in memory only, and the refresh token only in the `HttpOnly` cookie. No auth data in `localStorage` or `sessionStorage`.
- Render all backend text as plain text. Never use `dangerouslySetInnerHTML`, including for AI output. The only markup handling is `HighlightedSnippet` (`<b>` → `<mark>`) and the study panel's `RichText`, both built from text nodes.
- Student answers, feedback and marks are personal data. Keep them out of URLs, logs and analytics. URLs carry ids, never names or roll numbers.
- A 404 for another college's or professor's resource is shown as Not Found, never as "no access".
- Ask the user before adding a new dependency, third-party script or network origin.

## Git

- Conventional Commits (`feat(student): per-question answer upload`), one commit per task or small group of tasks.
- One branch per phase, cut from an up-to-date `master` (this repo's default branch). Never commit directly to `master`.
