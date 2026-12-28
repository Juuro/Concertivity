# Tasks: Enforce Bans on Existing Sessions and API Changes

**Input**: Design documents in `specs/014-enforce-user-bans/` (spec.md, plan.md, research.md, data-model.md, contracts/api-bans.md, quickstart.md)

**Tests**: Required (spec SC-006, constitution VII). Write them first and see them fail.

**Organization**: One phase per user story. US4 (billing) comes last, although it is P2, so that phases 1 to 6 can ship as their own pull request.

## Rules for every route task

- Replace the session read and the 401 check with `const auth = await requireActiveSession(await headers())` and `if (!auth.ok) return auth.response`. Then use `auth.session`. Pick another local name where `auth` is already imported, and remove that import if it is no longer used.
- Check order: IP rate limit or feature flag where it already comes first, then session and ban, role, user rate limit, validation, work.
- Do not change role checks, rate limits, validation, success responses or existing error texts.
- In files that also have a read-only `GET`, leave that `GET` alone (exception: band enrichment).

## Rules for every route test task

- Vitest, `// @vitest-environment node`. Mock `getSession` from `@/lib/auth` and `checkUserBan` from `@/lib/ban`. Tests that mock only `auth.api.getSession` have to change with their route.
- Banned case: session with `banned: false`, `checkUserBan` returns `{ banned: true, reason: "secret reason" }`. Assert 403, `{ "error": "Your account has been suspended" }`, no reason in the body, and no Prisma or lib write.
- Send invalid input in at least one banned case per file and expect 403, not 400.

## Implementation notes

- The banned cases for all user routes (T006 to T010, T029) are in one table test, `app/api/banned-callers.test.ts`, instead of one case per route file. Those for the band edit and orphan band routes (T022) are in `app/api/admin/auth.test.ts`.
- The expired ban case (T010) is covered by the tests of `checkUserBan` and by the manual run.
- The coverage limit applies to every file a test loads, so `UserManagement`, the concert migration route and the ban cleanup route got their own tests.
- Added after review: a hook refuses banned callers on Better Auth's admin routes (`src/lib/auth-ban-hook.ts`), and a second migration deletes the sessions of users who were banned before this change.
- T038: `CLAUDE.md` is updated. Open: the ADR status.
- T039: lint, coverage, build and quickstart steps 1 to 5 are done. Open: steps 6 and 7, which need a Paddle sandbox subscription.

## Phase 1: Setup

- [X] T001 Create branch `014-enforce-user-bans` from updated `main`, run `yarn lint` and `yarn test`, and note any failure that exists before changes; check in open pull requests #478 and #480 which files from `specs/014-enforce-user-bans/contracts/api-bans.md` they touch

## Phase 2: Foundational (blocks all stories)

- [X] T002 [P] Update `src/lib/__tests__/ban.test.ts`: lifting an expired ban calls `user.updateMany` with `where: { id, banned: true, banExpires: { lt: <now> } }` and `data: { banned: false, banReason: null, banExpires: null }`; a permanent or running ban is never lifted
- [X] T003 [P] Write failing tests in `src/lib/__tests__/active-session.test.ts` for each row of the helper table in `contracts/api-bans.md`, for both functions: no session, not banned, expired ban, active ban, stale session with `banned: false`, `checkUserBan` throwing (500 `{ "error": "Internal server error" }`, reported to Sentry); also a session whose `session.impersonatedBy` is a banned admin (403)
- [X] T004 Make the lifting of expired bans in `checkUserBan` in `src/lib/ban.ts` conditional, as tested in T002
- [X] T005 Implement `readActiveSession(headers)` and `requireActiveSession(headers)` in `src/lib/active-session.ts` with the types from `contracts/api-bans.md`; read the session with `getSession()` and the ban with `checkUserBan()`, for the user and, if set, for `impersonatedBy`

**Checkpoint**: T002 and T003 pass.

## Phase 3: User Story 1 - A banned user can no longer change anything (P1) 🎯 MVP

**Goal**: All user routes that change data refuse banned callers.

