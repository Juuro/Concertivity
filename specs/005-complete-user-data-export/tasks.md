---

description: "Task list for complete user data export"
---

# Tasks: Complete User Data Export

**Input**: Design documents from `/specs/005-complete-user-data-export/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/export-json.md
**Tests**: Included. Spec FR-010 and the constitution require Vitest coverage; Prisma, auth and Paddle are mocked, never live.
**Organization**: By user story. Paths are repo-root relative. Use `yarn` only. All stories edit `app/api/user/export/route.ts` and `route.test.ts`, so story phases run sequentially, not in parallel.

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [X] T001 Confirm the dev DB is reachable and `yarn prisma generate` succeeds (needed before the migration and typed `appFeedback` queries). No file change.

## Phase 2: Foundational (blocks all stories)

**Purpose**: index for the new per-user feedback lookup, and a test harness that locks in current behaviour before changing the route.

- [X] T002 Add `@@index([userId])` to `model AppFeedback` in `prisma/schema.prisma` (next to the existing `@@index` lines, before `@@map("app_feedback")`).
- [X] T003 Generate the migration with `yarn prisma migrate dev --name add_app_feedback_user_id_index`; verify `prisma/migrations/<timestamp>_add_app_feedback_user_id_index/migration.sql` contains only a single `CREATE INDEX` on `app_feedback("userId")` (additive, no data change). The generated SQL is authoritative for the index and column names; `data-model.md` is illustrative. Do not hand-edit applied migrations.
- [X] T004 Create `app/api/user/export/route.test.ts` (`// @vitest-environment node`, pattern of `app/api/paddle/checkout/route.test.ts`). Mock `@sentry/nextjs`, `next/headers` (`headers` → `new Headers()`), `@/lib/auth` (`auth.api.getSession`), `@/lib/paddle/gdpr` (`getSubscriptionExportData`), and `@/lib/prisma` with a local object of `vi.fn()` for `user.findUnique`, `userConcert.findMany`, `band.findMany`, `paddleWebhookEvent.findMany`, `appFeedback.findMany`. Add helpers `get(format?)` building `new NextRequest("http://localhost/api/user/export?format=...")` and a `seed()` returning a baseline user row, one concert row, and empty feedback. `beforeEach`: `vi.resetAllMocks()` and set defaults. No test cases yet beyond a smoke import of `GET`.
- [X] T005 Add baseline tests in `app/api/user/export/route.test.ts` that pass against the current route: 401 `{ error: "Unauthorized" }` when `getSession` resolves `null` (and no prisma call made); 400 with `{ error: "Invalid format. Use json or csv." }` for `format=xml`; 404 when `user.findUnique` resolves `null`; CSV (`format=csv`) returns `text/csv`, header row equals the 12 columns the current route emits (`Date, Venue, City, Latitude, Longitude, Is Festival, Festival Name, Headliners, Supporting Acts, Cost, Currency, Notes`, each double-quoted; copy the exact string from a first run against the unmodified route and pin it), one data row, and does not contain the word `feedback`; also assert `userConcert.findMany` was called with `where: { userId: "<session user id>" }` (FR-006 scope check for the existing concerts query).

**Checkpoint**: migration ready, baseline green (`yarn vitest run app/api/user/export/route.test.ts`).

## Phase 3: User Story 1 - Export includes my submitted feedback (P1) 🎯 MVP

**Goal**: JSON export lists the caller's own feedback, user-visible fields only.
**Independent Test**: user with 3 feedback rows (one triaged) exports JSON; 3 entries, no triage keys; another user's row absent.

- [X] T006 [US1] Write failing tests in `app/api/user/export/route.test.ts`: (a) `format=json` body has `feedback` array with entries having exactly the keys `id, category, message, createdAt, pagePath, userAgent` (`createdAt` ISO string); (b) the `appFeedback.findMany` mock is called with `where: { userId: "<session user id>" }`, `orderBy: { createdAt: "desc" }`, and a `select` whose keys are exactly those six and none of `internalNotes, ownerUserId, triageStatus, priority, tags, githubIssueNumber, githubIssueUrl, githubProjectItemId, githubIssueState, githubSyncedAt, triagedAt, closedAt, updatedAt`; (c) mock returns a row carrying extra triage fields (`internalNotes`, `ownerUserId`, `triageStatus`, `priority`, `tags`, `githubIssueUrl`); assert the serialised body contains none of those key names, proving the route maps fields explicitly; (d) no feedback → `feedback: []`; (e) two-user case: `appFeedback.findMany` implemented as a fake filtering a shared array by `args.where.userId`, session user A, assert B's message never appears in the body; (f) CSV request does not call `appFeedback.findMany`; (g) a message containing double quotes, a newline and non-ASCII characters (e.g. `He said "hi"\nÜber 🎸`) round-trips unchanged through `JSON.parse` of the body.
- [X] T007 [US1] In `app/api/user/export/route.ts`, keep the shared `exportData` object free of feedback so CSV is unaffected. In the JSON return path only (after the `format === "csv"` early return), run `prisma.appFeedback.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true, category: true, message: true, createdAt: true, pagePath: true, userAgent: true } })` and serialise `{ ...exportData, feedback: rows.map(r => ({ id: r.id, category: r.category, message: r.message, createdAt: r.createdAt.toISOString(), pagePath: r.pagePath, userAgent: r.userAgent })) }`. Key order in the output is not significant (contract lists `feedback` before `concerts` for readability only).
- [X] T008 [US1] Run `yarn vitest run app/api/user/export/route.test.ts` until T006 passes.

