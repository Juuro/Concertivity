---
description: "Task list for attendee-only read access to a single concert"
---

# Tasks: Attendee-Only Read Access to a Single Concert

**Input**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/get-concert.md](./contracts/get-concert.md), [quickstart.md](./quickstart.md)

**Note**: Written after implementation (commit `5b5c89d`). A checked task was done and verified; an unchecked one was not.

**Tests**: Required (FR-009, constitution principle VII). Written first and seen to fail.

No setup phase: existing project, no new dependency, no schema change.

## Phase 1: Foundational

Blocks US1 and US2.

- [x] T001 Write a failing test in `src/lib/__tests__/concerts/read.test.ts`: the lookup is one query with `where: { id, attendees: { some: { userId } } }` and includes only that user's attendance
- [x] T002 [P] Pass a `userId` to `getConcertById` in `src/lib/__tests__/concerts/query-functions.test.ts`
- [x] T003 In `src/lib/concerts/read.ts`, make `userId` required in `getConcertById`, remove the anonymous branch and filter by attendance; do not use the deprecated `Concert.userId`

## Phase 2: User Story 1 - Non-attendees see nothing (P1) 🎯 MVP

**Goal**: No concert data without attendance.

**Independent Test**: Without a session the request answers `401`; a non-attendee and an unknown id get the same `404`.

- [x] T004 [US1] Write failing tests in `app/api/rate-limited-handlers.test.ts`: no session gives `401 {"error":"Unauthorized"}` with no lookup; no concert gives `404 {"error":"Concert not found"}`
- [x] T005 [US1] In `GET` of `app/api/concerts/[id]/route.ts`, answer `401` before reading anything when there is no session

## Phase 3: User Story 2 - Attendees read as before (P1)

**Goal**: Same payload for attendees, with only their own cost and notes.

**Independent Test**: An attendee gets `200` with their own `attendance`.

- [x] T006 [US2] Write a test in `app/api/rate-limited-handlers.test.ts`: attendee gets `200` with the concert, looked up with their own user id
- [x] T007 [US2] In `GET` of `app/api/concerts/[id]/route.ts`, pass `session.user.id` to `getConcertById` and return the concert unchanged

## Phase 4: User Story 3 - Reads are limited (P2)

**Goal**: Per-user limit on the read. Depends on T005 (the limit needs the session).

**Independent Test**: Over the limit answers `429` with no lookup; `401` counts nothing.

- [x] T008 [US3] Add a failing `GET concerts/[id]` case (group `mutation`, by user) in `app/api/rate-limit-rollout.test.ts`
- [x] T009 [US3] In `GET` of `app/api/concerts/[id]/route.ts`, call `enforceRateLimit(request, { group: "mutation", userId })` after the session check and before the lookup

## Phase 5: Polish

- [x] T010 [P] Add `GET` to the route table in `specs/009-rate-limit-rollout/contracts/rate-limits.md`
- [x] T011 [P] Add `GET` to the group table in `specs/009-rate-limit-rollout/spec.md`
- [x] T012 Run the `test`, `lint` and `build` scripts of `package.json` with `yarn`
- [x] T013 Request a concert without cookies from the running dev server and confirm `401`, per `specs/011-concert-read-access/quickstart.md`
- [x] T014 Signed in through dev login, confirm `200` for an attended concert and `404` for another id, per `specs/011-concert-read-access/quickstart.md` (the other id was an unknown one: the local database has no concert the dev user did not attend)

## Dependencies

T001 → T003. Then US1 → US2 and US3 (all three edit the same `GET` handler, so do them one at a time). Polish last.

## Parallel Opportunities

- T001 and T002 (different test files)
- T004 and T008 (different test files)
- T010 and T011

Within US1: none (test before code). Within US2 and US3: none, for the same reason.

## Implementation Strategy

MVP is Phase 1 plus US1: it closes the exposure. US2 guards against regression, US3 adds abuse protection. All three shipped in one commit.

## Phase 6: Convergence

- [x] T015 CRITICAL: Validate the `id` route parameter with a Zod schema in `GET` of `app/api/concerts/[id]/route.ts` (non-empty, bounded length; an invalid value answers the same `404 {"error":"Concert not found"}` without a lookup; `401` and the limit check stay first), with a test in `app/api/rate-limited-handlers.test.ts` written first, per Constitution I (contradicts)
