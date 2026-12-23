---

description: "Task list for enforcing public profile privacy in GET /api/concerts (#379)"
---

# Tasks: Enforce Public Profile Privacy in Concert List API

**Input**: Design documents from `/specs/006-public-profile-privacy-api/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/get-api-concerts.md

**Tests**: Required. FR-009 mandates tests for both request methods (username and user ID).

**Organization**: Grouped by user story. Stories 1 and 2 are both P1 and share the foundational route rewrite.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1 (hidden location), US2 (hidden cost and private notes), US3 (non-public users stay invisible)

## Phase 1: Setup

- [X] T001 Confirm a clean baseline: run `yarn test app/api src/lib/__tests__/concerts` and note failures that predate this work. No code change.

---

## Phase 2: Foundational (blocks all user stories)

**Purpose**: One shared projection and one target-resolution path, so no request method can skip privacy handling (FR-007, FR-008).

- [X] T002 Create `src/lib/concerts/public-privacy.ts` exporting pure `applyPublicProfilePrivacy(items: TransformedConcert[], opts: { hideLocation: boolean; hideCost: boolean; now?: Date }): TransformedConcert[]`. It must not mutate its input. Rules per data-model.md: always set `attendance.notes = null`; when `hideCost`, set `attendance.cost = null` and top-level `cost = null`; when `hideLocation`, set `venue: null`, `city: { lat: 0, lon: 0 }`, `fields.geocoderAddressFields: { _normalized_city: "" }`, and blank `date` to `""` only when the date is in the future. Keep the existing hide-location output exactly as `app/api/concerts/route.ts` produces it today.
- [X] T003 Add a Zod schema in `app/api/concerts/route.ts`: `username` and `userId` optional, trimmed, non-empty string, max length 100; `limit` integer clamped to 1–100 with default 20 (non-numeric falls back to 20). On failure for `username`/`userId` return `400 {"error":"Invalid parameters"}`. Replace the existing `parseInt(searchParams.get("limit") || "20", 10)`.
- [X] T004 Rewrite target resolution in `GET` in `app/api/concerts/route.ts`. Resolve exactly one target with precedence `userOnly` > `username` > `userId`; ignore lower-precedence params.
  - `userOnly`: require session (401 `{"error":"Unauthorized"}` otherwise); the viewer is the owner.
  - `username`/`userId`: look up the user by `username` or `id`, selecting `id`, `isPublic`, `hideLocationPublic`, `hideCostPublic`. Read the session with the `getSession(await headers())` helper from `@/lib/auth` (it returns `null` on lookup failure, so a transient failure treats the viewer as anonymous instead of returning 500). Keep `auth.api.getSession` directly for the `userOnly` branch, where a missing session must be 401. `isOwner = session?.user.id === target.id`.
  - Non-owner and (user missing or `!isPublic`): return `404 {"error":"User not found or not public"}`, identical for both cases.
  - Set `filters.userId = target.id`; set `filters.isPublic = true` only when the viewer is not the owner.
  - After `getConcertsPaginated`, if the viewer is not the owner call `applyPublicProfilePrivacy` with the target's settings; owners get items untouched. Remove the old inline strip and the now-unused `GeocodingData` import.

**Checkpoint**: Route compiles and both paths share one projection.

---

## Phase 3: User Story 1 - Hidden location stays hidden however the profile is queried (P1) 🎯 MVP

**Goal**: With `hideLocationPublic` on, neither `?username=` nor `?userId=` returns venue, coordinates, city, or future dates.

**Independent Test**: Public user with hide-location on; request by user ID as an unauthenticated visitor; response has no venue, coordinates, city or future dates.

- [X] T005 [P] [US1] Create `src/lib/concerts/__tests__/public-privacy.test.ts` (unit): hide-location blanks venue, lat/lon, normalized city; future date becomes `""`, past date is kept; hide-location off leaves location untouched; input array and objects are not mutated.
- [X] T006 [P] [US1] Create `app/api/concerts/route.test.ts` with header `// @vitest-environment node` and mocks following `app/api/user/export/route.test.ts` (`@sentry/nextjs`, `next/headers`, `@/lib/auth`, `@/lib/prisma`, and `@/lib/concerts/pagination`). Add US1 cases: `?username=` and `?userId=` as an unauthenticated visitor return blanked location when `hideLocationPublic` is true, and full location when false. Mock `@/lib/auth` to export both `auth.api.getSession` and `getSession`. Unchanged-output case: with `hideLocationPublic` and `hideCostPublic` both false, `?username=` returns the paginated result as `getConcertsPaginated` produced it, except `attendance.notes` is `null`; cost, venue, coordinates and dates are untouched.
- [X] T007 [US1] Run `yarn test app/api/concerts src/lib/concerts/__tests__/public-privacy.test.ts`; fix any failing behavior in `src/lib/concerts/public-privacy.ts` or `app/api/concerts/route.ts`.

