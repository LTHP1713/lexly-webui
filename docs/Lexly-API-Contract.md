# Lexly — API Contract (v1)

**Status:** Draft for review, 2026-10-13
**Audience:** backend (`lexly-backend`) and frontend (`lexly-webui`) developers
**Based on:** `Lexly-TDD.md` v2 (frozen 2026-10-12), `Lexly-Implementation-Plan.md` and `Lexly-Frontend-Implementation-Plan.md`. Live endpoints were documented from the code on `feature/epic1` (working tree, 2026-10-13).
**Replaces:** `lexly-webui/docs/HOME_DASHBOARD_API_CONTRACT.md` and the endpoint tables in `Lexly-Frontend-Development-Master-Doc.md` §2.

This is the single source of truth for request and response shapes. The TDD says **what** each feature does; this document says **exactly what goes over the wire**. When code and this document disagree, fix one of them in the same PR.

### Status labels

| Label | Meaning |
|---|---|
| **LIVE** | Implemented on `feature/epic1`. Shapes are copied from the code |
| **LIVE → Pn** | Implemented, but changes in backend Phase *n* (the change is described inline) |
| **PROPOSED** | Derived from the TDD for review. Becomes **AGREED** when backend and frontend sign it off at the start of the phase |
| **AGREED** | Signed off; both sides build against it |
| **ADDED** | Not in TDD §8; added here because a screen needs it. Needs a TDD addendum line when agreed |
| **REMOVED** | Deleted by TDD v2. Do not call |

Change process: edit this file in the backend repo, bump the "Changelog" table at the end, and mention the change in both progress files.

---

## 0. Conventions (apply to every endpoint)

