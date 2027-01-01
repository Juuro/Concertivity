# Tasks: Admin-Only Band Enrichment on the Band Page

**Input**: Design documents from `specs/016-admin-only-band-enrich/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/band-enrich.md, quickstart.md

**Tests**: Included, because SC-005 and constitution principle VII require them. Write each test first and see it fail, unless the task says otherwise.

**Organization**: Grouped by user story. All stories change the same small route file, so they run one after another.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no open dependencies)
- **[Story]**: The user story from spec.md

## Phase 1: Setup

- [X] T001 Run `yarn test` from the repo root and note the result as the baseline. No new dependency, migration or environment variable is needed

## Phase 2: Foundational

None. The session helper, the rate limit and the `AdminActivity` table exist.

---

## Phase 3: User Story 1 - Only admins can start an enrichment (Priority: P1)

**Goal**: Signed-in users without the admin role get 403 before anything happens.

**Independent Test**: Call the route as a non-admin: 403 `{ "error": "Forbidden" }`, with no rate-limit call, band lookup or enrichment.

- [X] T002 [US1] In `app/api/bands/[slug]/enrich/route.test.ts`, give the default session `role: "admin"`. Add tests that a session with `role: "user"` and a session without a role get 403 with exactly `{ "error": "Forbidden" }`, also when the band does not exist, and that `enforceRateLimit`, `getBandBySlugLight` and `enrichBand` are not called
- [X] T003 [US1] In `app/api/bands/[slug]/enrich/route.ts`, directly after the `requireActiveSession()` check and before `enforceRateLimit()`, return 403 `{ "error": "Forbidden" }` if `session.user.role !== "admin"`

**Checkpoint**: Non-admins are refused. Admins see no difference.

---

## Phase 4: User Story 2 - Following a link never changes a band (Priority: P1)

**Goal**: The route answers `POST` only.

**Independent Test**: The route module exports `POST` and no `GET`; opening the address in the browser gives 405.

**Note**: The retry button is broken between T005 and T010. Do not release this phase without Phase 5. T006 to T009 adapt existing tests to T005, so the test suite is expected to fail between T005 and T009.

- [X] T004 [US2] In `app/api/bands/[slug]/enrich/route.test.ts`, import and call `POST` with a `POST` request, rename the `describe` block, and add a test that the module (`import * as route`) has no `GET` export
- [X] T005 [US2] In `app/api/bands/[slug]/enrich/route.ts`, rename the exported handler from `GET` to `POST`. Do not add an own handler for 405; Next.js answers it (research.md, decision 2)
- [X] T006 [P] [US2] In `app/api/ban-check-coverage.test.ts`, remove `CHANGING_GETS` with its comment and skip every `GET`. Confirm that the output lists `POST bands/[slug]/enrich/route.ts`. Do not lower the minimum of 29 handlers
- [X] T007 [P] [US2] In `app/api/banned-callers.test.ts`, import `POST as enrichBand` and call it with `request("POST")`. If no handler in the list uses `GET` any more, simplify the `request` helper so that it always sends the unreadable body
- [X] T008 [P] [US2] In `app/api/rate-limit-rollout.test.ts`, change the enrich case to the name `POST bands/[slug]/enrich`, the handler `enrich.POST` and a `POST` request, and move it to the other `POST` cases
- [X] T009 [P] [US2] In `app/api/admin/path-values.test.ts`, import `POST as bandEnrich` and call it with `request("/x", "POST")` in the "band enrichment by slug" test

**Checkpoint**: No `GET` request can start an enrichment.

---

## Phase 5: User Story 3 - Admins can still retry from the band page (Priority: P1)

**Goal**: The retry button works with the new request type.

**Independent Test**: Press the button as an admin; one `POST` is sent and the page refreshes.

- [X] T010 [US3] In `app/band/[slug]/__tests__/RetryEnrichButton.test.tsx`, add a test that a click calls `fetch` exactly once with `/api/bands/tool/enrich` and `method: "POST"`. In the 429 test, also check that `refresh` is not called; clear the mock before it. Then, in `app/band/[slug]/RetryEnrichButton.tsx`, pass `{ method: "POST" }` to `fetch` and change nothing else

**Checkpoint**: Stories 1 to 3 can be released together.

---

## Phase 6: User Story 4 - Retries appear in the activity log (Priority: P2)

**Goal**: Each enrichment started from a band page leaves one activity entry.

**Independent Test**: Call the route as an admin and find exactly one entry with the right admin and band.

- [X] T011 [US4] In `app/api/bands/[slug]/enrich/route.test.ts`, mock `prisma.adminActivity.create` from `@/lib/prisma` and add these tests:
  - An admin call creates exactly one entry with `userId` (the admin's id), `action: "band_enrich"`, `targetType: "band"`, `targetId` (the band's id, not the slug) and `details: { bandName, imageOnly: false }`
  - The entry is created before `enrichBand` is called
  - The entry is also created when nothing is found and when `enrichBand` rejects
  - If creating the entry fails, the answer is 500 `{ "error": "Failed to enrich band data" }` and `enrichBand` is not called
  - No entry is created for a signed-out caller, a non-admin, a rate-limited caller, an invalid slug or an unknown band
  - A banned admin gets 403 `{ "error": "Your account has been suspended" }`, with no entry and no enrichment. Make the `checkUserBan` mock adjustable for this
- [X] T012 [US4] In `app/api/bands/[slug]/enrich/route.ts`, import `prisma` from `@/lib/prisma` and, inside the existing `try`, after the 404 for an unknown band and before `enrichBand()`, await `prisma.adminActivity.create` with the values from T011. Write it inline, as in `app/api/admin/bands/[id]/enrich/route.ts`
- [X] T013 [P] [US4] In `app/api/admin/path-values.test.ts`, add `adminActivity: { create: vi.fn() }` to the `db` mock and check in the "band enrichment by slug" test that it is not called

**Checkpoint**: All stories are complete.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T014 Search the repo for leftover uses of the old request (`CHANGING_GETS`, `enrich.GET`, `GET as enrichBand`, `GET as bandEnrich`, `fetch` calls to `/api/bands/.../enrich` without `POST`) in `app/`, `src/` and `docs/`. Leave the specs of earlier features unchanged; they describe the state at that time
- [X] T015 Run `yarn lint && yarn test && yarn build` from the repo root and compare with the baseline from T001
- [ ] T016 Do the manual checks in `specs/016-admin-only-band-enrich/quickstart.md` with a local database. Check for a running dev server first

---

## Dependencies & Execution Order

- **T001** first.
- **US1 (T002, T003)** → **US2 (T004 to T009)** → **US3 (T010)**. US1 and US2 change the same two files. US3 needs the `POST` handler from T005 to work in the app.
- **US4 (T011 to T013)** after US2, because it changes the same files. It does not depend on US3.
- **T006 to T009** need T005. **T013** needs T009, because both change `path-values.test.ts`.
- **T014 to T016** last.

## Parallel Examples

- **US1**: none, test and code depend on each other.
- **US2**: after T005, run T006, T007, T008 and T009 together (four different test files).
- **US3**: none. T010 can run next to T006 to T009.
- **US4**: T013 can run next to T011 and T012.

## Implementation Strategy

- **MVP**: US1 closes the main gap without affecting admins and could be released alone.
- **Next**: US2 and US3 together, because the button needs the new request type.
- **Then**: US4 adds the activity entry.
- The whole change is small, so one pull request that closes #382 is enough.