**Checkpoint**: Location privacy holds on both paths. This is the shippable MVP.

---

## Phase 4: User Story 2 - Hidden cost and private notes never leave the owner's account (P1)

**Goal**: No cost anywhere when `hideCostPublic` is on; notes never shown to others; owners see everything.

**Independent Test**: Public user with hide-cost on, concerts with cost and notes; request by username and by user ID; no cost or notes anywhere in either response.

- [X] T008 [US2] Extend `src/lib/concerts/__tests__/public-privacy.test.ts`: `hideCost` nulls both `attendance.cost` and top-level `cost`; `hideCost` off keeps cost but `attendance.notes` is still `null`; items without `attendance` do not throw.
- [X] T009 [US2] Extend `app/api/concerts/route.test.ts` with US2 cases: by username and by user ID, no cost field in any place when hide-cost is on; notes are `null` when hide-cost is off; signed-in owner via `?userOnly=true`, via `?userId=<self>` and via `?username=<self>` gets full cost, notes and location (FR-006). Case: `getSession` returns `null` after a lookup failure, so a public user's request still returns 200 with the privacy projection applied.
- [X] T010 [US2] Run `yarn test app/api/concerts src/lib/concerts/__tests__/public-privacy.test.ts`; fix failures.

**Checkpoint**: Cost and notes protected; owner identity works on every option.

---

## Phase 5: User Story 3 - Non-public users stay invisible (P2)

**Goal**: Missing and non-public users give the same 404 on both paths; owners can still see their own non-public data.

**Independent Test**: Request a non-public user and a nonexistent ID by username and by user ID; all return an identical 404.

- [X] T011 [US3] Extend `app/api/concerts/route.test.ts` with US3 cases: non-public user via `?username=` and via `?userId=` as a visitor returns 404 `{"error":"User not found or not public"}`; nonexistent `userId` returns the identical status and body; a different signed-in user gets the same 404; a non-public owner via `?userId=<self>` and `?username=<self>` gets 200 with full data; `getConcertsPaginated` is not called for any 404 case.
- [X] T012 [US3] Extend `app/api/concerts/route.test.ts` with edge cases: `username` and a conflicting `userId` together use the username user's id and settings (the userId is ignored); `userOnly=true` with `userId` for another user returns only the session user's concerts; `userOnly=true` without session returns 401; empty or over-long `username`/`userId` returns 400. Also: `limit=100000` is clamped to 100 and `limit=abc` falls back to 20 before reaching `getConcertsPaginated`.
- [X] T013 [US3] Run `yarn test app/api/concerts`; fix failures.

**Checkpoint**: All three stories pass independently.

---

## Phase 6: Polish & Cross-Cutting

- [X] T014 [P] Run `yarn lint` and `yarn tsc --noEmit`; fix issues in the touched files.
- [X] T015 Run the full `yarn test` suite and confirm no regressions in `src/lib/__tests__/concerts/` or other route tests.
- [X] T016 Execute the manual steps in `specs/006-public-profile-privacy-api/quickstart.md` against a running dev server (check first that one is not already running), including opening `/u/<username>` to confirm the list still loads.
- [X] T017 [P] Record the out-of-scope findings from plan.md as GitHub issues in `Juuro/Concertivity`: SSR `initialData` on `app/u/[username]/page.tsx` still carries cost, notes and location; no rate limit or `limit` clamp on `GET /api/concerts`. Link them to #197. Create them only after confirming with the user. Include the missing rate limit on the unauthenticated `GET /api/concerts` (accepted deviation recorded in plan.md Complexity Tracking). Filed: #450 (profile page payload); rate limit is already tracked by #210, so a comment was added there instead of a duplicate issue.

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → Phases 3–5 → Phase 6.
- T002 is independent of T003/T004, but T004 calls it, so finish T002 first. T003 and T004 edit the same file and run in order.
- US1, US2 and US3 depend only on Phase 2. Their test files overlap (`route.test.ts`), so write them in order US1 → US2 → US3, or split by `describe` block if run in parallel.
- No ADR needed: the decision is feature-local and does not outlive the feature.

### Parallel opportunities

- T005 and T006 (different files). T008, T009, T011 and T012 extend files created earlier and run in order.
- T014 and T017.

## Implementation Strategy

1. **MVP**: Phases 1–3 close the location leak on the `userId` path.
2. Add US2 (cost and notes) next. It closes the `attendance.cost` and `notes` gap on both paths.
3. Add US3 hardening, then polish. Cost and notes can ship together with location in one PR, since the code is one route change.