**Independent Test**: With an accepted session and an active ban, each route answers 403 and writes nothing; without a ban everything works as before.

### Tests

- [X] T006 [P] [US1] Add banned cases to `app/api/bands/route.test.ts` and `app/api/bands/[slug]/enrich/route.test.ts` (no `enrichBand` call)
- [X] T007 [P] [US1] Add banned cases for `POST /api/concerts` to `app/api/concerts/route.test.ts`, and create `app/api/concerts/[id]/route.test.ts` with banned cases for `PUT` and `DELETE`
- [X] T008 [P] [US1] Add banned cases to `app/api/concerts/ai-search/route.test.ts` and `app/api/concerts/from-setlist/route.test.ts` (no search and no import call)
- [X] T009 [P] [US1] Add banned cases to `app/api/paddle/checkout/route.test.ts` and `app/api/paddle/subscription/sync/route.test.ts` (no Paddle call)
- [X] T010 [P] [US1] Add banned cases to `app/api/user/profile/route.test.ts` and `app/api/user/account/route.test.ts` (user not deleted, no Paddle erasure); in the profile test also cover an expired ban (200) and an unreadable ban status (500, no write)
- [X] T040 [P] [US1] Create `app/(auth)/banned/page.test.tsx`: a banned user whose session is still accepted sees the page and is not redirected to sign-in (FR-013)

### Implementation

- [X] T011 [P] [US1] Use the helper in `POST` of `app/api/bands/route.ts` and `GET` of `app/api/bands/[slug]/enrich/route.ts`
- [X] T012 [P] [US1] Use the helper in `POST` of `app/api/concerts/route.ts` and in `PUT` and `DELETE` of `app/api/concerts/[id]/route.ts`
- [X] T013 [P] [US1] Use the helper in `app/api/concerts/ai-search/route.ts` and `app/api/concerts/from-setlist/route.ts`, before the feature flag check
- [X] T014 [P] [US1] Use the helper in `app/api/paddle/checkout/route.ts` and `app/api/paddle/subscription/sync/route.ts`, after the paywall flag check
- [X] T015 [P] [US1] Use the helper in `app/api/user/profile/route.ts` and `app/api/user/account/route.ts`
- [X] T016 [US1] Adapt the session mocks in the shared tests `app/api/rate-limited-handlers.test.ts` and `app/api/rate-limit-rollout.test.ts` where the changed routes need it, without weakening their assertions

**Checkpoint**: Story 1 works on its own.

## Phase 4: User Story 2 - Banning signs the user out everywhere (P1)

**Goal**: Ban, ended sessions and activity record apply together or not at all.

**Independent Test**: Ban a user with two sessions; both rows are gone and other users' rows remain.

- [X] T017 [P] [US2] Extend `app/api/admin/users/[id]/ban/route.test.ts`: `session.deleteMany` is called with exactly `{ where: { userId: "u2" } }` on the transaction client; a failing step answers 500; unreadable body, invalid expiry, unknown user, active ban, self-ban and non-admin delete no sessions; a user with an expired ban can be banned again (200)
- [X] T018 [US2] Add `@@index([userId])` to `model Session` in `prisma/schema.prisma` and create the migration `prisma/migrations/<timestamp>_add_session_user_id_index/migration.sql` with `yarn db:migrate --name add_session_user_id_index` against the local database only
- [X] T019 [US2] Add `banUser({ adminId, user, reason, expiresAt })` to `src/lib/ban.ts`: move the transaction from the ban route there and add `tx.session.deleteMany({ where: { userId } })`
- [X] T020 [US2] Use `banUser()` in `POST` of `app/api/admin/users/[id]/ban/route.ts`; select `banExpires` too and refuse as already banned only when `isBanActive(user)` is true

**Checkpoint**: Stories 1 and 2 work.

## Phase 5: User Story 3 - A banned admin loses admin powers at once (P2)

**Goal**: All admin routes that change data refuse a banned admin.

**Independent Test**: With an accepted admin session and an active ban, each admin change answers 403, including lifting the own ban.

### Tests