**Checkpoint**: US1 deliverable on its own (MVP).

## Phase 4: User Story 2 - Export includes all profile settings and status (P2)

**Goal**: profile block has `emailVerified`, `includeUserIdInErrorReports`, `role`, `lifetimeInvited`.
**Independent Test**: user with non-default values exports; all four appear with correct values.

- [X] T009 [US2] Write failing test in `app/api/user/export/route.test.ts`: seeded user with `emailVerified: true`, `includeUserIdInErrorReports: false`, `role: "admin"`, `lifetimeInvited: true` → JSON `user` contains those four values; also assert the `user.findUnique` call has `where: { id: <session user id> }` and a `select` including the four keys and still excluding `banned, banReason, banExpires, image`; also assert the JSON body has no `accounts` or `sessions` key and no `password`/`token` substring (FR-012).
- [X] T010 [US2] In `app/api/user/export/route.ts` extend the `user.findUnique` `select` with `emailVerified: true, includeUserIdInErrorReports: true, role: true, lifetimeInvited: true`.
- [X] T011 [US2] Run `yarn vitest run app/api/user/export/route.test.ts` until T009 passes.

## Phase 5: User Story 3 - Clearer, tidier export structure (P3)

**Goal**: billing events key renamed, duplicate not-found check removed.
**Independent Test**: export with webhook events shows `recentBillingEvents`, no `paddleWebhookSample`; missing user yields one 404.

- [X] T012 [US3] Write failing tests in `app/api/user/export/route.test.ts`: user with `paddleCustomerId` and one `paddleWebhookEvent.findMany` row → JSON has `recentBillingEvents` with `id, eventType, createdAt` ISO and redacted `payload`, and the body string does not contain `paddleWebhookSample`; `paddleWebhookEvent.findMany` called with `where: { customerId: <that id> }`, `take: 10`; user without `paddleCustomerId` → `recentBillingEvents: []` and no webhook query.
- [X] T013 [US3] In `app/api/user/export/route.ts` rename `paddleWebhookSample` to `recentBillingEvents` (variable and JSON key; inner mapping and `redactWebhookPayload` unchanged) and delete the second, duplicated `if (!user) { return ...404 }` block.
- [X] T014 [US3] Update the JSDoc above `exportData` in `app/api/user/export/route.ts`: list `exportedAt`, `user` (incl. new status fields), `subscription`, `recentBillingEvents`, `feedback`, `concerts`; state exclusions as "triage fields on feedback (`internalNotes`, `ownerUserId`, status, priority, tags, GitHub link data), Account/Session rows, admin activity logs".
- [X] T015 [US3] Run `yarn vitest run app/api/user/export/route.test.ts` until T012 passes.

## Phase 6: Polish & Cross-Cutting

- [X] T016 Add one sentence to the Art. 15 "Right of access" bullet in `app/privacy/page.tsx` (~line 351): the settings export includes your profile, concert history, subscription and billing events, and the feedback you submitted. Keep existing text style; no other wording changed (research R5). Verify the sentence lists exactly the top-level JSON blocks (`user`, `subscription`, `recentBillingEvents`, `feedback`, `concerts`) per `contracts/export-json.md`, no more and no fewer (FR-011, SC-004).
- [X] T017 [P] Run `yarn tsc --noEmit` and `yarn lint`; fix findings in the touched files only.
- [X] T018 [P] Run `yarn vitest run` for the full suite; confirm no other test references `paddleWebhookSample` (`grep -rn paddleWebhookSample app src`; expected zero hits).
- [X] T019 (steps 1–2 skipped: no feedback seeded; JSON/CSV/400/profile checked live via dev login) Walk through `specs/005-complete-user-data-export/quickstart.md` manual steps 1–5 against the running dev server (check for an existing one first; do not start a duplicate).
- [X] T020 In the PR description record per-field reasoning from `research.md` R1/R2 (why `role`/`lifetimeInvited` are included; `internalNotes` exclusion as accepted position; `banned*`/`image` follow-ups) and the breaking JSON key rename.

## Dependencies & Order

- Phase 1 → Phase 2 → US1 → US2 → US3 → Polish. Stories share two files, so run them in order.
- T002 → T003. T004 → T005 → T006/T009/T012. T006 → T007 → T008, T009 → T010 → T011, T012 → T013 → T014 → T015.
- T017 and T018 parallel after T015. T016 independent of code, can run any time after Phase 2.

## Implementation Strategy

- **MVP**: Phases 1–3 (index + feedback in JSON). Ships the main Art. 15 gap alone.
- Then US2 (4 fields), then US3 (rename + cleanup), then polish.
- Deploy order: migration first (additive), then code.

## Phase 7: Convergence

- [X] T021 Review the extra clause "Internal triage notes that admins add to feedback are not part of the export." in the Art. 15 bullet of `app/privacy/page.tsx`: it is a legal statement beyond what T016/FR-011 asked for (the profile, concert, subscription, billing and feedback list only). Either record it as an intended decision in `spec.md` assumptions via a spec update, or remove the clause so the sentence lists only what the export contains, per FR-011/SC-004 (unrequested)
