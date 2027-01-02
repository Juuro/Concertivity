# Tasks: Partial Profile Updates Keep Omitted Fields

**Input**: Design documents from `specs/018-partial-profile-update/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/profile-update.md, quickstart.md

**Tests**: Required by the spec (SC-004). They are written first and must fail where the behavior changes.

**Format**: `[ID] [P?] [Story?] Description`. `[P]` marks tasks in different files without open dependencies.

Setup and foundational phases are not needed: no dependencies, schema or shared code change.

## Phase 1: User Story 1 - Changing one setting leaves the others alone (P1) MVP

**Goal**: Only the fields in the request are written.

**Independent test**: Send each field alone and confirm that only this field is written.

- [X] T001 [P] [US1] Add failing tests to `app/api/user/profile/route.test.ts`, comparing the written data with `toStrictEqual`: each of the 6 fields alone writes only itself, with `true` and `false` for `isPublic`, `hideLocationPublic`, `hideCostPublic` and `includeUserIdInErrorReports`; `currency` as `null` or `""` writes nothing; `{}` gives 200, returns the profile and writes no field; a request without `username` neither reads nor writes the saved name, so a name over 50 characters stays
- [X] T002 [P] [US1] Correct "updates the caller only, private by default" in `app/api/rate-limited-handlers.test.ts`: rename it and expect only the three sent fields, compared strictly
- [X] T003 [US1] In `app/api/user/profile/route.ts`, pass the on/off settings on as validated, write `username` only when it is not `undefined` (`null` or `""` stored as `null`), and write `currency` only when it has a value

## Phase 2: User Story 2 - A username can still be removed on purpose (P1)

**Goal**: An explicit empty username removes it and changes nothing else.

**Independent test**: Send `username` as `null` and as `""`, each alone.

- [X] T004 [US2] Before T003, add tests to `app/api/user/profile/route.test.ts`: `{ "username": null }` and `{ "username": "" }` each write exactly `username: null` (implemented by T003)

## Phase 3: User Story 3 - The settings page works as before (P1)

**Goal**: A full request and all refusals behave as before.

**Independent test**: The existing tests for the settings page payload and the refusals pass without changes.

- [X] T005 [US3] Confirm that the existing tests in `app/api/user/profile/route.test.ts` and `app/api/rate-limited-handlers.test.ts` for the full payload, 400, 409, 500 and the 50-character limit with its exemption pass unchanged, as do those for the session (401), bans (`app/api/banned-callers.test.ts`), the request limit (`app/api/rate-limit-rollout.test.ts`) and the field defaults for new users (`src/lib/__tests__/auth-user-fields.test.ts`). Add a case to `app/api/user/profile/route.test.ts`: a valid field next to an invalid one gives 400 and writes nothing

## Phase 4: Polish

- [X] T006 [P] Describe absent fields as unchanged in the `PUT /api/user/profile` line of `specs/012-validate-api-inputs/contracts/api-input.md`
- [X] T007 Run `yarn lint`, `yarn test` and `yarn build`
- [X] T008 Run the steps by hand from `specs/018-partial-profile-update/quickstart.md` (done as HTTP requests against the local dev server; the save button itself was not clicked)

## Dependencies

- T001, T002 and T004 come before T003; T005 after T003.
- T006 is independent. T007 and T008 come last.
- All stories share the one change in T003.

## Parallel example

T001, T002 and T006 change different files and can be done together.

## Implementation strategy

T001 to T003 are the MVP. The stories are released together, because User Story 2 protects the removal of a username that T003 touches.

## Phase 5: Convergence

- [X] T009 Add a test to `src/lib/__tests__/auth-user-fields.test.ts` that a new user without profile input gets `isPublic: false`, `hideLocationPublic: true` and `hideCostPublic: true`; T005 names this file for the defaults, but it only tests that clients cannot set the fields per FR-011, T005 (partial)