- [X] T021 [US3] Add a table of all changing admin handlers from `contracts/api-bans.md` to `app/api/admin/auth.test.ts`: banned admin gets 403 with the suspension message and the database is not touched; existing 401 and 403 cases stay, including 401 for a non-admin on the cleanup route
- [X] T022 [P] [US3] Add banned admin cases to `app/api/bands/[slug]/route.test.ts` and `app/api/bands/orphans/route.test.ts`

### Implementation

- [X] T023 [P] [US3] Use the helper in `app/api/admin/bands/[id]/route.ts`, `app/api/admin/bands/[id]/enrich/route.ts`, `app/api/admin/bands/bulk-enrich/route.ts` and `app/api/admin/bands/merge/route.ts`
- [X] T024 [P] [US3] Use the helper in `app/api/admin/concerts/[id]/geocode/route.ts`, `app/api/admin/concerts/bulk-geocode/route.ts` and `app/api/admin/migrate-shared-concerts/route.ts`
- [X] T025 [P] [US3] Use the helper in `PATCH` of `app/api/admin/feedback/[id]/route.ts`, in `app/api/admin/feedback/[id]/github/route.ts` and in `app/api/admin/feedback/[id]/github/sync/route.ts`
- [X] T026 [P] [US3] Use the helper in `DELETE` of `app/api/admin/festivals/orphans/route.ts` and `DELETE` of `app/api/bands/orphans/route.ts`, and in `PUT` of `app/api/bands/[slug]/route.ts`
- [X] T027 [US3] Use the helper in `POST` and `DELETE` of `app/api/admin/users/[id]/ban/route.ts`, in `app/api/admin/users/[id]/resend-verification/route.ts` and in `app/api/admin/users/cleanup-expired-bans/route.ts` (keeps 401 for non-admins)
- [X] T028 [US3] Adapt the mocks in the remaining tests under `app/api/admin/` (`handlers.test.ts`, `path-values.test.ts`, `list-paging.test.ts` and the route tests beside the changed files) and, for the band and orphan routes changed in T026, in `app/api/rate-limited-handlers.test.ts` and `app/api/rate-limit-rollout.test.ts`, without weakening their assertions

**Checkpoint**: Stories 1 to 3 work.

## Phase 6: User Story 5 - Feedback stays open to anonymous visitors (P3)

**Goal**: Anonymous feedback works; a recognised banned user is refused.

**Independent Test**: Send feedback anonymously, signed in and banned.

- [X] T029 [US5] Extend `app/api/feedback/route.test.ts`: anonymous saves with `userId: null`; signed-in saves with the user id; banned gets 403 and nothing is saved, also with an invalid body; unreadable ban status gives 500 and saves nothing
- [X] T030 [US5] Use `readActiveSession(request.headers)` in `app/api/feedback/route.ts`, after the rate limit and before the body is read
- [X] T031 [US5] Write the guard test `app/api/ban-check-coverage.test.ts`: read every `app/api/**/route.ts`; each exported `POST`, `PUT`, `PATCH` and `DELETE` handler, and `GET` in `app/api/bands/[slug]/enrich/route.ts`, must call `requireActiveSession(` or `readActiveSession(` inside its own body; exceptions are only `auth/[...all]`, `paddle/webhook` and `dev/login`; `readActiveSession(` is allowed only in `feedback`; the test fails if it finds no handlers

**Checkpoint**: Issue #383 is fully covered. Run T038 and T039 here if this ships as the first pull request.

## Phase 7: User Story 4 - A banned user is not charged while locked out (P2)

**Goal**: A ban cancels the subscription if it would charge the user during the ban. A Paddle failure never undoes the ban.

**Independent Test**: Ban users with different subscriptions and ban lengths, and check which subscriptions are set to end in the Paddle sandbox.

### Tests