### 0.1 Base path, auth and identity
- Base path: `/api/v1`. JSON in and out (`application/json; charset=UTF-8`) unless stated (multipart uploads, PDF downloads).
- Every endpoint needs `Authorization: Bearer <accessToken>` except `POST /auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` and `/actuator/health/**`.
- The caller is always the JWT principal. **No endpoint accepts the caller's own user id** in a path, query or body. College scope comes from the caller's `collegeId`, never from a parameter (the only exception is SUPERADMIN's explicit `collegeId` filter).
- **Out-of-scope reads return 404, not 403** (TDD §2.2): another college's ids, another professor's assessments and another student's answers all look like "doesn't exist". 403 is used only for *role* failures (`FORBIDDEN`), `PASSWORD_CHANGE_REQUIRED` and `COLLEGE_INACTIVE`.

### 0.2 Types

| Kind | Format | Example |
|---|---|---|
| Ids | UUID string | `"0d6f8a3e-1b9c-4e41-8f5a-6a1d2c7e9b40"` |
| Instants | ISO-8601 UTC with `Z` (`java.time.Instant`) | `"2026-10-13T09:15:00Z"` |
| Dates | `yyyy-MM-dd` (`LocalDate`) | `"1973-04-24"` |
| Marks | JSON number, a multiple of 0.5, at most 1 decimal (`NUMERIC(5,1)`) | `7.5` |
| Percentages | JSON number 0–100, 2 decimals | `71.88` |
| Enums | `UPPER_SNAKE` string | `"AI_EVALUATED"` |
| Lists | Always present; `[]` when empty, **never `null`** | |
| Optional scalars | Present with `null` when absent (never omitted) | |
| Counts | Never `null`; `0` when there is no data | |

### 0.3 Errors
Every non-2xx response uses `common.dto.ErrorResponse`:

```json
{ "error": "VALIDATION_ERROR", "message": "title: must not be blank, dueAt: must be in the future" }
```

- `error` is a stable code (§0.8). Clients switch on it, never on `message`.
- `message` is safe to show to users. For `VALIDATION_ERROR` it is a comma-joined list of `path: reason`, where `path` is the request field path, with list indexes for nested fields (`questions[3].maxMarks: must be a multiple of 0.5`). The frontend maps paths onto inputs, so **keep paths equal to the request JSON field names**.
- Never include stack traces, SQL or internal class names.

### 0.4 Pagination and sorting
List endpoints that can grow return `PagedResponse<T>`:

```json
{ "content": [], "page": 0, "size": 20, "totalElements": 0, "totalPages": 0 }
```

- Query `page` (0-based, default 0) and `size` (default 20, max 100). Out-of-range or non-numeric values → `400 VALIDATION_ERROR` (`page: must be greater than or equal to 0`, `size: invalid value`). New paged endpoints must do the same.
- Sorting: `sort=<field>,<asc|desc>`, with a whitelist per endpoint. An unknown field → 400.
- Small, bounded lists (acts, sections of an act, subjects, a college's admins) are returned as plain arrays.

### 0.5 Caching
- Shared content GETs (`/acts`, `/acts/{id}/sections`, `/sections/{id}`, `/caselaws` without `q`, `/caselaws/{id}`): `Cache-Control: private, max-age=300` with a weak `ETag`.
- Searches (`/sections/search`, `/caselaws?q=`) and **every user-, college- or file-specific endpoint**: `Cache-Control: no-store`.

### 0.6 Files
- **Uploads:** `multipart/form-data` with one part named `file`. PDFs are checked server-side: content-type `application/pdf`, `%PDF-` magic bytes, size ≤ `lexly.storage.max-file-mb` (**5 MB**), pages ≤ `lexly.storage.max-pages` (**10**), readable by PDFBox and not password-protected (decided 2026-10-15). Any failure → `400 INVALID_FILE` with a message naming the problem or limit (`file: must be at most 5 MB`, `file: must have at most 10 pages`, `file: must be a PDF`, `file: is required`). A request over the multipart ceiling never reaches the endpoint and gets `400 VALIDATION_ERROR` (`file: is larger than the upload limit`). The ceiling is **21 MB** since P5c (10 MB before), for subject notes (§11c); every upload endpoint keeps its own smaller limit and error code.
- **Subject notes (P5c, LIVE)** also accept DOCX and PPTX, up to 20 MB (§11c). Those downloads are `Content-Disposition: attachment`.
- **Downloads:** `200` with `Content-Type: application/pdf`, `Content-Disposition: inline; filename="<safe name>"` (the uploaded name reduced to `A-Z a-z 0-9 . _ -` and space, ending in `.pdf`), `Cache-Control: no-store`. CORS exposes `Content-Disposition` (LIVE, P3).
- File names are never taken from user input for storage. `originalFilename` is kept only for display.

### 0.7 Roles

| Before Phase 1 | Since Phase 1 (V16 remap, LIVE) |
|---|---|
| `ADMIN` | `SUPERADMIN` |
| `STUDENT`, `LAWYER` | `S_STUDENT` |
| — | `C_ADMIN`, `C_PROFESSOR`, `C_STUDENT` |

Each endpoint below lists the roles that may call it. Other roles get `403 FORBIDDEN`.

### 0.8 Error code registry

| Code | HTTP | Status | Raised when |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | LIVE | Bean validation, malformed JSON, business-rule validation |
| `UNAUTHORIZED` | 401 | LIVE | Missing/invalid/expired access token; wrong credentials; invalid refresh token |
| `FORBIDDEN` | 403 | LIVE | Role not allowed |
| `NOT_FOUND` | 404 | LIVE | Unknown id, unknown route, or out of scope (§0.1) |
| `EMAIL_ALREADY_EXISTS` | 409 | LIVE | Register / create user with a used email |
| `SHORT_CODE_ALREADY_EXISTS` | 409 | LIVE | Act short code taken |
| `SECTION_NUMBER_ALREADY_EXISTS` | 409 | LIVE | Section number taken within the act |
| `BULK_IMPORT_REJECTED` | 422 | REMOVED (P0) | Old all-or-nothing bulk import; replaced by per-row outcomes (§5.5) |
| `INTERNAL_ERROR` | 500 | LIVE | Unhandled |
| `RATE_LIMITED` | 429 | LIVE for checkout; PROPOSED (P8) elsewhere | Redis limiter rejected the call (checkout; later login, uploads, AI) |
| `PASSWORD_CHANGE_REQUIRED` | 403 | LIVE (P1) | `mustChangePassword` is set and the endpoint isn't allowed (§1.6) |
| `COLLEGE_INACTIVE` | 403 | LIVE (P1) | Login/refresh for a user whose college is deactivated, after a correct password |
| `COLLEGE_CODE_ALREADY_EXISTS` | 409 | ADDED, LIVE (P1) | College code taken |
| `LOGIN_ID_ALREADY_EXISTS` | 409 | ADDED, LIVE (P2) | Roll no / employee ID already used in the college |
| `SUBJECT_CODE_ALREADY_EXISTS` | 409 | ADDED, LIVE (P2) | Subject code already used in the college |
| `IMPORT_FILE_INVALID` | 400 | LIVE (P2) | Unreadable file, wrong headers, > 2,000 rows, wrong format |
| `SUBJECT_IN_USE` | 409 | LIVE (P2) | Deleting a subject that has assessments in any status (P3) or notes (P5c) |
| `ASSESSMENT_NOT_EDITABLE` | 409 | LIVE (P3) | Edit/delete/publish on a non-`DRAFT` assessment, or remove on a `DRAFT` or `REMOVED` one; from P4 also grading an answer of a `REMOVED` assessment |
| `ASSESSMENT_CLOSED` | 409 | LIVE (P3) | Upload/submit at or after `dueAt`, or on a closed assessment (a removed one is `404`) |
| `ANSWER_LOCKED` | 409 | LIVE (P3) | Upload/submit on an already `SUBMITTED` answer |
| `INVALID_FILE` | 400 | LIVE (P3) | Upload failed the §0.6 checks |
| `INVALID_MARKS` | 400 | LIVE (P4) | Marks < 0, > max, or not a multiple of 0.5 |
| `GRADE_PUBLISHED` | 409 | LIVE (P4) | Changing a published grade |
| `AI_EVALUATION_NOT_ALLOWED` | 409 | PROPOSED (P5) | AI evaluate before the PDF was downloaded, on a published grade, or while one is running (also used for a solo attempt while another is evaluating) |
| `PLAN_REQUIRED` | 402 | LIVE (P8a) | S_STUDENT without trial or plan calling a gated endpoint (§14.1): tutor, Vocab & Maxims |
| `PAYMENTS_UNAVAILABLE` | 503 | LIVE (P8a) | Checkout while no gateway adapter is configured (§14.2) |
| `PLAN_NOT_AVAILABLE` | 409 | LIVE (P8a) | Checkout on an inactive or unpriced plan, or auto-renew where the plan doesn't offer it |
| `SYNC_IN_PROGRESS` | 409 | PROPOSED (P6a) | Starting an analytics sync while the college's last one is still running (§12a.6) |
| `SYNC_COOLDOWN` | 429 | PROPOSED (P6a) | Starting an analytics sync within 15 minutes of the last one that didn't fail (§12a.6) |
| `QUOTA_EXCEEDED` | 429 | PROPOSED (P5a, P7) | P5a: today's 10 tutor questions are used (§11a.2). P7: 60 solo generations already used this month |
| `AI_UNAVAILABLE` | 503 | PROPOSED (P5a) | The AI service or model failed or timed out; nothing was stored or counted |
| `INDEX_RUN_IN_PROGRESS` | 409 | PROPOSED (P5a) | Starting a tutor index run while one is running |
| `ATTEMPT_LIMIT_REACHED` | 409 | PROPOSED (P7) | 4th evaluated attempt on a solo question |
| `FOLLOWUP_LIMIT_REACHED` | — | REMOVED (P0) | Old AI design; deleted from `ErrorCodes` |

> Note on 401 vs. validation: the web client treats **every** 401 as "refresh the session and retry". Endpoints that check a password for an already-signed-in user (change password) must therefore return `400 VALIDATION_ERROR`, not 401, for a wrong current password.

### 0.9 Rate limits (P1 / P8)

| Scope | Limit (initial) | Key |
|---|---|---|
| `POST /auth/login` | 10/min per IP **and** 5/min per account identifier | IP; email or `collegeCode:loginId` |
| Uploads (`PUT …/answer`, solo attempts, user imports) | 20/min per user | user id |
| AI endpoints (`ai-evaluate`, solo generate) | 30/min per user | user id |

All return `429 RATE_LIMITED` with a `Retry-After` header (seconds).

---

## 1. Auth

### 1.1 `POST /auth/register` — LIVE (P1)
Public. Always creates `S_STUDENT`. Any `role` field in the body is ignored.

Request:
```json
{ "email": "priya@example.com", "password": "s3cret-pass", "fullName": "Priya Sharma" }
```

| Field | Rules |
|---|---|
| `email` | required, valid email |
| `password` | required, ≥ 8 chars |
| `fullName` | required, non-blank |

`201 Created` + `Set-Cookie: lexly_refresh_token=…; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth; Max-Age=2592000`

```json
{
  "userId": "7b1e4c0a-2f4d-4f7e-9a51-0c3a1f6d2b11",
  "email": "priya@example.com",
  "fullName": "Priya Sharma",
  "role": "S_STUDENT",
  "mustChangePassword": false,
  "accessToken": "eyJ…",
  "refreshToken": "q9Zr…"
}
```

`role` and `mustChangePassword` (added in P1) let the client route without decoding the JWT.

Errors: `400 VALIDATION_ERROR`, `409 EMAIL_ALREADY_EXISTS`.

### 1.2 `POST /auth/login` — LIVE (P1)
Public.

Request — exactly one of two shapes (before P1 only the email shape existed):
```json
{ "email": "admin@nlsiu.ac.in", "password": "…" }
```
```json
{ "collegeCode": "NLSIU", "loginId": "21BAL042", "password": "…" }
```

| Field | Rules |
|---|---|
| `email` | Email mode: SUPERADMIN, C_ADMIN, S_STUDENT |
| `collegeCode` | College mode: case-insensitive, normalised to upper case |
| `loginId` | College mode: roll no (C_STUDENT) or employee ID (C_PROFESSOR); trimmed, case-sensitive |
| `password` | required |

Both or neither mode → `400 VALIDATION_ERROR`.

`200 OK` + refresh cookie:
```json
{
  "userId": "…",
  "email": "student@nlsiu.ac.in",
  "fullName": "Arjun Rao",
  "role": "C_STUDENT",
  "mustChangePassword": true,
  "accessToken": "eyJ…",
  "refreshToken": "q9Zr…"
}
```

JWT claims (P1): `sub`, `role`, `collegeId` (null for SUPERADMIN and S_STUDENT), `mustChangePassword`. Clients should still use `GET /users/me` as the source of truth.

Errors:
- `401 UNAUTHORIZED`, `"Invalid credentials"`, for **every** credential failure: unknown user, wrong password, email login for a college account, college login for an email account, inactive user, unknown college code.
- `403 COLLEGE_INACTIVE` only **after** a correct password, for C_* users of a deactivated college.
- `400 VALIDATION_ERROR` when both or neither login mode is sent.
- `429 RATE_LIMITED` (P8).

Every rejected login is recorded in the audit log as `LOGIN_FAILED` (§7).

### 1.3 `POST /auth/refresh` — LIVE
Public. The refresh token comes from the cookie (browsers) or the body `{ "refreshToken" }` (mobile). The body wins if both are present. The token is rotated: the old one is revoked.

`200 OK` + new cookie:
```json
{ "accessToken": "eyJ…", "refreshToken": "n3wT…" }
```

Errors:
- `400 VALIDATION_ERROR` — no token in the body or cookie (`"refreshToken: must not be blank"`)
- `401 UNAUTHORIZED` — unknown, expired or revoked token, or an inactive user
- `403 COLLEGE_INACTIVE` (P1)

Access token TTL is 15 min; refresh token TTL is 30 days.

### 1.4 `POST /auth/logout` — LIVE
Public, idempotent. Revokes the token from the body or cookie if there is one, and always clears the cookie. `204 No Content`.

### 1.5 `POST /auth/change-password` — LIVE (P1)
Any signed-in role. Allowed while `mustChangePassword` is set.

Request:
```json
{ "currentPassword": "21BAL042", "newPassword": "a-much-better-one" }
```

| Field | Rules |
|---|---|
| `currentPassword` | required; wrong → `400 VALIDATION_ERROR` `"currentPassword: is incorrect"` (not 401, see §0.8) |
| `newPassword` | required, ≥ 8 chars, ≠ `currentPassword`, ≠ the user's `loginId` |

`200 OK` + new refresh cookie. Every other refresh token of the user is revoked:
```json
{ "accessToken": "eyJ…", "refreshToken": "n3wT…", "mustChangePassword": false }
```

Errors: `400 VALIDATION_ERROR` (messages `currentPassword: is incorrect`, `newPassword: must be different from the current password`, `newPassword: must not be your login ID`), `429 RATE_LIMITED` (P8).

### 1.6 `PASSWORD_CHANGE_REQUIRED` gate — LIVE (P1)
While `mustChangePassword` is true, every endpoint except `POST /auth/change-password`, `POST /auth/logout`, `POST /auth/refresh` and `GET /users/me` returns `403 PASSWORD_CHANGE_REQUIRED`. (`/auth/login` and `/auth/register` are public and never gated either.)

The flag is read from the access token. The fresh pair returned by change-password lifts the gate at once. When an administrator resets a password, the user's refresh tokens are revoked, so the gate applies from their next login, at the latest when the current access token expires (15 min).

---

## 2. Current user

### 2.1 `GET /users/me` — LIVE (P1)
Any signed-in role. `Cache-Control: no-store`.

```json
{
  "id": "7b1e4c0a-…",
  "email": "arjun@nlsiu.ac.in",
  "firstName": "Arjun",
  "fullName": "Arjun Rao",
  "role": "C_STUDENT",
  "mustChangePassword": false,
  "loginId": "21BAL042",
  "college": { "id": "…", "code": "NLSIU", "name": "National Law School of India University" },
  "createdAt": "2026-09-23T10:15:00Z"
}
```

`firstName` is the first whitespace-separated word of `fullName`, or `null` if `fullName` is blank. It is never derived from the email.

Fields added in P1:

| Field | Type | Notes |
|---|---|---|
| `mustChangePassword` | boolean | Drives the forced-change screen |
| `loginId` | string \| null | Roll no / employee ID; `null` for email-login roles |
| `college` | object \| null | `{ "id", "code", "name" }` for C_* roles; `null` otherwise |

Errors: `401` (also when the token's user no longer exists).

---

## 3. Bare acts & sections (read)

All signed-in roles. LIVE.

### 3.1 `GET /acts`
`200` `BareActSummary[]`, ordered by title:
```json
[{ "id": "…", "title": "The Indian Contract Act, 1872", "shortCode": "ICA" }]
```

### 3.2 `GET /acts/{actId}/sections`
`200` `SectionSummary[]` in the act's natural order:
```json
[{ "id": "…", "sectionNumber": "2", "title": "Interpretation-clause" }]
```
`404 NOT_FOUND` for an unknown act. (Ordering: the client also sorts naturally as a safety net, but the server is the source of truth.)

### 3.3 `GET /sections/{sectionId}`
`200 SectionResponse`:
```json
{
  "id": "…",
  "sectionNumber": "2",
  "title": "Interpretation-clause",
  "bodyText": "In this Act the following words and expressions are used …",
  "inSimpleWords": "This section defines the building blocks of a contract …",
  "provisionMeaning": [
    { "clause": "(a)", "title": "Proposal", "explanation": "…" }
  ],
  "illustrations": [
    { "id": "…", "text": "A offers to sell his car to B for ₹5 lakh …", "hypothetical": true }
  ],
  "exceptions": [
    {
      "id": "…",
      "title": "Agreements without consideration",
      "explanation": "…",
      "illustrations": [{ "id": "…", "text": "…", "hypothetical": false }]
    }
  ],
  "keyLegalTerms": [{ "term": "Promisor", "definition": "The person making the proposal." }],
  "actId": "…",
  "actTitle": "The Indian Contract Act, 1872",
  "prev": { "id": "…", "sectionNumber": "1", "title": "Short title" },
  "next": null
}
```

| Field | Notes |
|---|---|
| `inSimpleWords` | nullable |
| `provisionMeaning[].clause`, `.title` | nullable; `explanation` required |
| `illustrations[].hypothetical` | `true` = written by Lexly; `false` = from the Act |
| `exceptions[].title` | nullable |
| All lists | ordered by `display_order`; never `null` |
| `prev` / `next` | neighbours in natural order; `null` at either end |

`404 NOT_FOUND` for an unknown section.

### 3.4 `GET /sections/search?q=&page=&size=`
`q` is required. `200 PagedResponse<SectionSearchResult>`:
```json
{ "content": [{ "id": "…", "sectionNumber": "10", "title": "What agreements are contracts", "snippet": "All agreements are <b>contracts</b> if …" }],
  "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 }
```

`snippet` can contain only `<b>…</b>` around matched terms; everything else is plain text. Clients must render nothing but that tag. A missing `q` → `400`.

---

## 4. Case laws (read)

All signed-in roles. LIVE.

### 4.1 `GET /caselaws?q=&importance=&sectionId=&page=&size=`

| Param | Notes |
|---|---|
| `q` | optional; matches title, citation, court, case number, judges |
| `importance` | optional `LANDMARK` \| `IMPORTANT` \| `STANDARD` |
| `sectionId` | optional; cases linked to that section |

`200 PagedResponse<CaseLawSummary>`:
```json
{ "content": [{ "id": "…", "title": "Mohori Bibee v. Dharmodas Ghose", "citation": "(1903) 30 IA 114",
                "court": "Privy Council", "importance": "LANDMARK" }],
  "page": 0, "size": 20, "totalElements": 1, "totalPages": 1 }
```

### 4.2 `GET /caselaws/{id}`
`200 CaseLawResponse`:
```json
{
  "id": "…",
  "title": "Association for Democratic Reforms v. Election Commission of India",
  "citation": "2025 INSC 1234",
  "court": "Supreme Court of India",
  "caseNumber": "W.P.(C) No. 640 of 2025",
  "decidedOn": "2025-08-14",
  "bench": "Division Bench",
  "judges": "Surya Kant J., Joymalya Bagchi J.",
  "jurisdiction": "Original",
  "caseType": "WRIT_PETITION",
  "importance": "LANDMARK",
  "sourcePdfUrl": "https://…",
  "onlineSummary": "…",
  "background": "…",
  "issues": [{ "issueNumber": 1, "question": "…", "reasoning": "…", "finding": "…" }],
  "arguments": { "PETITIONER": ["…"], "RESPONDENT": ["…"] },
  "finalHolding": { "summary": "…", "outcome": "SIR_UPHELD_WITH_DIRECTIONS" },
  "ratioDecidendi": ["…"],
  "obiterDicta": ["…"],
  "importantProvisions": [{ "law": "Representation of the People Act, 1950", "provision": "Section 21", "relevance": "…" }],
  "legalPrinciples": [{ "title": "…", "explanation": "…" }],
  "relatedSections": [{ "id": "…", "sectionNumber": "11", "title": "Who are competent to contract" }]
}
```

| Field | Notes |
|---|---|
| Scalars except `id`, `title` | nullable |
| `arguments` | keys from `PartyType` (`PETITIONER, APPELLANT, RESPONDENT, STATE, INTERVENOR, AMICUS`), in that order; only parties that have arguments |
| `finalHolding` | `null` when absent; `outcome` is free text, often a code-like string |
| `caseType` | free text, often a code (`WRIT_PETITION`); the client humanises it |
| `sourcePdfUrl` | clients link it only if it is `http(s)` |

`404 NOT_FOUND` for an unknown id.

---

## 5. Content administration

Role: `SUPERADMIN` (TDD §7.1; `ADMIN` before P1). All LIVE unless marked otherwise. Writes return `no-store`.

### 5.1 Acts

| Method & path | Body | Success |
|---|---|---|
| `POST /admin/acts` | `ActRequest` | `201 ActResponse` |
| `PUT /admin/acts/{actId}` | `ActRequest` | `200 ActResponse` |
| `DELETE /admin/acts/{actId}` | — | `204` (cascades to its sections) |

```json
// ActRequest
{ "title": "The Indian Contract Act, 1872", "shortCode": "ICA", "description": "…" }
// ActResponse
{ "id": "…", "title": "…", "shortCode": "ICA", "description": "…", "createdAt": "…" }
```

Rules: `title` required, ≤ 255; `shortCode` ≤ 50, unique (`409 SHORT_CODE_ALREADY_EXISTS`); `description` optional.

**ADDED, LIVE (P1):** `GET /admin/acts/{actId}` → `ActResponse` (the admin form needs `description`, which `GET /acts` doesn't return).

### 5.2 Sections

| Method & path | Body | Success |
|---|---|---|
| `POST /admin/acts/{actId}/sections` | `SectionRequest` | `201 AdminSectionResponse` |
| `PUT /admin/sections/{sectionId}` | `SectionRequest` (full replace, including nested lists) | `200 AdminSectionResponse` |
| `DELETE /admin/sections/{sectionId}` | — | `204` |

```json
// SectionRequest
{
  "sectionNumber": "2",
  "title": "Interpretation-clause",
  "bodyText": "…",
  "inSimpleWords": "…",
  "provisionMeaning": [{ "clause": "(a)", "title": "Proposal", "explanation": "…", "displayOrder": 0 }],
  "illustrations": [{ "text": "…", "hypothetical": true, "displayOrder": 0 }],
  "exceptions": [{ "title": "…", "explanation": "…", "displayOrder": 0,
                   "illustrations": [{ "text": "…", "hypothetical": false }] }],
  "keyLegalTerms": [{ "term": "Promisor", "definition": "…", "displayOrder": 0 }]
}
```

| Field | Rules |
|---|---|
| `sectionNumber` | required, ≤ 20, unique within the act (`409 SECTION_NUMBER_ALREADY_EXISTS`) |
| `title` | ≤ 500 |
| `bodyText` | required |
| `provisionMeaning` | ≤ 100 items; `clause` ≤ 20, `title` ≤ 300, `explanation` required |
| `illustrations` | ≤ 50 items; `text` required; `hypothetical` defaults to `false` |
| `exceptions` | ≤ 50 items; `title` ≤ 300, `explanation` required (alias `text` accepted), nested `illustrations` ≤ 50 |
| `keyLegalTerms` | ≤ 100 items; `term` ≤ 200, `definition` required |
| `displayOrder` | optional, ≥ 0; when omitted, list position is used |

`AdminSectionResponse` = `{ id, bareActId, sectionNumber, title, bodyText, createdAt, inSimpleWords, provisionMeaning[], illustrations[], exceptions[], keyLegalTerms[] }`. Illustration and exception items here also carry `sectionId` and `displayOrder`.

**ADDED, LIVE (P1):** `GET /admin/sections/{sectionId}` → `AdminSectionResponse`, so the editor loads exactly what it will `PUT`.

### 5.3 Illustrations & exceptions (per item)

| Method & path | Body | Success |
|---|---|---|
| `POST /admin/sections/{sectionId}/illustrations` | `{ text, hypothetical?, displayOrder? }` | `201` illustration |
| `PUT /admin/illustrations/{id}` | same | `200` |
| `DELETE /admin/illustrations/{id}` | — | `204` |
| `PUT /admin/sections/{sectionId}/illustrations/reorder` | `{ "orderedIds": [ … ] }` | `200` illustration[] |
| `POST /admin/sections/{sectionId}/exceptions` | `{ title?, explanation, displayOrder?, illustrations? }` | `201` exception |
| `PUT /admin/exceptions/{id}` | same | `200` |
| `DELETE /admin/exceptions/{id}` | — | `204` |
| `PUT /admin/sections/{sectionId}/exceptions/reorder` | `{ "orderedIds": [ … ] }` | `200` exception[] |

Reorder rule: `orderedIds` must be **exactly** the current ids of that section (no additions, omissions or duplicates), else `400 VALIDATION_ERROR`.

### 5.4 Case laws

| Method & path | Body | Success |
|---|---|---|
| `POST /admin/caselaws` | `CaseLawRequest` | `201 AdminCaseLawResponse` |
| `PUT /admin/caselaws/{id}` | `CaseLawRequest` (metadata only) | `200 AdminCaseLawResponse` |
| `DELETE /admin/caselaws/{id}` | — | `204` (cascades content and section links) |
| `PUT /admin/caselaws/{id}/content` | `CaseLawContentRequest` (full replace) | `200` `CaseLawResponse` (§4.2) |
| `POST /admin/caselaws/{id}/sections/{sectionId}` | — | `200 SectionSummary[]` (the case's linked sections, after linking; idempotent) |
| `DELETE /admin/caselaws/{id}/sections/{sectionId}` | — | `200 SectionSummary[]` (after unlinking) |

```json
// CaseLawRequest
{ "title": "…", "citation": "…", "court": "…", "caseNumber": "…", "decidedOn": "2025-08-14",
  "bench": "…", "judges": "…", "jurisdiction": "…", "caseType": "WRIT_PETITION",
  "importance": "LANDMARK", "sourcePdfUrl": "https://…" }
// AdminCaseLawResponse
{ "id": "…", "title": "…", "citation": "…", "court": "…", "caseNumber": "…", "decidedOn": "…",
  "bench": "…", "judges": "…", "jurisdiction": "…", "caseType": "…", "importance": "LANDMARK",
  "sourcePdfUrl": "…", "linkedSections": [ /* SectionSummary */ ], "createdAt": "…" }
// CaseLawContentRequest
{
  "onlineSummary": "…",
  "background": "…",
  "finalHolding": { "summary": "…", "outcome": "…" },
  "issues": [{ "question": "…", "reasoning": "…", "finding": "…" }],
  "arguments": [{ "partyType": "PETITIONER", "argument": "…" }],
  "ratioDecidendi": ["…"],
  "obiterDicta": ["…"],
  "importantProvisions": [{ "law": "…", "provision": "…", "relevance": "…" }],
  "legalPrinciples": [{ "title": "…", "explanation": "…" }]
}
```

| Field | Rules |
|---|---|
| `title` | required, ≤ 500 |
| `citation`, `caseNumber`, `judges`, `sourcePdfUrl` | ≤ 500 |
| `court` | ≤ 255 |
| `bench`, `jurisdiction`, `caseType` | ≤ 100 |
| `issues` | ≤ 50; `question` required |
| `arguments` | ≤ 100; `partyType` and `argument` required. Order within a party = list order |
| `ratioDecidendi`, `obiterDicta` | ≤ 50 non-blank strings |
| `importantProvisions` | ≤ 100; `law` ≤ 255 and `provision` ≤ 100, both required |
| `legalPrinciples` | ≤ 50; `title` ≤ 255 and `explanation` required |
| `finalHolding.outcome` | ≤ 255 |

Sequence numbers (`issueNumber` etc.) are assigned by the server from list order and never sent.

### 5.5 Bulk JSON import — LIVE

| Method & path | Body | Limits |
|---|---|---|
| `POST /admin/bulk/acts` | `{ "acts": [ { title, shortCode, description } ] }` | ≤ 10 acts; `shortCode` required here |
| `POST /admin/bulk/sections` | `{ "actShortCode": "ICA", "sections": [ { sectionNumber, title, bodyText, illustrations: [string], exceptions: [string] } ] }` | ≤ 100 sections; ≤ 50 illustrations/exceptions each |
| `POST /admin/bulk/caselaws` | `{ "caseLaws": [ { …CaseLawRequest, "citation" required, "content": CaseLawContentRequest, "sections": [ { actShortCode, sectionNumber } ] } ] }` | ≤ 10 cases; ≤ 50 section refs each |

**Per-row behaviour (TDD §7.1), live since P0.** Each row runs in its own transaction. The response is always `200` unless the envelope itself is invalid (`400`: empty list, too many rows, a `null` row, missing `actShortCode`, or a body that can't be parsed, such as an unknown `importance`):
```json
{
  "summary": { "total": 12, "created": 10, "converted": 0, "rejected": 1, "failed": 1 },
  "rows": [
    { "index": 0, "key": "ICA-2",  "status": "CREATED",  "id": "…", "errors": [] },
    { "index": 4, "key": "ICA-10", "status": "REJECTED", "id": null, "errors": ["sectionNumber: duplicate of row 1"] },
    { "index": 7, "key": "ICA-17", "status": "FAILED",   "id": null, "errors": ["Unexpected error while saving"] }
  ]
}
```

| Field | Notes |
|---|---|
| `rows` | **every** row, in request order |
| `index` | 0-based position in the request list |
| `key` | acts: `shortCode`; sections: `"{actShortCode}-{sectionNumber}"`; case laws: `citation` |
| `status` | `CREATED` \| `REJECTED` (validation, duplicate in batch or DB, missing parent) \| `FAILED` (unexpected) |
| `errors` | `path: reason` strings, with paths relative to the row (`content.issues[0].question: must not be blank`). A `REJECTED` row lists every problem it has |

- Within a batch, the first row with a key is the original; later rows with the same key are `REJECTED` as `"<field>: '<key>' is a duplicate of row <index>"`.
- Sections: if `actShortCode` matches no act, **every** row is `REJECTED` with `actShortCode: no bare act found with short code '…'` (the act is each row's parent).
- Case laws: an unknown section reference rejects the row with `sections[j]: no section '…' in act '…'`.

This `BulkImportResult` shape is reused by user imports (§8.3), which add `CONVERTED`.

---

## 6. Colleges & C_ADMIN accounts (SUPERADMIN) — LIVE (P1)

### 6.1 Colleges

| Method & path | Body | Success |
|---|---|---|
| `GET /superadmin/colleges?q=&active=&page=&size=&sort=name,asc` | — | `200 PagedResponse<CollegeSummary>` |
| `POST /superadmin/colleges` | `{ "code", "name" }` | `201 CollegeDetail` |
| `GET /superadmin/colleges/{id}` (ADDED) | — | `200 CollegeDetail` |
| `PUT /superadmin/colleges/{id}` | `{ "name", "active" }` | `200 CollegeDetail` |

```json
// CollegeSummary / CollegeDetail
{
  "id": "…",
  "code": "NLSIU",
  "name": "National Law School of India University",
  "active": true,
  "counts": { "admins": 2, "professors": 41, "students": 1180 },
  "createdAt": "…",
  "updatedAt": "…"
}
```

| Field | Rules |
|---|---|
| `code` | required, 2–20 chars, `[A-Z0-9]+` after upper-casing, unique (`409 COLLEGE_CODE_ALREADY_EXISTS`). **Immutable** after creation, because it is part of every college login |
| `name` | required, ≤ 255 |
| `active` | `false` blocks login and refresh for every user of the college (`COLLEGE_INACTIVE`). Existing access tokens expire within 15 min |
| `q` | matches code or name, case-insensitively |
| sort | whitelist `name`, `code`, `createdAt`, direction `asc` (default) or `desc`; default `name,asc`. Anything else → `400` |

There is no delete; deactivate instead.

### 6.2 C_ADMIN accounts

| Method & path | Body | Success |
|---|---|---|
| `GET /superadmin/colleges/{id}/admins` | — | `200 UserSummary[]` |
| `POST /superadmin/colleges/{id}/admins` | `{ "fullName", "email", "temporaryPassword" }` | `201 UserSummary` |
| `POST /superadmin/admins/{userId}/reset-password` | `{ "temporaryPassword" }` | `204` |
| `DELETE /superadmin/admins/{userId}` | — | `204` |

```json
// UserSummary (shared by every user list)
{ "id": "…", "fullName": "Meera Iyer", "email": "meera@nlsiu.ac.in", "role": "C_ADMIN",
  "loginId": null, "mustChangePassword": true, "createdAt": "…" }
```

- `temporaryPassword` must be ≥ 8 chars. The new or reset account always has `mustChangePassword = true`, and a reset revokes all of the user's refresh tokens. (Open item O1: the alternative is a server-generated password returned once.)
- `email` must be unique across the platform: `409 EMAIL_ALREADY_EXISTS`.
- An id that isn't a C_ADMIN → `404`.

---

## 7. Audit log — LIVE (P1)

`GET /audit?collegeId=&action=&actorId=&entityType=&from=&to=&page=&size=`

Roles: SUPERADMIN (all colleges; `collegeId` optional) and C_ADMIN (own college only; a `collegeId` for another college → `404`). Sorted by `createdAt desc`. `from`/`to` are Instants, with `to` exclusive.

`200 PagedResponse<AuditEvent>`:
```json
{
  "id": "…",
  "createdAt": "2026-10-13T09:15:00Z",
  "actor": { "id": "…", "fullName": "Meera Iyer", "role": "C_ADMIN" },
  "college": { "id": "…", "code": "NLSIU", "name": "…" },
  "action": "USER_IMPORT",
  "entityType": "USER",
  "entityId": null,
  "details": { "kind": "STUDENTS", "total": 1200, "created": 1180, "converted": 4, "rejected": 16, "failed": 0 }
}
```

- `actor` is `null` for system events or deleted users.
- `action` values (from TDD §11.1): `LOGIN_FAILED`, `PASSWORD_RESET`, `PASSWORD_CHANGED`, `COLLEGE_CREATED`, `COLLEGE_UPDATED`, `USER_CREATED`, `USER_UPDATED`, `USER_REMOVED`, `USER_IMPORT`, `CONTENT_IMPORT`, `SUBJECT_CREATED`, `SUBJECT_UPDATED`, `SUBJECT_DELETED`, `SUBJECT_PROFESSORS_CHANGED`, `ASSESSMENT_PUBLISHED`, `ASSESSMENT_REMOVED`, `AI_EVALUATION_REQUESTED`, `GRADE_EDITED`, `GRADE_PUBLISHED`, `SOLO_PLAN_CHANGED`, `SOLO_QUOTA_RESET`.
- `entityType` values: `USER`, `COLLEGE`, `BARE_ACT`, `SECTION`, `CASE_LAW`, `SUBJECT`, `ASSESSMENT`, `GRADE`, `SOLO_PLAN`. An unknown `action` or `entityType` filter → `400 VALIDATION_ERROR`.
- `details` is free-form JSON. It never contains passwords, tokens, answer text or feedback. `LOGIN_FAILED` has `{ "identifier": "<email or CODE:loginId>", "reason": "BAD_CREDENTIALS" | "COLLEGE_INACTIVE" }`, no actor, and the matched account as `entityId` (or `null`).
- Recorded since P1: `LOGIN_FAILED`, `PASSWORD_CHANGED`, `PASSWORD_RESET`, `COLLEGE_CREATED`, `COLLEGE_UPDATED`, `USER_CREATED` / `USER_REMOVED` (C_ADMINs), `CONTENT_IMPORT` (summary only). Since P2: `USER_CREATED`, `USER_UPDATED`, `USER_REMOVED` and `PASSWORD_RESET` for students and professors, `USER_IMPORT` (summary only) and the four `SUBJECT_*` actions. Since P3: `ASSESSMENT_PUBLISHED`, `ASSESSMENT_REMOVED`. The others are recorded from the phase that adds their feature.
- Rows are purged after 30 days.

---

## 8. College administration (C_ADMIN) — LIVE (P2)

### 8.1 Users

| Method & path | Body | Success |
|---|---|---|
| `GET /college/users?role=&q=&page=&size=&sort=fullName,asc` | — | `200 PagedResponse<UserSummary>` |
| `POST /college/users` | `{ "role", "fullName", "email", "loginId" }` | `201 UserSummary` |
| `GET /college/users/{id}` (ADDED, agreed 2026-10-14) | — | `200 UserSummary` |
| `PUT /college/users/{id}` | `{ "fullName", "email", "loginId" }` | `200 UserSummary` |
| `POST /college/users/{id}/reset-password` | — | `204` |
| `DELETE /college/users/{id}` | — | `204` |

| Field | Rules |
|---|---|
| `role` | `C_STUDENT` \| `C_PROFESSOR` (filter and create); any other role → `400` |
| `fullName` | required, ≤ 255, trimmed |
| `email` | required, ≤ 255, platform-unique (`409 EMAIL_ALREADY_EXISTS`), trimmed |
| `loginId` | required, ≤ 50, unique within the college across both roles (`409 LOGIN_ID_ALREADY_EXISTS`), trimmed |
| `q` | matches name, email, login ID, case-insensitively |
| sort | whitelist `fullName`, `loginId`, `createdAt`; default `fullName,asc`. Anything else → `400` |

- Single create starts with password = `loginId` and `mustChangePassword = true`. An email that belongs to an S_STUDENT is `409 EMAIL_ALREADY_EXISTS` here; only the student import converts (§8.3).
- Editing doesn't change the password or the role, even when `loginId` changes.
- Reset password sets the password to `loginId`, sets `mustChangePassword = true` and revokes refresh tokens.
- Delete is a hard delete per TDD §4.7. The user's refresh tokens and professor↔subject mappings go with them. A student's answers and answer files go too (P3; grades and grade history from P4), and a professor's assessments remain with `createdBy = null`.
- Ids outside the college, or C_ADMIN ids → `404`.
- Audit: `USER_CREATED`, `USER_UPDATED`, `PASSWORD_RESET`, `USER_REMOVED`.

### 8.2 Import templates
Sample templates live in the backend repo under `docs/templates/` (`students.csv|xlsx`, `professors.csv|xlsx`, two example rows each); the web app copies them to `/templates/`. Approved 2026-10-14 (Deferred Items B1). Parsing rules:

- Row 1 is the header: exactly `full_name, email, roll_no` (students) or `full_name, email, employee_id` (professors). Headers are trimmed and matched case-insensitively, columns may be in any order, and a missing, unknown or repeated column is `IMPORT_FILE_INVALID`. Blank header cells are ignored.
- The format comes from the extension (`.csv` or `.xlsx`). CSV must be UTF-8 (a BOM is allowed). For XLSX only the first sheet is read; cells are read as displayed, so the templates format every column as text to keep leading zeros in IDs.
- Cell values are trimmed. Fully blank rows are skipped, but they still count for row numbers.

### 8.3 Bulk user import

| Method & path | Body | Success |
|---|---|---|
| `POST /college/users/import/students` | multipart `file` (`.csv` or `.xlsx`) | `200 BulkImportResult` |
| `POST /college/users/import/professors` | multipart `file` | `200 BulkImportResult` |

- `BulkImportResult` is as in §5.5, with `status` ∈ `CREATED | CONVERTED | REJECTED | FAILED` and `summary.converted` added (always `0` for content imports).
- `index` is the **spreadsheet row number** (the header is row 1, so the first data row is 2); `key` = `loginId` (`null` when the cell is blank). `id` is set for `CREATED` and `CONVERTED`.
- `CONVERTED` (students only): the email belonged to an `S_STUDENT`, who is now a `C_STUDENT` of this college, with the file's name and roll no. Their solo data is deleted (from P7), the password is reset to the roll no with a forced change, and their sessions end (§4.6). In a professor import the same email is `REJECTED`.
- Errors use column names as paths: `full_name: must not be blank`, `email: must be a well-formed email address`, `email: duplicate of row 2`, `roll_no: duplicate of row 2`, `roll_no: 'R-17' is already used in this college`, `email: is already used by another account`. A `REJECTED` row lists every problem it has. Limits match §8.1.
- Created users start with password = their ID and `mustChangePassword = true`.
- Errors: `400 IMPORT_FILE_INVALID` (no `file` part, empty, unreadable, not UTF-8, wrong headers, no data rows, > 2,000 data rows, not CSV/XLSX), `400 VALIDATION_ERROR` (`file: is larger than the upload limit`, 5 MB, `lexly.import.max-file-mb`). `429 RATE_LIMITED` comes with the rate limits in P8.
- Audit: one `USER_IMPORT` event with `{ kind: STUDENTS|PROFESSORS, total, created, converted, rejected, failed }`.

### 8.4 Subjects

| Method & path | Roles | Body | Success |
|---|---|---|---|
| `GET /college/subjects?q=` | C_ADMIN, C_PROFESSOR (mapped only), C_STUDENT | — | `200 Subject[]` |
| `GET /college/subjects/{id}` (ADDED, agreed 2026-10-14) | same scoping | — | `200 Subject` |
| `POST /college/subjects` | C_ADMIN | `{ "code", "name", "description" }` | `201 Subject` |
| `PUT /college/subjects/{id}` | C_ADMIN | same | `200 Subject` |
| `DELETE /college/subjects/{id}` | C_ADMIN | — | `204` / `409 SUBJECT_IN_USE` |
| `PUT /college/subjects/{id}/professors` | C_ADMIN | `{ "professorIds": [ … ] }` | `200 Subject` |

```json
// Subject
{
  "id": "…",
  "code": "CON-101",
  "name": "Constitutional Law I",
  "description": "…",
  "professors": [{ "id": "…", "fullName": "Dr. K. Menon" }],
  "assessmentCount": 3,
  "createdAt": "…",
  "updatedAt": "…"
}
```

- `code` is required, ≤ 30, trimmed and stored upper-case, unique within the college (`409 SUBJECT_CODE_ALREADY_EXISTS`). It can be changed on update. `name` is required, ≤ 255. `description` is optional, ≤ 2,000.
- `professorIds` **replaces** the mapping; `[]` clears it and repeated ids count once. An id that isn't a C_PROFESSOR of this college → `400 VALIDATION_ERROR` naming every bad position (`"professorIds[2]: not a professor of this college"`).
- `professors` is sorted by `fullName`. `assessmentCount` counts the subject's assessments in every status, drafts and removed ones included (P3). The subject can be deleted when it is `0` and the subject has no notes (P5c).
- `q` matches code or name, case-insensitively. Sorted by `name`.
- Out of scope → `404`: another college's subject, or a subject not mapped to the calling professor. SUPERADMIN and S_STUDENT get `403`.
- Delete: `409 SUBJECT_IN_USE` while the subject has any assessment (`assessmentCount > 0`) or any note (§11c); otherwise its professor mappings go with it.
- Audit: `SUBJECT_CREATED`, `SUBJECT_UPDATED`, `SUBJECT_DELETED`, `SUBJECT_PROFESSORS_CHANGED` (with the new `professorIds`).

---

## 9. Assessments & answering — LIVE (P3)

### 9.1 Shared enums

| Enum | Values |
|---|---|
| `AssessmentStatus` | `DRAFT`, `PUBLISHED`, `CLOSED`, `REMOVED` |
| `AnswerStatus` | `UPLOADED`, `SUBMITTED` |
| `CellStatus` (grid) | `NOT_UPLOADED`, `UPLOADED`, `SUBMITTED`, `NOT_ATTEMPTED` (closed without a submission) |
| `StudentAssessmentState` | `OPEN`, `PARTIALLY_SUBMITTED`, `SUBMITTED`, `CLOSED`, `RESULTS_AVAILABLE` |
| `GradeStatus` (P4/P5) | `PENDING`, `AI_EVALUATING`, `AI_EVALUATED`, `AI_FAILED`, `PUBLISHED` |

### 9.2 Professor: assessments

| Method & path | Body | Success |
|---|---|---|
| `GET /professor/assessments?subjectId=&status=&page=&size=&sort=dueAt,desc` | — | `200 PagedResponse<ProfessorAssessmentSummary>` |
| `POST /professor/assessments` | `AssessmentDraft` | `201 AssessmentDetail` |
| `GET /professor/assessments/{id}` | — | `200 AssessmentDetail` |
| `PUT /professor/assessments/{id}` | `AssessmentDraft` (full replace) | `200 AssessmentDetail` |
| `DELETE /professor/assessments/{id}` | — | `204` (DRAFT only) |
| `POST /professor/assessments/{id}/publish` | — | `200 AssessmentDetail` |
| `POST /professor/assessments/{id}/remove` | — | `200 AssessmentDetail` (PUBLISHED/CLOSED only) |

```json
// AssessmentDraft
{
  "subjectId": "…",
  "title": "Mid-term: Fundamental Rights",
  "instructions": "Answer all questions. Write legibly …",
  "dueAt": "2026-11-02T18:30:00Z",
  "questions": [
    { "id": null, "text": "Discuss the doctrine of …", "maxMarks": 10, "wordLimit": 500 }
  ]
}
```

**Draft save** (POST/PUT) validates shape only, so a half-written draft can be saved:
- `subjectId` required, and must be mapped to the professor (else `404`)
- `title` required, ≤ 255
- `instructions` ≤ 10,000
- `dueAt` nullable
- `questions` 0–50
- `text` nullable, ≤ 10,000
- `maxMarks` nullable, > 0, ≤ 100, a multiple of 0.5
- `wordLimit` nullable, 1–10,000

Question order is list order. On PUT, existing question ids are kept when sent back; omitted ones are deleted. An `id` that isn't a question of this assessment, or the same `id` twice, → `400` (`questions[1].id: not a question of this assessment`). `maxMarks` comes back with one decimal (`10.0`). The subject can change while the assessment is a draft.

**Publish** validates completeness (TDD §6.1). Failures → `400 VALIDATION_ERROR` with one path per problem, e.g. `subjectId: is no longer one of your subjects`, `dueAt: must not be null`, `dueAt: must be in the future`, `questions: must contain 1–50 questions`, `questions[2].text: must not be blank`, `questions[4].maxMarks: must not be null`, `questions[4].wordLimit: must not be null`. Question indexes are 0-based, as in the draft request.

```json
// AssessmentDetail
{
  "id": "…",
  "subject": { "id": "…", "code": "CON-101", "name": "Constitutional Law I" },
  "title": "…",
  "instructions": "…",
  "status": "PUBLISHED",
  "dueAt": "2026-11-02T18:30:00Z",
  "publishedAt": "…", "closedAt": null, "removedAt": null,
  "createdAt": "…", "updatedAt": "…",
  "createdBy": { "id": "…", "fullName": "Dr. K. Menon" },
  "questions": [{ "id": "…", "position": 1, "text": "…", "maxMarks": 10, "wordLimit": 500 }],
  "totalMarks": 50,
  "counts": {
    "students": 120,
    "answerSlots": 600,
    "submitted": 410,
    "pendingEvaluation": 300,
    "aiEvaluated": 60,
    "published": 50,
    "notAttempted": 0
  }
}

// ProfessorAssessmentSummary = AssessmentDetail without instructions and questions, plus "questionCount"
```

| Field | Notes |
|---|---|
| `createdBy` | `null` when the professor was removed (show "Former professor") |
| `counts` | Per answer slot (student × question). `students` = C_STUDENTs in the college. `pendingEvaluation` = submitted answers whose grade is not `PUBLISHED`. `aiEvaluated` = grades in `AI_EVALUATED`. `published` = grades in `PUBLISHED`. `notAttempted` = `answerSlots − submitted` once `CLOSED` or `REMOVED`, else 0 |

- List: only the caller's own assessments, every status. Sort whitelist `dueAt`, `createdAt`, `updatedAt`, `title`; default `dueAt,desc` (drafts without a due date first).
- Remove deletes the assessment's `UPLOADED` (never submitted) answers and their files, since they can no longer be submitted.
- Audit: `ASSESSMENT_PUBLISHED` (`title`, `subjectCode`, `questionCount`, `dueAt`) and `ASSESSMENT_REMOVED` (`title`, `subjectCode`).

Errors: `404` (not the caller's, or the subject isn't mapped), `409 ASSESSMENT_NOT_EDITABLE` (PUT/DELETE/publish on non-DRAFT; remove on DRAFT or REMOVED).

### 9.3 Student: assessments

| Method & path | Success |
|---|---|
| `GET /student/assessments?subjectId=&state=&page=&size=` | `200 PagedResponse<StudentAssessmentSummary>` |
| `GET /student/assessments/{id}` | `200 StudentAssessmentDetail` |

Only `PUBLISHED` and `CLOSED` assessments of the student's college are returned; drafts, removed assessments and other colleges' ids are `404`. Default order: open ones by `dueAt asc`, then the rest by `dueAt desc`. An unknown `state` → `400`.

```json
// StudentAssessmentSummary
{
  "id": "…",
  "subject": { "id": "…", "code": "CON-101", "name": "Constitutional Law I" },
  "title": "…",
  "professorName": "Dr. K. Menon",
  "status": "PUBLISHED",
  "state": "PARTIALLY_SUBMITTED",
  "dueAt": "…",
  "questionCount": 5,
  "totalMarks": 50,
  "progress": { "uploaded": 1, "submitted": 2, "resultsPublished": 0 }
}
```

`professorName` is `null` for a removed professor. `state` is derived:

| State | Rule |
|---|---|
| `OPEN` | `PUBLISHED`, `now < dueAt`, 0 submitted |
| `PARTIALLY_SUBMITTED` | `PUBLISHED`, 0 < submitted < questionCount |
| `SUBMITTED` | `PUBLISHED`, submitted = questionCount |
| `CLOSED` | `CLOSED` (or `PUBLISHED` with `now ≥ dueAt`, until the close job runs), no published grade for this student |
| `RESULTS_AVAILABLE` | as `CLOSED`, with ≥ 1 published grade for this student |

Grades published before closing are visible through `progress.resultsPublished` and the results endpoint (§10.4).

```json
// StudentAssessmentDetail
{
  "id": "…", "subject": { … }, "title": "…", "instructions": "…", "professorName": "…",
  "status": "PUBLISHED", "state": "PARTIALLY_SUBMITTED",
  "dueAt": "2026-11-02T18:30:00Z",
  "serverTime": "2026-10-30T07:12:44Z",
  "totalMarks": 50,
  "uploadLimits": { "maxFileMb": 5, "maxPages": 10 },
  "questions": [
    {
      "id": "…", "position": 1, "text": "…", "maxMarks": 10, "wordLimit": 500,
      "answer": {
        "status": "UPLOADED",
        "originalFilename": "q1.pdf",
        "sizeBytes": 1834221,
        "pageCount": 4,
        "uploadedAt": "…",
        "submittedAt": null
      },
      "resultPublished": false
    }
  ]
}
```

- `answer` is `null` when nothing has been uploaded.
- `serverTime` lets the client correct a skewed device clock for countdowns.
- `uploadLimits` mirrors `lexly.storage.max-file-mb` / `max-pages`: 5 MB and 10 pages (decided 2026-10-15).
- `resultPublished` is `true` once that question's grade is published; `progress.resultsPublished` counts the student's published grades (both can be set before closing).

### 9.4 Student: answers

| Method & path | Body | Success |
|---|---|---|
| `PUT /student/questions/{questionId}/answer` | multipart `file` (PDF) | `200` `answer` object (as in §9.3) |
| `POST /student/questions/{questionId}/answer/submit` | — | `200` `answer` object (`status: SUBMITTED`) |
| `GET /student/questions/{questionId}/answer/file` | — | `200 application/pdf` (own file only) |

Errors, checked in this order:
- Upload: `404` (another college's question, a draft's or a removed assessment's), `400 INVALID_FILE` (§0.6, including a missing `file` part), `409 ASSESSMENT_CLOSED` (`now ≥ dueAt`, or `CLOSED`), `409 ANSWER_LOCKED` (already submitted), `429 RATE_LIMITED` (P8).
- Submit: `404`, `409 ASSESSMENT_CLOSED`, `400 VALIDATION_ERROR` (`"answer: upload a file before submitting"`), `409 ANSWER_LOCKED`.
- File: `404` if nothing has been uploaded, or the assessment isn't visible (§9.3). Works after closing.

A re-upload replaces the file and resets `uploadedAt`. `originalFilename` is the uploaded name without any folder part (`answer.pdf` when blank). When an assessment closes (the job runs every minute), `UPLOADED` answers are deleted (file and row) and count as not attempted.

### 9.5 Professor: submissions grid

`GET /professor/assessments/{id}/answers?questionId=&status=&q=&page=&size=` — paged **by student**, sorted by student name.

| Param | Notes |
|---|---|
| `questionId` | limit `cells` to one question; a question of another assessment → `400` |
| `status` | a `CellStatus` or a `GradeStatus` (a grade status matches submitted answers whose grade has it); returns students with ≥ 1 matching cell (within `questionId` if given); anything else → `400` |
| `q` | student name or roll no, case-insensitive |
| `size` | default 50, max 100 |

`NOT_ATTEMPTED` is used once the assessment is `CLOSED` or `REMOVED`; before that an empty cell is `NOT_UPLOADED`. Every current C_STUDENT of the college gets a row.

```json
{
  "content": [
    {
      "student": { "id": "…", "fullName": "Arjun Rao", "loginId": "21BAL042" },
      "cells": [
        { "questionId": "…", "position": 1, "answerId": "…", "cellStatus": "SUBMITTED",
          "gradeStatus": "PENDING", "finalMarks": null, "submittedAt": "…" },
        { "questionId": "…", "position": 2, "answerId": null, "cellStatus": "UPLOADED",
          "gradeStatus": null, "finalMarks": null, "submittedAt": null }
      ]
    }
  ],
  "page": 0, "size": 50, "totalElements": 120, "totalPages": 3
}
```

`answerId` and `gradeStatus` are set only for `SUBMITTED` answers; professors never see unsubmitted files. `finalMarks` is set only when the grade is `PUBLISHED` (draft marks never show here).

### 9.6 SUPERADMIN views — REMOVED (2026-10-15)

SUPERADMIN has no access to college assessments, questions or answers (A9 changed, TDD §15). The read-only endpoints are not built: `GET /superadmin/colleges/{collegeId}/assessments`, `GET /superadmin/assessments/{id}`, `GET /superadmin/assessments/{id}/answers`, `GET /superadmin/answers/{answerId}` and `GET /superadmin/answers/{answerId}/file` all return `404`, and `/professor/**` and `/student/**` return `403` to SUPERADMIN.

---

## 10. Grading & results — LIVE (P4)

A `PENDING` grade is created when an answer is submitted. Every endpoint in §10.1–10.3 is `404` for an answer that isn't submitted, belongs to another professor's assessment, or whose professor was removed. Answers of a `REMOVED` assessment can still be read and downloaded, but grading them (PUT grade, approve) → `409 ASSESSMENT_NOT_EDITABLE`.

### 10.1 `GET /professor/answers/{answerId}?order=byStudent|byQuestion`

```json
// AnswerReview
{
  "id": "…",
  "assessment": { "id": "…", "title": "…", "status": "CLOSED" },
  "question": { "id": "…", "position": 2, "text": "…", "maxMarks": 10, "wordLimit": 500 },
  "student": { "id": "…", "fullName": "Arjun Rao", "loginId": "21BAL042" },
  "file": { "originalFilename": "q2.pdf", "sizeBytes": 1834221, "pageCount": 4 },
  "submittedAt": "…",
  "professorDownloadedAt": null,
  "grade": {
    "status": "PENDING",
    "finalMarks": null,
    "finalFeedback": null,
    "gradedBy": null,
    "publishedAt": null,
    "ai": null
  },
  "history": [
    { "event": "DRAFT_SAVED", "marks": 7.5, "feedback": "…",
      "actor": { "id": "…", "fullName": "Dr. K. Menon", "role": "C_PROFESSOR" }, "createdAt": "…" }
  ],
  "navigation": { "previousAnswerId": "…", "nextAnswerId": "…", "nextUngradedAnswerId": "…" }
}
```

| Field | Notes |
|---|---|
| `grade.ai` | `null` until Phase 5 / until evaluated; see §11.2 |
| `grade.gradedBy` | `{ id, fullName }` of the approving professor; `null` before approval or once that professor is removed |
| `history[]` | Oldest first. `event`: `DRAFT_SAVED`, `AI_EVALUATED`, `AI_FAILED`, `PUBLISHED`. `marks`/`feedback` are the values saved by that event. `actor` is `null` for AI results and removed users |
| `navigation` | Within the same assessment, over submitted answers in the requested `order` (default `byStudent`: student name, then question position; `byQuestion`: question position, then student name). `nextUngradedAnswerId` is the next answer after this one whose grade isn't `PUBLISHED`. Each is `null` at the end of the list (no wrap-around) |

Errors: `404` (see above), `400` for an unknown `order`.

### 10.2 `GET /professor/answers/{answerId}/file`
Streams the PDF (§0.6). The **first** successful call sets `professorDownloadedAt` (this enables AI Evaluate); later calls leave it unchanged.

### 10.3 Grade actions

| Method & path | Body | Success |
|---|---|---|
| `PUT /professor/answers/{answerId}/grade` | `{ "finalMarks": 7.5, "finalFeedback": "…" }` (both nullable) | `200` `grade` object |
| `POST /professor/answers/{answerId}/approve` | optional `{ "finalMarks", "finalFeedback" }` (saved first, atomically) | `200` `grade` object (`status: PUBLISHED`) |

Rules:
- `finalMarks`: 0 ≤ marks ≤ `maxMarks`, a multiple of 0.5 → else `400 INVALID_MARKS` (`finalMarks: must be between 0 and 10.0 in steps of 0.5`). Returned with one decimal.
- `finalFeedback`: ≤ 10,000 chars (`400 VALIDATION_ERROR`). **Approve** requires both `finalMarks` and a non-blank `finalFeedback` (`400 VALIDATION_ERROR`: `finalMarks: must not be null`, `finalFeedback: must not be blank`).
- A body replaces both fields (an omitted field becomes `null`), for PUT and for approve. A rejected approve saves nothing.
- Saving a draft doesn't change `status` and writes a `DRAFT_SAVED` history row. Approve sets `PUBLISHED`, `publishedAt` and `gradedBy` and writes a `PUBLISHED` history row (no separate `DRAFT_SAVED` for an approve body). Ranking cache invalidation arrives with the cache (P6).
- Audit: `GRADE_EDITED` / `GRADE_PUBLISHED` (entity `GRADE`, the answer id; details `assessmentId`, `questionPosition`, `studentId`, `finalMarks`, never feedback).
- Both actions on a `PUBLISHED` grade → `409 GRADE_PUBLISHED`.
- Approve is allowed while `AI_EVALUATING`. A late AI result is then written to history only.

### 10.4 `GET /student/assessments/{id}/results`

```json
{
  "assessment": { "id": "…", "title": "…", "subject": { … }, "status": "CLOSED", "dueAt": "…" },
  "totals": { "publishedMarks": 31.5, "publishedMaxMarks": 40, "totalMaxMarks": 50 },
  "questions": [
    { "questionId": "…", "position": 1, "text": "…", "maxMarks": 10,
      "outcome": "PUBLISHED", "finalMarks": 8, "finalFeedback": "…", "publishedAt": "…" },
    { "questionId": "…", "position": 2, "text": "…", "maxMarks": 10,
      "outcome": "AWAITING_EVALUATION", "finalMarks": null, "finalFeedback": null, "publishedAt": null },
    { "questionId": "…", "position": 3, "text": "…", "maxMarks": 10,
      "outcome": "NOT_ATTEMPTED", "finalMarks": 0, "finalFeedback": null, "publishedAt": null }
  ]
}
```

- `outcome` is one of: `PUBLISHED`, `AWAITING_EVALUATION` (submitted, grade not published), `NOT_ATTEMPTED` (closed, or past `dueAt`, without a submission), `NOT_SUBMITTED` (still open, not submitted).
- `totals.publishedMarks` / `publishedMaxMarks` cover only questions whose outcome is `PUBLISHED`; `totalMaxMarks` is the whole assessment.
- Drafts and other colleges' assessments → `404`.
- **Never** returns AI fields or draft marks/feedback (§7.8).
- `REMOVED` assessments → `404` (A2).

---

## 11. AI evaluation — PROPOSED (P5)

### 11.1 `POST /professor/answers/{answerId}/ai-evaluate`
No body. `202 Accepted`:
```json
{ "answerId": "…", "gradeStatus": "AI_EVALUATING", "jobId": "…" }
```

Errors:
- `409 AI_EVALUATION_NOT_ALLOWED`, whose `message` says why: `"Download the answer PDF before using AI evaluation"`, `"This grade is already published"` or `"An AI evaluation is already running"`.
- `404`, `429 RATE_LIMITED`.

Re-evaluating an `AI_EVALUATED` or `AI_FAILED` grade is allowed. It overwrites `grade.ai` and appends to history.

**Polling:** clients poll `GET /professor/answers/{id}` (§10.1) until `grade.status` leaves `AI_EVALUATING`, every 3 s, backing off to 10 s.

### 11.2 `grade.ai` object
```json
{
  "marks": 6.5,
  "feedback": "Identifies the issue correctly but misses Maneka Gandhi …",
  "estimatedWords": 540,
  "flags": ["WORD_LIMIT_EXCEEDED", "LOW_CONFIDENCE"],
  "evaluatedAt": "…",
  "error": null
}
```

| Field | Notes |
|---|---|
| `marks` | Server-rounded **down** to 0.5 and clamped to 0..max |
| `flags` | Any of `WORD_LIMIT_EXCEEDED`, `ILLEGIBLE`, `OFF_TOPIC`, `BLANK`, `LOW_CONFIDENCE` |
| `error` | When `AI_FAILED`: a short safe message (`"The evaluation service did not return a valid result"`); the other fields are `null` |

Only professors ever receive this object.

### 11.3 `GET /superadmin/ai-usage?collegeId=&from=&to=` — ADDED (P5.8)
```json
[{ "college": { "id": "…", "code": "NLSIU", "name": "…" },
   "kind": "COLLEGE_EVALUATION", "jobs": 640, "succeeded": 631, "failed": 9,
   "inputTokens": 5120000, "outputTokens": 410000,
   "estimatedCost": { "amount": 38.42, "currency": "USD" } }]
```
`college` is `null` for solo kinds (`SOLO_EVALUATION`, `SOLO_QUESTION`, `SOLO_ANSWER`).

When Phase 5 resumes, this endpoint reads the same `ai_usage_events` table that Phase 5a creates (§11a.5).

---

## 11a. AI legal tutor — PROPOSED (P5a)

Design: TDD §10a. All tutor responses are `Cache-Control: no-store`. Question and answer text never appears in the audit log.

### 11a.1 Shared shapes

**`TutorConversation`**
```json
{ "id": "…", "title": "Is a contract with a minor void?", "createdAt": "…", "lastMessageAt": "…", "expiresAt": "…" }
```
`title` is the first question on one line, cut to 120 characters. `lastMessageAt` is the time of the last answer. `expiresAt` = `lastMessageAt` + 24 h; from then on the conversation is gone (`404`), and the hourly purge deletes it.

**`TutorMessage`**
```json
{ "id": "…", "role": "ASSISTANT", "content": "A contract with a minor is void [1] …", "notFound": false,
  "citations": [ /* TutorCitation */ ], "createdAt": "…" }
```
`role` is `USER` or `ASSISTANT`. `content` is plain text with `[n]` markers that refer to `citations[].ref`. For `USER` messages, `notFound` is `false` and `citations` is `[]`. `notFound` is `true` when the sources don't answer the question; `content` then holds the fixed "not found" sentence and `citations` is `[]`.

**`TutorCitation`**
```json
{ "ref": 1, "sourceType": "SECTION", "sourceId": "…", "label": "Section 11, Indian Contract Act, 1872",
  "location": null, "snippet": "Every person is competent to contract who is of the age of majority …" }
```

| Field | Notes |
|---|---|
| `sourceType` | `SECTION` and `CASE_LAW` are library documents: link to `/sections/{sourceId}` or `/caselaws/{sourceId}`. `FILE` is a document from the PDF folder: no link, `sourceId` is `null` |
| `label` | Section or case law name, or the file name for `FILE` |
| `location` | For `FILE`: `page 4`, `sheet 'Marks', rows 21-40`, `section: Facts`. `null` for library documents |
| `snippet` | The cited passage, at most 300 characters |

A library citation can point to a section or case law deleted since the last Re-index; the frontend then shows the page's normal Not Found.

**`TutorQuota`**
```json
{ "limit": 10, "used": 3, "remaining": 7, "resetsAt": "2026-10-19T18:30:00Z" }
```
`resetsAt` is the next midnight in `Asia/Kolkata`, as a UTC instant.

### 11a.2 `POST /tutor/messages`
Roles: all. Asks a question, in a new conversation or an existing one.

Request:
```json
{ "conversationId": null, "question": "Is a contract with a minor void?" }
```

| Field | Rules |
|---|---|
| `conversationId` | `null` starts a new conversation; otherwise one of the caller's live conversations |
| `question` | Required, not blank, at most 2,000 characters |

`200`:
```json
{ "conversation": { /* TutorConversation */ }, "question": { /* TutorMessage, USER */ },
  "answer": { /* TutorMessage, ASSISTANT */ }, "quota": { /* TutorQuota, after this question */ } }
```

Errors:
- `400 VALIDATION_ERROR`: `question: must not be blank`, `question: size must be between 0 and 2000`.
- `404 NOT_FOUND`: unknown, expired or another user's `conversationId`; also when the conversation was deleted while the tutor was answering (the answer is discarded and the question not counted; the deleted chat never comes back).
- `429 QUOTA_EXCEEDED`: the day's 10 questions are used. `message`: `"You have used today's 10 questions. They reset at midnight India time."` Use `GET /tutor/quota` for `resetsAt`.
- `503 AI_UNAVAILABLE`: the AI service or the model failed or timed out, or too many questions are already waiting on it (`lexly.tutor.max-concurrent-questions`, 20). No messages are stored and the question is not counted; tokens the service reports as spent are still recorded for the spend graph.

The call can take up to about 60 s (`lexly.tutor.timeout-seconds`).

### 11a.3 `GET /tutor/quota`
Roles: all. `200` `TutorQuota`.

### 11a.4 Conversations
Roles: all; always the caller's own.

| Endpoint | Response |
|---|---|
| `GET /tutor/conversations` | `200` plain array of `TutorConversation`, newest `lastMessageAt` first (live ones only; at most a day's worth) |
| `GET /tutor/conversations/{id}` | `200` `TutorConversation` plus `"messages": [TutorMessage]`, oldest first |
| `DELETE /tutor/conversations/{id}` | `204` |

Another user's or an expired conversation → `404`.

### 11a.5 SUPERADMIN: indexing and spend

**`POST /superadmin/tutor/index-runs`** — no body. Starts a background run (PDF folder, then the library). `202` `TutorIndexRun`. `409 INDEX_RUN_IN_PROGRESS` while one is running.

**`GET /superadmin/tutor/index-runs`** — `200` plain array of the last 10 `TutorIndexRun`, newest first; `[]` if none. Poll while the first one is `RUNNING` (every 5 s).

**`TutorIndexRun`**
```json
{ "id": "…", "status": "SUCCEEDED", "startedAt": "…", "finishedAt": "…",
  "startedBy": { "id": "…", "fullName": "Lexly Admin" },
  "files": { "ingested": 6, "failed": ["Scan.pdf"] },
  "library": { "sections": 266, "caseLaws": 12 },
  "chunks": { "embedded": 41, "reused": 912, "removed": 3 },
  "embeddingTokens": 9800, "error": null }
```
`status` is `RUNNING`, `SUCCEEDED` or `FAILED`. While `RUNNING`, the counts that aren't known yet are `0` and `finishedAt` is `null`. `error` is a short safe message for `FAILED`. `startedBy` is `null` if that user was removed.

**`GET /superadmin/ai-usage/daily?from=&to=&collegeId=&role=`**

| Param | Rules |
|---|---|
| `from`, `to` | `yyyy-MM-dd`, India dates, inclusive. Default: the last 30 days up to today. `to` before `from` or a range over 366 days → `400 VALIDATION_ERROR` |
| `collegeId` | Optional; only questions by that college's users |
| `role` | Optional; only questions by users with that role at the time |

`200`:
```json
{ "from": "2026-09-20", "to": "2026-10-19", "currency": "USD",
  "rates": { "inputPerMillion": 1.125, "outputPerMillion": 5.625, "embeddingPerMillion": 0.2 },
  "days": [ { "date": "2026-10-19", "questions": 42, "indexRuns": 1,
              "inputTokens": 310000, "outputTokens": 52000, "embeddingTokens": 9800, "cost": 0.6447 } ],
  "totals": { "questions": 42, "indexRuns": 1, "inputTokens": 310000, "outputTokens": 52000,
              "embeddingTokens": 9800, "cost": 0.6447 } }
```
- `days` has one entry per date in the range, zero-filled, oldest first.
- `cost` is the sum of the stored per-event costs (rates at the time of each event), rounded to 4 decimals. `rates` are the current ones.
- Index runs have no college or role, so they are left out when `collegeId` or `role` is given.

### 11a.6 Internal: backend → `lexly-ai-service` — INTERNAL

Not callable from the browser. Base URL `lexly.tutor.base-url`; every call sends `x-api-key: <lexly.tutor.api-key>`. Field names are snake_case (the service is Python); the backend maps them to the shapes above. The service's OpenAPI document is the detailed reference.

| Call | Request | Response |
|---|---|---|
| `POST /v1/ask` | `{ question, history: [{ role: "user"\|"assistant", content }], user: { id, role } }` | `{ answer, not_found, citations: [{ ref, source_type, source_id, label, location, text }], usage: { input_tokens, output_tokens, embedding_tokens } }` |
| `POST /v1/ingest` | — (the mounted folder) | `{ files, failed_files, chunks, embedded, reused, removed, removed_files, embedding_tokens }`; `embedded`/`reused`/`removed` count chunks. `409` for an empty or unmounted folder, which the backend treats as "no files" |
| `POST /v1/library/sync` | `{ run_id, final, documents: [{ source_type, source_id, label, text }] }` (≤ 100 documents per call) | `{ received, embedded, reused, removed, embedding_tokens }`; `removed` is non-zero only when `final` is `true` |
| `GET /health` | — | `{ status: "ok" }` |

`output_tokens` includes the model's thinking tokens. `embedding_tokens` are estimated (characters / 4) because the embedding API doesn't report them. A `4xx` from the service is a backend bug (logged, `503 AI_UNAVAILABLE` to the user); `5xx` and timeouts are `503` too.

---

## 11b. Vocab & Maxims — LIVE (P5b)

Design: TDD §7.11. Read-only views derived from section key terms and case-law principles. Roles: all. S_STUDENTs need a trial or plan from P8a (`402 PLAN_REQUIRED`). Without `q` the responses use the content cache (§0.5); with `q` they're `no-store`.

### 11b.1 `GET /vocab?q=&letter=&page=&size=`
`200` `PagedResponse<VocabEntry>`, sorted by term A–Z (case-insensitive):
```json
{ "term": "Consideration",
  "definition": "Something in return for a promise …",
  "source": { "sectionId": "…", "sectionNumber": "2(d)", "actId": "…", "actShortCode": "ICA" } }
```

### 11b.2 `GET /maxims?q=&letter=&page=&size=`
`200` `PagedResponse<MaximEntry>`, sorted by title A–Z:
```json
{ "title": "Proportionality",
  "explanation": "Electoral verification measures must pursue a legitimate objective …",
  "source": { "caseLawId": "…", "caseTitle": "ADR v. Election Commission of India" } }
```

| Param | Rules |
|---|---|
| `q` | Optional, ≤ 100 chars; matches the term/title or the definition/explanation of **any** copy of an entry (contains, case-insensitive), and the response still shows the first copy |
| `letter` | Optional; empty means all. One letter `A`–`Z` (case-insensitive), or `#` for anything that doesn't start with `A`–`Z` (digits, symbols and accented letters such as `É`) |
| `page`, `size` | §0.4 |

- Duplicates appear once. Two entries count as duplicates when their terms or titles match after whitespace is collapsed (tabs, newlines and non-breaking spaces included), trimmed and case is ignored. `term`/`title` is returned in that collapsed, trimmed form. The entry shown is the first by act title → section order → term order (maxims: case title → principle order).
- Errors: `400 VALIDATION_ERROR`.

---

## 11c. Subject notes — LIVE (P5c)

Design: TDD §7.12. Every response is `Cache-Control: no-store`.

**`SubjectNote`**
```json
{ "id": "…", "subject": { "id": "…", "code": "CON-101", "name": "Constitutional Law I" },
  "title": "Basic structure — lecture 4", "description": "Kesavananda and after",
  "file": { "originalFilename": "lecture-4.pptx", "contentType": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "sizeBytes": 2483019 },
  "uploadedBy": { "id": "…", "fullName": "Dr. Meera Iyer" },
  "createdAt": "…", "updatedAt": "…" }
```
`uploadedBy` is `null` once that professor was removed ("Former professor"). `description` may be `null`.

**Files.** One part named `file`, which can be:
- **PDF** (`application/pdf`, `%PDF-`, readable by PDFBox, not password-protected)
- **DOCX** (`application/vnd.openxmlformats-officedocument.wordprocessingml.document`)
- **PPTX** (`application/vnd.openxmlformats-officedocument.presentationml.presentation`)

Rules:
- A DOCX or PPTX must be a valid OOXML package containing its main part. Macro-enabled packages are rejected.
- Size ≤ `lexly.notes.max-file-mb` (**20 MB**).
- The part's declared content type picks the kind, and the bytes must be that kind. `file.contentType` in responses is the canonical type of the checked file.
- Any failure → `400 INVALID_FILE` (`file: is required`, `file: must be a PDF, DOCX or PPTX`, `file: must be at most 20 MB`, `file: is not a readable PDF|DOCX|PPTX`, `file: must not be password-protected`, `file: must not contain macros`). There is no page limit for notes.
- Downloads: a PDF is `inline` and DOCX/PPTX are `attachment`, with the §0.6 safe file name.

### 11c.1 Professor (C_PROFESSOR; subjects mapped to them, otherwise `404`)

| Method & path | Body | Success |
|---|---|---|
| `GET /professor/notes?subjectId=&page=&size=` | — | `200 PagedResponse<SubjectNote>`, newest first; every note of the caller's mapped subjects (any uploader) |
| `POST /professor/notes` | multipart: `file`, `subjectId`, `title` (1–200), `description` (≤ 2,000, optional) | `201 SubjectNote` |
| `PUT /professor/notes/{id}` | `{ "title", "description" }` | `200 SubjectNote` |
| `PUT /professor/notes/{id}/file` | multipart `file` | `200 SubjectNote` (old file deleted after commit) |
| `DELETE /professor/notes/{id}` | — | `204` |
| `GET /professor/notes/{id}/file` | — | the file |

Writes are allowed only for the uploader while they are mapped to the subject. Another professor's note returns `404` on a write.

- A `subjectId` filter, upload or download for a subject not mapped to the caller → `404`.
- Missing or invalid upload fields → `400 VALIDATION_ERROR` (`subjectId: must not be null`, `title: must not be blank`); a missing `file` part → `400 INVALID_FILE`. A blank `description` is stored as `null`; titles are trimmed.
- Editing the metadata isn't audited; upload, replace and delete are.

### 11c.2 Student (C_STUDENT; own college)

| Method & path | Success |
|---|---|
| `GET /student/notes?subjectId=&q=&page=&size=` | `200 PagedResponse<SubjectNote>`, newest first; `q` matches title/description |
| `GET /student/notes/{id}/file` | the file |

Another college's note → `404`; a `subjectId` of another college gives an empty page.

### 11c.3 C_ADMIN (own college; metadata only, no download)

| Method & path | Success |
|---|---|
| `GET /college/notes?subjectId=&professorId=&page=&size=` | `200 PagedResponse<SubjectNote>` |
| `DELETE /college/notes/{id}` | `204` |

Audit: `NOTE_UPLOADED`, `NOTE_REPLACED`, `NOTE_DELETED` (entity `SUBJECT_NOTE`; details hold the subject id and file name, never content). A subject with notes can't be deleted: `409 SUBJECT_IN_USE` (§8.4).

---

## 12a. C_ADMIN analytics — PROPOSED (P6a)

Design: TDD §7.15. Role: **C_ADMIN** (own college). Every other role, SUPERADMIN and C_PROFESSOR included, gets `403`, and another college's assessment ids get `404`. Every number comes from the college's current snapshot, which the C_ADMIN refreshes with Sync (§12a.5–12a.6). `asOf` is the instant that snapshot was taken (ISO-8601 UTC). Nothing is computed live. All responses are `no-store`.

Common filters on every list and overview:

| Param | Rules |
|---|---|
| `subjectId` | Optional; a subject of the caller's college, else `404` |
| `professorId` | Optional; a C_PROFESSOR of the caller's college, else `404` |
| `from`, `to` | Optional `yyyy-MM-dd`, inclusive, on the assessment's publish date (IST). `to` before `from` → `400` |

### 12a.1 `GET /college/analytics/overview`
```json
{ "asOf": "2026-10-26T09:02:11Z",
  "totals": { "assessments": 18, "questions": 140, "attemptedQuestions": 9120,
              "students": 420, "gradesPublished": 8700, "averageScorePct": 63.18 },
  "bySubject": [ { "subject": { "id": "…", "code": "CON-101", "name": "…" }, "assessments": 6,
                   "attemptedQuestions": 3010, "averageScorePct": 61.4 } ],
  "byProfessor": [ { "professor": { "id": "…", "fullName": "…" }, "assessments": 4, "attemptedQuestions": 2200 } ],
  "submission": { "studentsSubmittedAll": 6100, "studentsPartial": 820, "studentsNone": 640 } }
```
- `asOf` is `null` and every count is `0` before the first successful sync. The assessment lists are empty then too.
- `attemptedQuestions` counts submitted answers.
- `submission` sums student × assessment pairs.
- `averageScorePct` = Σ published final marks / Σ max marks of those questions × 100, or `null` when nothing is published yet.
- `byProfessor` includes a `"professor": null` row for "Former professor" assessments.

### 12a.2 `GET /college/analytics/assessments?…&page=&size=`
`200 PagedResponse<AssessmentStats>`, newest `publishedAt` first:
```json
{ "assessment": { "id": "…", "title": "…", "status": "CLOSED", "publishedAt": "…", "dueAt": "…" },
  "subject": { … }, "professor": { "id": "…", "fullName": "…" },
  "questions": 10, "students": 120, "submittedAll": 96, "partial": 14, "none": 10,
  "attemptedQuestions": 1040, "gradesPublished": 990, "averageScorePct": 64.02 }
```

### 12a.3 `GET /college/analytics/assessments/{id}/non-submitters?include=NONE|PARTIAL|ALL&page=&size=`
`include` defaults to `ALL` (both). `200 PagedResponse`, sorted by name:
```json
{ "student": { "id": "…", "fullName": "…", "loginId": "21BAL042", "email": "…" },
  "submittedQuestions": 0, "totalQuestions": 10 }
```

### 12a.4 `GET /college/analytics/assessments/{id}/non-submitters.csv?include=`
`200 text/csv; charset=UTF-8` (with a BOM, `Content-Disposition: attachment`). The header is `full_name,roll_no,email,submitted_questions,total_questions`.

### 12a.5 `GET /college/analytics/sync`
The college's sync state. `200 AnalyticsSync`:
```json
{ "status": "SUCCEEDED", "startedAt": "2026-10-26T09:02:11Z", "finishedAt": "2026-10-26T09:02:19Z",
  "startedBy": { "id": "…", "fullName": "…" }, "asOf": "2026-10-26T09:02:11Z",
  "nextSyncAt": "2026-10-26T09:17:11Z", "error": null }
```
- `status` is `RUNNING`, `SUCCEEDED` or `FAILED`, or `null` (with every other field `null`) if the college has never synced. Poll while it is `RUNNING`.
- `asOf` is when the snapshot the dashboard shows was taken. After a `FAILED` sync it still points at the last successful one (or is `null`).
- `nextSyncAt` is the earliest time a new sync is accepted, or `null` if one can start now. While `RUNNING` it is `null`; the button is disabled by the status.
- `error` is a short safe message for `FAILED`. `startedBy` is `null` if that user was removed.

### 12a.6 `POST /college/analytics/sync`
No body. Starts a background sync of the caller's college as of now. `202 AnalyticsSync` with `status: "RUNNING"`. A successful sync replaces the whole snapshot at once; a failed one leaves the previous snapshot in place.
- `409 SYNC_IN_PROGRESS` while the college's sync is running.
- `429 SYNC_COOLDOWN` within 15 minutes of the start of the last sync that didn't fail; the `message` gives the time, and `GET` gives `nextSyncAt`.
- Audited as `ANALYTICS_SYNC_STARTED` on `COLLEGE`.

---

## 11d. Library notes — LIVE (P5d)

Design: TDD §7.12a. Every response is `Cache-Control: no-store`. File rules, limits and error messages are those of §11c; downloads use the same `inline` (PDF) / `attachment` (DOCX, PPTX) rule.

**`LibraryNote`**
```json
{ "id": "…", "category": "Constitutional Law", "title": "Preamble — quick revision", "description": null,
  "file": { "originalFilename": "preamble.pdf", "contentType": "application/pdf", "sizeBytes": 183204 },
  "uploadedBy": { "id": "…", "fullName": "Platform Admin" },
  "createdAt": "…", "updatedAt": "…" }
```
`uploadedBy` is `null` once that account was removed.

### 11d.1 SUPERADMIN

| Method & path | Body | Success |
|---|---|---|
| `GET /superadmin/library-notes?category=&q=&page=&size=` | — | `200 PagedResponse<LibraryNote>`, newest first; `category` matches exactly, ignoring case; `q` matches title/description |
| `POST /superadmin/library-notes` | multipart: `file`, `category` (1–100), `title` (1–200), `description` (≤ 2,000, optional) | `201 LibraryNote` |
| `PUT /superadmin/library-notes/{id}` | `{ "category", "title", "description" }` | `200 LibraryNote` |
| `PUT /superadmin/library-notes/{id}/file` | multipart `file` | `200 LibraryNote` (old file deleted after commit) |
| `DELETE /superadmin/library-notes/{id}` | — | `204` |
| `GET /superadmin/library-notes/{id}/file` | — | the file |

Missing or invalid fields → `400 VALIDATION_ERROR`; a missing or bad `file` → `400 INVALID_FILE`; an unknown id → `404`. Text fields are trimmed and a blank `description` is stored as `null`.

### 11d.2 S_STUDENT

| Method & path | Success |
|---|---|
| `GET /library-notes?category=&q=&page=&size=` | `200 PagedResponse<LibraryNote>` |
| `GET /library-notes/categories` | `200 string[]`, the categories in use, A–Z |
| `GET /library-notes/{id}/file` | the file |

Every other role gets `403`. **Free for every S_STUDENT** (owner, 2026-12-09): never `402 PLAN_REQUIRED`, with or without a trial or plan.

Audit: `NOTE_UPLOADED`, `NOTE_REPLACED`, `NOTE_DELETED` (entity `LIBRARY_NOTE`, no college; details hold the category and file name).

---

## 12. Rankings & statistics — PROPOSED, moved to P6a-2 (2026-10-25)

Every response here carries `generatedAt` (results are cached for up to 5 minutes).

### 12.1 `GET /analytics/subjects/{subjectId}/ranking`
Roles: C_ADMIN (subjects of their college), C_PROFESSOR (mapped subjects), SUPERADMIN (any). Out of scope → `404`. Students → `403`.

```json
{
  "subject": { "id": "…", "code": "CON-101", "name": "Constitutional Law I" },
  "college": { "id": "…", "code": "NLSIU", "name": "…" },
  "maxTotal": 150,
  "assessmentCount": 3,
  "generatedAt": "…",
  "rows": [
    { "rank": 1, "student": { "id": "…", "fullName": "Arjun Rao", "loginId": "21BAL042" },
      "obtained": 128.5, "scorePct": 85.67, "questionsAttempted": 14, "gradesPublished": 14 },
    { "rank": 1, "student": { … }, "obtained": 128.5, "scorePct": 85.67, … },
    { "rank": 3, "student": { … }, … }
  ]
}
```

- Every C_STUDENT of the college appears, including those at 0.
- `rank` is `RANK()` over `scorePct desc` (1, 1, 3); ties are ordered by `fullName`.
- `maxTotal` = sum of `maxMarks` over the subject's `PUBLISHED` and `CLOSED` assessments. When it is 0, every `scorePct` is 0 and every rank is 1.
- The response is not paged (≤ 2,000 rows).

### 12.2 `GET /analytics/overview?collegeId=`
Roles: C_ADMIN (own college; `collegeId` ignored) and SUPERADMIN (`collegeId` required).
```json
{
  "college": { … },
  "generatedAt": "…",
  "subjects": [
    {
      "subject": { "id": "…", "code": "CON-101", "name": "…" },
      "students": 120,
      "assessments": { "published": 1, "closed": 2, "removed": 0 },
      "questions": 15,
      "answersSubmitted": 1610,
      "pendingEvaluation": 140,
      "gradesPublished": 1470,
      "averageScorePct": 62.4
    }
  ]
}
```

### 12.3 `GET /analytics/students/{studentId}`
Roles: C_ADMIN (own college) and SUPERADMIN.
```json
{
  "student": { "id": "…", "fullName": "…", "loginId": "…" },
  "generatedAt": "…",
  "subjects": [
    { "subject": { … }, "scorePct": 71.25, "rank": 12, "rankedOutOf": 120,
      "questionsAttempted": 13, "questionsPublished": 15, "pendingEvaluations": 1 }
  ]
}
```

---

## 13. Solo practice — DEFERRED 2026-11-02 (was P7)

**Out of scope: not built and not planned.** Kept for if it returns (Deferred Items §1a).

Role: `S_STUDENT`. Every endpoint except `GET /solo/usage` and `GET /solo/subjects` needs entitlement (trial or plan, §14.1), else `402 PLAN_REQUIRED`. **2026-10-25:** `solo_plans` and the manual-plan endpoints in §13.7 are superseded by billing (§14). `plan` in `GET /solo/usage` will become the §14.1 `access` object when Phase 7 is built.

### 13.1 Async model
AI work runs as `ai_jobs`. Generate and evaluate calls return `202` with a resource in a pending status, and clients poll that resource's GET until it reaches a terminal status. This needs a `status` column on `solo_questions` and `solo_answer_generations` (ADDED to TDD §5.4).

| Resource | Pending | Terminal |
|---|---|---|
| Question | `GENERATING` | `READY`, `FAILED` |
| Attempt | `UPLOADED` → `EVALUATING` | `EVALUATED`, `FAILED` |
| Generated answer | `GENERATING` | `READY`, `FAILED` |

A `FAILED` generation gives its quota unit back (open item O3).

### 13.2 `GET /solo/usage`
Works without a plan, because the client needs it for the plan gate.
```json
{
  "plan": { "status": "ACTIVE", "periodStart": "2026-10-01", "periodEnd": "2026-12-31", "source": "MANUAL" },
  "period": "2026-10",
  "generationsUsed": 12,
  "generationsLimit": 60,
  "resetsAt": "2026-10-31T18:30:00Z",
  "maxAttemptsPerQuestion": 3,
  "retentionDays": 30
}
```

`plan.status` is `ACTIVE` \| `EXPIRED` \| `NONE`. With `NONE`, the other `plan` fields are `null`.

### 13.3 `GET /solo/subjects`
`200 [{ "id", "name" }]`, active subjects only, sorted by name.

### 13.4 Questions

| Method & path | Body | Success |
|---|---|---|
| `POST /solo/questions` | `{ "subjectId", "difficulty", "wordLimit", "maxMarks" }` | `202 SoloQuestion` (`status: GENERATING`) |
| `GET /solo/questions?subjectId=&page=&size=` | — | `200 PagedResponse<SoloQuestionSummary>` (last 30 days, newest first) |
| `GET /solo/questions/{id}` | — | `200 SoloQuestion` |

| Field | Rules |
|---|---|
| `difficulty` | `EASY` \| `MEDIUM` \| `HARD` |
| `wordLimit` | 50–2000 |
| `maxMarks` | one of 5, 10, 15, 20, 25 |

```json
// SoloQuestion
{
  "id": "…",
  "subject": { "id": "…", "name": "Law of Contracts" },
  "difficulty": "MEDIUM",
  "wordLimit": 400,
  "maxMarks": 10,
  "status": "READY",
  "questionText": "A, a minor, enters into …",
  "error": null,
  "createdAt": "…",
  "expiresAt": "…",
  "attemptsUsed": 1,
  "attemptsRemaining": 2,
  "attempts": [ /* SoloAttempt, newest first */ ]
}
// SoloQuestionSummary = SoloQuestion without attempts, with questionText truncated to 200 chars and "bestMarks"
```

Errors: `402 PLAN_REQUIRED`, `429 QUOTA_EXCEEDED` (the message includes the reset date), `429 RATE_LIMITED`, `400 VALIDATION_ERROR`, `404` (expired or not owned).

### 13.5 Attempts

| Method & path | Body | Success |
|---|---|---|
| `POST /solo/questions/{id}/attempts` | multipart `file` (PDF) | `202 SoloAttempt` (`status: EVALUATING`) |
| `POST /solo/questions/{id}/attempts/{attemptId}/retry` (ADDED) | — | `202 SoloAttempt` (FAILED attempts only) |
| `GET /solo/questions/{id}/attempts/{attemptId}/file` (ADDED) | — | PDF |

```json
// SoloAttempt
{ "id": "…", "attemptNo": 1, "status": "EVALUATED",
  "marks": 6.5, "feedback": "…", "flags": ["WORD_LIMIT_EXCEEDED"], "estimatedWords": 470,
  "error": null, "createdAt": "…", "evaluatedAt": "…" }
```

- `attemptNo` runs 1–3 and counts only evaluated attempts; a failed run can be retried without using one up.
- Poll `GET /solo/questions/{id}`.
- Errors: `409 ATTEMPT_LIMIT_REACHED`, `409 AI_EVALUATION_NOT_ALLOWED` if another attempt is `EVALUATING` (`"Wait for the current evaluation to finish"`), `400 INVALID_FILE`, `402`, `404`, `429 RATE_LIMITED`.
- Attempts don't use quota.

### 13.6 Generated answers

| Method & path | Body | Success |
|---|---|---|
| `POST /solo/answers` | `{ "questionText": "…" }` (10–4,000 chars) | `202 SoloAnswer` (`status: GENERATING`) |
| `GET /solo/answers?page=&size=` | — | `200 PagedResponse<SoloAnswer>` (last 30 days) |
| `GET /solo/answers/{id}` (ADDED, for polling) | — | `200 SoloAnswer` |

```json
// SoloAnswer
{ "id": "…", "questionText": "…", "status": "READY", "answerText": "…", "error": null,
  "createdAt": "…", "expiresAt": "…" }
```

`answerText` is plain text with paragraphs separated by blank lines. No HTML. It uses 1 generation.

### 13.7 SUPERADMIN: solo subjects & plans

| Method & path | Body | Success |
|---|---|---|
| `GET /superadmin/solo-subjects` | — | `200 [{ id, name, active, questionCount }]` |
| `POST /superadmin/solo-subjects` | `{ "name" }` | `201` |
| `PUT /superadmin/solo-subjects/{id}` | `{ "name", "active" }` | `200` |
| `DELETE /superadmin/solo-subjects/{id}` | — | `204`, or `409 SUBJECT_IN_USE` if questions reference it (deactivate instead) |
| `GET /superadmin/solo-plans?q=&status=&page=&size=` (ADDED) | — | `200 PagedResponse<{ user: UserSummary, plan, period, generationsUsed }>` |
| `PUT /superadmin/solo-plans/{userId}` | `{ "periodStart": "2026-10-01", "periodEnd": "2026-12-31" }` | `200` plan |

`PUT` with `periodEnd` in the past expires the plan. The user must be an `S_STUDENT`, else `404`.

---

## 14. Trial & billing — LIVE (P8a; gateway adapter P8b)

Design: TDD §7.13–7.14. All responses are `no-store`. Amounts are integer **paise** with `currency: "INR"`.

### 14.1 Entitlement and the `PLAN_REQUIRED` gate
- **S_STUDENT** entitlement: `accessUntil = max(trialEndsAt, paidUntil)`. It travels in the access token (epoch seconds, `0` when there is neither), and `/auth/refresh` rebuilds it from the DB. After a payment or a grant, the client calls refresh. The gate matches the decoded path.
- **Gated** while `accessUntil` ≤ now (`402 PLAN_REQUIRED`, `"Your trial has ended. Choose a plan to continue."`): `/tutor/**`, `/vocab`, `/maxims`. **Never gated:** acts, sections, case laws, library notes (`/library-notes/**`, free since 2026-12-09), `/auth/**`, `/users/me`, `/billing/**`. Other roles are never gated.
- A revoke takes effect within the access-token TTL (15 min).

`GET /users/me` gains (P8a):
```json
"access": { "status": "TRIAL", "trialEndsAt": "…", "paidUntil": null, "accessUntil": "…" }
```
`status` is `TRIAL` | `PAID` | `EXPIRED` for S_STUDENT, and `NONE` (other fields `null`) for every other role.

### 14.2 S_STUDENT endpoints

| Method & path | Body | Success |
|---|---|---|
| `GET /billing/plans` | — | `200 [BillingPlan]`, active plans only, by period |
| `GET /billing/me` | — | `200 { access, subscription: Subscription \| null }` |
| `GET /billing/payments?page=&size=` | — | `200 PagedResponse<Payment>`, newest first |
| `GET /billing/payments/{id}` | — | `200 Payment`; another student's or an unknown id is `404` |
| `POST /billing/checkout` | `{ "planCode": "QUARTERLY", "autoRenew": false }` | `201 { paymentId, gateway, checkout: { … gateway-specific … } }`; with PhonePe `checkout` is `{ redirectUrl }`. `503 PAYMENTS_UNAVAILABLE` with no gateway configured |
| `POST /billing/subscriptions/{id}/cancel` | — | `200 Subscription` (`cancelAtPeriodEnd: true`); own `AUTO_RENEW` only, else `404`; `503 PAYMENTS_UNAVAILABLE` (nothing changes) if the gateway can't cancel the mandate |

```json
// BillingPlan
{ "code": "MONTHLY", "name": "Lexly Pro — Monthly", "periodMonths": 1, "pricePaise": 49900,
  "currency": "INR", "autoRenewAvailable": true }
// Subscription
{ "id": "…", "plan": { "code": "MONTHLY", "name": "…" }, "kind": "PASS", "source": "PAYMENT",
  "status": "ACTIVE", "startsAt": "…", "endsAt": "…", "cancelAtPeriodEnd": false }
// Payment
{ "id": "…", "plan": { "code": "…", "name": "…" }, "amountPaise": 49900, "currency": "INR",
  "status": "PAID", "createdAt": "…", "paidAt": "…" }
```
- `plan` is `null` only on an older `MANUAL` row (grants were removed on 2026-11-02).
- A pass starts when current access ends: after the trial if one is running, and from the current `paidUntil` if one is later.
- Errors: `409 PLAN_NOT_AVAILABLE` (inactive or unpriced plan, or `autoRenew` where it isn't available), `429 RATE_LIMITED` (over `lexly.billing.checkouts-per-hour`, 10; no `Retry-After` header yet), `403` (the token says S_STUDENT but the account was converted), `503 PAYMENTS_UNAVAILABLE`, `400`.
- `autoRenewAvailable` is `true` only if the plan allows it **and** the active gateway can run it. It is `false` with PhonePe.

**Client flow (P8b):**
1. List the plans.
2. Call `POST /billing/checkout`.
3. Open the gateway page (PhonePe: redirect to `checkout.redirectUrl`; it returns to `/billing/return?paymentId=…`).
4. Poll `GET /billing/payments/{id}` until `status` is `PAID` or `FAILED`. Don't poll `access.status`: a student renewing early is already `PAID`. A payment can stay `PENDING` for several minutes if its webhook is lost, because the reconcile job checks after 5 minutes.
5. Call `/auth/refresh`.

Only the gateway decides a payment, never the client callback.

**As built (P8a).** The gateway is PhonePe (adapter in P8b); until it is configured every checkout is `503`. Details beyond the proposal:
- `POST /billing/checkout` validates the body first (`400` for a blank `planCode`), then checks the gateway (`503`), the rate limit (`429`) and the plan (`409`). A student can have several `PENDING` payments; only the gateway's word completes one.
- `GET /billing/me` returns the ACTIVE subscription running now that ends latest, otherwise the next one to start (such as a pass waiting for the trial to end), or `null`. `access.status` is `PAID` while `paidUntil` is in the future, otherwise `TRIAL` while `trialEndsAt` is, otherwise `EXPIRED`.
- A new subscription from a payment starts at `max(now, trialEndsAt, paidUntil)` and lasts the plan's months (UTC calendar months). Revoking one moves any queued pass up, but never to before the trial's end.
- `PUT /superadmin/billing/plans/{code}`: the code is case-insensitive; `pricePaise` must be at least 100 (PhonePe's minimum) when given; activating without a price is `400`; an unknown code is `404`.
- Revoking a subscription that is not ACTIVE is a no-op that returns it.
- `GET /superadmin/billing/subscriptions`: `status` is `ACTIVE`, `CANCELLED` or `EXPIRED` (any case), otherwise `400`; `q` matches the student's name or email.
- Converting an S_STUDENT to a C_STUDENT clears `trialEndsAt`/`paidUntil` and ends every subscription.

### 14.3 `POST /billing/webhooks/{gateway}` — public, signed
Called only by the gateway. The adapter verifies the signature (`401` if it fails). If there's no adapter for `{gateway}` → `404`. A body over 64 KB is `400`. If the adapter can't check the payment right now → `503`, so the gateway delivers again. Each event is processed once per `(gateway, eventId)`, and a duplicate gets `200` with no effect. A success naming an unknown payment gets `404` and is not recorded, so the gateway's retry can apply it; a success after a failure still activates the payment. A success with the wrong amount activates nothing: the payment becomes `FAILED` and is flagged for review. No payment details are logged or stored beyond ids, amounts and statuses.

**PhonePe (P8b):** the `Authorization` header is `SHA256(username:password)`, identical on every delivery, so a webhook only triggers a lookup: the outcome comes from the order status API. A job also asks about `PENDING` payments every 5 minutes, using the same event ids; any over 72 hours old become `FAILED` and are flagged `TIMED_OUT` for review. A completed refund flags the payment `REFUNDED` and leaves access alone. Any other authentic delivery gets `200` and is ignored.

### 14.4 SUPERADMIN

| Method & path | Body | Success |
|---|---|---|
| `GET /superadmin/billing/plans` | — | `200 [BillingPlan + active]`, all plans |
| `PUT /superadmin/billing/plans/{code}` | `{ "name", "pricePaise", "active", "autoRenewAvailable" }` | `200`; activating needs `pricePaise > 0` (`400`) |
| `GET /superadmin/billing/subscriptions?q=&status=&page=&size=` | — | `200 PagedResponse<{ user: { id, fullName, email }, subscription }>` |
| `GET /superadmin/billing/payments?q=&status=&needsReview=&page=&size=` | — | `200 PagedResponse<{ user: { id, fullName, email } or null, payment: Payment, gateway, gatewayOrderId, reviewReason, reviewResolvedAt }>`; `status` is `PENDING`, `PAID` or `FAILED` (any case), else `400`; `needsReview=true` lists flagged, unresolved payments; `user` is `null` once removed; `q` matches name or email and leaves those out |
| `POST /superadmin/billing/payments/{id}/resolve` | — | `200` the same row with `reviewResolvedAt` set; idempotent; a payment with no flag is `400`, unknown `404` |
| `POST /superadmin/billing/subscriptions/{id}/revoke` | — | `200 Subscription` (`CANCELLED`, access recalculated; for `AUTO_RENEW` it's also cancelled at the gateway) |

`reviewReason`: `AMOUNT_MISMATCH` (nothing activated), `PAYER_NOT_ELIGIBLE` (converted or removed; refund by hand), `REFUNDED` (decide whether to revoke), `TIMED_OUT` (still `PENDING` after 72 hours and failed without the gateway's answer; check the gateway and refund if money was taken). Clients show an unknown reason by its name, since more may be added.

Audit: `BILLING_PLAN_UPDATED`, `BILLING_REVOKED`, `PAYMENT_SUCCEEDED`, `PAYMENT_REVIEW_FLAGGED`, `PAYMENT_REVIEW_RESOLVED`, `SUBSCRIPTION_CANCELLED`.

---

## 15. Removed endpoints

| Endpoint | Removed by |
|---|---|
| `/practice/**` (question banks, attempts, responses, submit, result) | Phase 0, V15 (done) |
| `/admin/practice/**` | Phase 0 (done) |
| `/subscriptions/**` (plans, me, checkout, verify, cancel, webhook) | V13 (done); replaced by `/billing/**` in P8a (§14) |
| `PUT /admin/caselaws/{id}/free-flag`, `PUT /admin/sections/{id}/free-flag` | V13 (done) |
| `/admin/caselaws/{id}/summary` | V11 (done) |
| `/users/me/practice-stats`, `/users/me/bare-act-progress`, `/users/me/continue-learning`, `/users/me/learning-activity`, `/users/me/sections/{id}/progress`, `GET /search` (old Home contract) | Not in TDD v2. Never built; the frontend flags stay off |

The `isFree` field and the `PRO_REQUIRED` error no longer exist anywhere.

---

## 16. Open items

| # | Item | Proposed default |
|---|---|---|
| O1 | Initial C_ADMIN password: SUPERADMIN-typed temporary password vs. a server-generated one shown once | Typed temporary password (§6.2) |
| O2 | `COLLEGE_INACTIVE` after a correct password vs. a generic 401 | Explicit 403 after a correct password (more helpful, no enumeration) |
| O3 | Refund the quota for a `FAILED` solo generation | Yes |
| O4 | Upload limits (`maxFileMb`, `maxPages`) | **Decided 2026-10-15:** 5 MB, 10 pages (§0.6) |
| O5 | Professor removed mid-grading: should SUPERADMIN/C_ADMIN be able to reassign? (A1) | Not in v1 |
| O6 | Page `size` max | 100 everywhere (grids included) |
| O7 | Should student results include the AI's word estimate (it's useful feedback on the word limit)? | No: §7.8 forbids every AI field for students |

---

## Changelog

| Date | Change |
|---|---|
| 2026-10-13 | First version. LIVE sections documented from `feature/epic1`; P0–P7 proposed from TDD v2 |
| 2026-10-13 | P0 implemented: per-row bulk import (§5.5) live; practice endpoints, `BULK_IMPORT_REJECTED` and `FOLLOWUP_LIMIT_REACHED` removed; `page`/`size` validated (§0.4) |
| 2026-10-13 | P1 implemented: five roles, both login modes, `role`/`mustChangePassword` in auth responses, change-password and its gate, extended `/users/me`, colleges and C_ADMIN accounts (§6), audit log (§7), content admin re-scoped to SUPERADMIN. The P1 ADDED items (`GET /admin/acts/{id}`, `GET /admin/sections/{id}`, `GET /superadmin/colleges/{id}`, `COLLEGE_CODE_ALREADY_EXISTS`) are live but still need sign-off. `RATE_LIMITED` moved to P8 to match Plan 8.3. O1 and O2 implemented with their proposed defaults |
| 2026-10-14 | P2 implemented: §8 is LIVE. The P2 ADDED items (`GET /college/users/{id}`, `GET /college/subjects/{id}`, `LOGIN_ID_ALREADY_EXISTS`, `SUBJECT_CODE_ALREADY_EXISTS`) were signed off. Import templates approved and their parsing rules written down (§8.2). `BulkImportResult.summary` gained `converted` for every import (§5.5 too, always `0` there). Subject codes are stored upper-case; `description` ≤ 2,000 |
| 2026-10-15 | P3 implemented: §9 is LIVE. Upload limits decided (5 MB, 10 pages; O4) and the §0.6 checks written down; downloads expose `Content-Disposition`. `ASSESSMENT_NOT_EDITABLE`, `ASSESSMENT_CLOSED`, `ANSWER_LOCKED`, `INVALID_FILE` are live. SUPERADMIN read-only views (§9.6) dropped: A9 changed, SUPERADMIN has no access to college assessments or answers. `assessmentCount` (§8.4) is live and counts every status. Clarified: the grid's `status` accepts `CellStatus` only until P4, removing an assessment discards its unsubmitted answers, uploads and submits on a removed assessment are `404`, and the multipart ceiling is 10 MB |
| 2026-10-18 | P4 implemented: §10 is LIVE; `INVALID_MARKS` and `GRADE_PUBLISHED` are live. The §9 grading placeholders are filled in (counts, grid `gradeStatus`/`finalMarks`, the grid's `GradeStatus` filter, `RESULTS_AVAILABLE`, `resultPublished`, `progress.resultsPublished`). Clarified: grading answers of a removed assessment is `409 ASSESSMENT_NOT_EDITABLE` (reading still works); an approve body replaces both fields; navigation doesn't wrap; `publishedMaxMarks` counts only published questions; the `history[].actor` and `gradedBy` shapes |
| 2026-10-19 | P5a proposed: AI legal tutor (§11a) with conversations, quota, citations, SUPERADMIN index runs and daily spend, and the internal AI service API; error codes `AI_UNAVAILABLE`, `INDEX_RUN_IN_PROGRESS`; `QUOTA_EXCEEDED` also used by the tutor. P5 (§11) is on hold. Backend implemented on `feature/phase5a` against a mocked AI service; the AI service and webui follow |
| 2026-10-25 | Proposed (TDD §7.11–7.15): Vocab & Maxims §11b (P5b), subject notes §11c (P5c, multipart ceiling 21 MB, DOCX/PPTX), C_ADMIN analytics §12a (P6a; §12 rankings move to P6a-2), trial & billing §14 (P8a; `/users/me.access`, `PLAN_REQUIRED` re-scoped, `PAYMENTS_UNAVAILABLE`, `PLAN_NOT_AVAILABLE`), `SNAPSHOT_RUNNING`. §13 solo plans superseded by billing |
| 2026-10-25 | P5b implemented: §11b is LIVE as proposed |
| 2026-10-25 | P5c implemented: §11c is LIVE; the multipart ceiling is 21 MB. Clarified: the declared content type must match the file, the full list of `INVALID_FILE` messages, no page limit for notes, upload field errors, `404` for an unmapped `subjectId` filter (professor) and an empty page for another college's (student), metadata edits aren't audited; `SUBJECT_IN_USE` and §8.4 count notes |
| 2026-10-26 | P6a proposal changed (TDD §15): no nightly snapshot and no `POST /superadmin/analytics/snapshots`; the C_ADMIN syncs their college with `GET/POST /college/analytics/sync` (§12a.5–12a.6, 15-minute cooldown). `asOf` is now a timestamp. `SNAPSHOT_RUNNING` replaced by `SYNC_IN_PROGRESS` (409) and `SYNC_COOLDOWN` (429). SUPERADMIN and C_PROFESSOR have no analytics access |
| 2026-10-28 | P5d implemented: §11d library notes is LIVE (SUPERADMIN uploads, S_STUDENTs read; migration V23). Clarified: `category` matches case-insensitively and a new category reuses the spelling of an existing one |
| 2026-10-28 | P8a implemented: §14 is LIVE (migration V24); gateway decided as PhonePe (adapter P8b, checkout still `503`). Library notes are gated by `PLAN_REQUIRED`. Clarified: see "As built" in §14 |
| 2026-11-02 | P8b: PhonePe adapter for one-time passes (§14.3), migration V25. Added `GET /billing/payments/{id}`, `GET /superadmin/billing/payments`, `POST /superadmin/billing/payments/{id}/resolve`. `RATE_LIMITED` is live on checkout. The client polls the payment, not `access.status`. Minimum price 100 paise; grants within 10 years; `autoRenewAvailable` reflects the gateway. Corrected the order of checkout's checks |
| 2026-11-02 | Solo practice (§13) deferred, out of scope. `POST /superadmin/billing/users/{userId}/grants` removed: students buy their plans. A pass bought during the trial starts when the trial ends, and `GET /billing/me` then shows it as `subscription` |
| 2026-12-09 | §14.4: `reviewReason` `TIMED_OUT` (migration V26) for payments the reconcile job fails after 72 hours, so a deducted amount is refunded under the owner's rule of 2026-11-02 |
| 2026-12-09 | Library notes (§11d) are free for S_STUDENTs: `/library-notes/**` is no longer gated (§14.1, error catalogue). Resolves the §11d.2 vs §14.1 conflict |