- [X] T032 [P] [US4] Write failing tests in `src/lib/paddle/ban.test.ts` with a mocked `@/lib/paddle/client`, one per cell of the subscription table in `data-model.md`: no row, `CANCELED`, `LIFETIME` or no Paddle id (no Paddle call); already cancelled or scheduled to cancel at Paddle; temporary ban with the next charge after, before, exactly at the ban's end, and unknown; permanent ban for active and trialing (`next_billing_period`); past due with a permanent ban, with a temporary ban and with a cancellation already scheduled (`immediately`); paused with a permanent ban and with a resume before the ban's end (`immediately`), paused without a resume or with a later one under a temporary ban (`not_needed`); a failing read of the local subscription gives `failed` and does not throw; first attempt fails and second works; cancellation applied but reply lost counts as `scheduled`; two failures give `failed`; no answer within 8 seconds gives `failed` (fake timers)
- [X] T033 [P] [US4] Extend `app/api/admin/users/[id]/ban/route.test.ts`: the response holds `subscriptionCancellation`; `failed` still answers 200, reports to Sentry and writes the activity `user_ban_subscription_cancel_failed`; a failing activity write still answers 200; a refused ban or failed transaction never calls the cancellation; unbanning never calls Paddle
- [X] T034 [P] [US4] Write failing tests in `app/(protected)/admin/components/__tests__/UserManagement.test.tsx`: `failed` shows the error toast from `contracts/api-bans.md` with `duration: 0` next to the success toast; `scheduled` and `not_needed` show only the success toast

### Implementation

- [X] T035 [US4] Implement `cancelSubscriptionForBan(userId, banExpires)` in `src/lib/paddle/ban.ts`, returning `{ outcome: "not_needed" | "scheduled" | "failed", paddleSubscriptionId: string | null }` and never throwing: follow the steps in research.md ("Cancelling the subscription", "Paddle failure"), with at most 1.5 seconds for the local read, two attempts of at most 3 seconds that each re-read the subscription, and a pause of 500 ms (8 seconds in total), built with `rejectAfterMs`; report failures to Sentry without personal data
- [X] T036 [US4] Call it in `POST` of `app/api/admin/users/[id]/ban/route.ts` after `banUser()` has committed; on `failed` write the activity record (target type `user`, details `userName` and `paddleSubscriptionId`) in its own try/catch; add the outcome as `subscriptionCancellation` to the response
- [X] T037 [P] [US4] Show the error toast in `handleBan` in `app/(protected)/admin/components/UserManagement.tsx` and add the label `user_ban_subscription_cancel_failed: "Couldn't cancel subscription of banned user"` in `app/(protected)/admin/components/ActivityLog.tsx`; reuse the existing toast, no new styles

**Checkpoint**: All stories work.

## Phase 8: Polish

- [ ] T038 [P] Update the first security guardrail in `CLAUDE.md`: changing API routes get their session from `requireActiveSession()` (or `readActiveSession()` if anonymous callers are allowed), which also checks bans; set `docs/adr/0007-ban-check-on-changing-api-routes.md` to Accepted once the maintainer agrees
- [ ] T039 Run `yarn lint`, `yarn test:coverage` and `yarn build`, then the manual checks in `specs/014-enforce-user-bans/quickstart.md` (steps 1 to 5 for the first pull request, 6 and 7 with US4)

## Dependencies

- Phase 2 blocks everything except T017 to T019, which only touch the ban transaction and the index.
- US1, US3 and US5 depend only on Phase 2 and are independent of each other.
- US2 is independent of US1. T020 and T027 edit the same file: do T020 first.
- T031 needs US1, US3 and US5.
- US4 needs T019 and T020. T036 needs T035. T037 needs only the contract.

## Parallel examples

- **Phase 2**: T002 and T003, then T004 and T005.
- **US1**: T006 to T010 and T040 together, then T011 to T015 together, then T016.
- **US2**: T017 and T018 together, then T019, T020.
- **US3**: T021 and T022 together, then T023 to T026 together, then T027, T028.
- **US4**: T032, T033 and T034 together, then T035 and T037, then T036.

## Implementation strategy

1. **MVP**: Phases 1 to 3. Banned users can no longer change data through user routes.
2. **First pull request** (closes #383): Phases 1 to 6 plus T038 and T039.
3. **Second pull request**: Phase 7 plus T039 again.
