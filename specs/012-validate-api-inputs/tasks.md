# Tasks: Validate Input on the Remaining API Routes

**Input**: Design documents in `specs/012-validate-api-inputs/` (spec.md, plan.md, research.md, data-model.md, contracts/api-input.md, quickstart.md)

**Tests**: Required (spec SC-001, constitution VII). Write them first and see them fail.

**Organization**: One phase per user story, in priority order: US1, US2, US4, US3.

## Rules for every route task

- Check order stays: session, role, rate limit, then validation, then database. Do not add or remove rate limits.
- Refused input answers `400 { "error": "<field>: <reason>" }`, never echoes the value, writes nothing and starts no follow-up work.
- A bad path value gets the route's existing 404 answer.
- Every text value builds on `textSchema` (refuses `\u0000`, which PostgreSQL cannot store).
- Messages that a task says to keep are the exception to the `<field>: <reason>` format.
- Unknown extra fields are ignored. Success responses do not change.
- Handlers use only parsed values, never the raw body or query.
- Do not touch `POST /api/concerts` or `PUT`/`DELETE /api/concerts/[id]` (issue #473).

## Rules for every test task

- Vitest, `// @vitest-environment node`, mocks as in `app/api/bands/route.test.ts`.
- For each rule: one invalid value, assert status and that no Prisma or lib write was called.
- One test with exactly the request the app sends today.
- One test that 401/403 still wins over invalid input.

## Phase 1: Setup

- [X] T001 Run `yarn lint` and `yarn test` on branch `012-validate-api-inputs` and note any failure that exists before changes

## Phase 2: Foundational (blocks all stories)

- [X] T002 [P] Write failing tests for the parse helpers in `src/lib/validations/request.test.ts`: unreadable JSON and a non-object (array, string, number, null) give 400; an empty body gives 400, or `{}` when the caller allows an empty body; the error is `"<field>: <reason>"` from the first issue and contains no submitted value
- [X] T003 [P] Write failing tests for the building blocks in `src/lib/validations/fields.test.ts`: paging (missing or unreadable gives default, `limit` clamped to 1..max, `offset` clamped to 0..1,000,000,000), id (1 to 64), path slug (1 to 250), query boolean (absent, `true`, `false`; anything else refused), free text (at most 200), a null character (`\u0000`) refused by the text, id and slug blocks, http(s) link (empty or null means none, other protocols refused)
- [X] T004 Implement `parseBody(request, schema, { allowEmpty? })` and `parseQuery(searchParams, schema)` in `src/lib/validations/request.ts`, each returning parsed data or a ready 400 `NextResponse`; read the body with `request.text()`
- [X] T005 Implement the building blocks in `src/lib/validations/fields.ts` (`pagingQuery(defaultLimit, maxLimit)`, `idSchema`, `slugParamSchema`, `booleanParamSchema`, `freeTextSchema`, a base `textSchema` that refuses `\u0000` and that every other text block and route schema builds on, `httpUrlSchema` built on `validateWebsiteUrl` from `src/utils/validation.ts`)

**Checkpoint**: T002 and T003 pass.

## Phase 3: User Story 1 - Bad band data is never saved (P1) 🎯 MVP

**Goal**: Band create and edit refuse bad values.

**Independent Test**: Invalid values are refused and nothing changes; creating from the concert form and editing on the band page still work.

- [X] T006 [P] [US1] Extend `app/api/bands/route.test.ts`: invalid `name`, `slug`, `websiteUrl`, `lastfmUrl`, `genres`, `bio`, unreadable body; no `createBand` or `enrichBandData` call; keep the existing 409 tests
- [X] T007 [P] [US1] Create `app/api/bands/[slug]/route.test.ts`: invalid `name`, `websiteUrl`, `imageUrl`, unreadable body, over-long path slug (404); empty link clears; body `{ name, websiteUrl: null, imageUrl: null }` succeeds
- [X] T008 [US1] Create `src/lib/validations/bands.ts`: create schema (`name` trimmed, 1 to 200, required; `websiteUrl` and `lastfmUrl` http(s), empty or null means none; `genres` at most 20 strings of at most 50 characters; `bio` at most 5000; `slug` matching `^[a-z0-9]+(-[a-z0-9]+)*$`; all but `name` optional or null) and update schema (`name` trimmed 1 to 200, `websiteUrl`, `imageUrl`, all optional; empty or null link becomes null)
- [X] T009 [US1] Use the create schema in `app/api/bands/route.ts`: pass `undefined` for null or empty optionals, generate the slug from the trimmed name, keep the 409 handling
- [X] T010 [US1] Use the update schema and slug check in `app/api/bands/[slug]/route.ts`; keep the messages `Invalid website URL. Must be a valid http:// or https:// URL.` and `Invalid image URL. Must be a valid http:// or https:// URL.`

**Checkpoint**: Story 1 works on its own.

## Phase 4: User Story 2 - A ban cannot be applied by mistake (P2)

**Goal**: Unreadable or unusable ban requests are refused.

**Independent Test**: Bad and past dates leave the user unbanned; banning from the admin screen works with and without expiry.

- [X] T011 [P] [US2] Create `app/api/admin/users/[id]/ban/route.test.ts`: unreadable body, non-string `reason`, `expiresAt` of `""`, `"2027-02-31T10:00"`, a past time; no user update and no activity record; no body and `expiresAt: null` ban permanently; `2099-01-01T10:00`, `...Z` and `...+01:00` accepted; over-long id gives 404 `User not found` on POST and DELETE
- [X] T012 [US2] Create `src/lib/validations/ban.ts`: `reason` optional or null string, shortened to 500, empty means null; `expiresAt` optional or null `z.iso.datetime({ local: true, offset: true })` that must be in the future
- [X] T013 [US2] Use it in `app/api/admin/users/[id]/ban/route.ts` (empty body allowed, remove `request.json().catch`, keep the self-ban check) and check the id in `DELETE`
- [X] T014 [P] [US2] Write failing tests in `src/utils/__tests__/banExpiry.test.ts` for `toExpiryIso(value)`: empty gives `undefined`; a `datetime-local` value such as `2099-01-01T10:00` gives an ISO string with `Z` for the same local moment (compare with `new Date(2099, 0, 1, 10, 0).toISOString()`)
- [X] T015 [US2] Implement `toExpiryIso` in `src/utils/banExpiry.ts` and use it in `handleBan` of `app/(protected)/admin/components/UserManagement.tsx`: `expiresAt: toExpiryIso(banExpires)`

**Checkpoint**: Story 2 works on its own.

## Phase 5: User Story 4 - Admin tools and profile settings refuse bad input (P2)

**Goal**: No destructive or profile write accepts a malformed request.

**Independent Test**: Malformed requests change nothing; each action still works from the app.

### Tests

- [X] T016 [P] [US4] Create `app/api/admin/festivals/orphans/route.test.ts` for `DELETE`: no body, unreadable body, `festivalIds` missing, `[]`, non-array, non-string item all give 400 and delete nothing; a list of ids deletes only those
- [X] T017 [P] [US4] Create `app/api/bands/orphans/route.test.ts` for `DELETE` (`dryRun=TRUE` or `1` refused, nothing deleted) and `app/api/admin/bands/[id]/route.test.ts` (`force=yes` refused; over-long id gives 404)
- [X] T018 [P] [US4] Create tests beside `app/api/admin/bands/merge/route.ts`, `app/api/admin/bands/bulk-enrich/route.ts`, `app/api/admin/concerts/bulk-geocode/route.ts` and `app/api/admin/bands/[id]/enrich/route.ts`: non-list, empty list, non-string or over-long id, non-boolean `imageOnly`, unreadable body; empty body still allowed for single enrich
- [X] T019 [P] [US4] Create `app/api/user/profile/route.test.ts`: unknown currency, bad username characters, 51-character new username, non-boolean or null switch, unreadable body; a stored 60-character username resubmitted unchanged succeeds; the settings page payload succeeds
- [X] T020 [P] [US4] Create `app/api/admin/path-values.test.ts`: an over-long id or slug gives the existing 404 on resend-verification, concert geocode, feedback `GET`/`PATCH`, feedback `github`, `github/sync` and `GET /api/bands/[slug]/enrich`

### Implementation

- [X] T021 [P] [US4] Create `src/lib/validations/adminWrites.ts`: festival delete (`festivalIds` non-empty array of ids, required), merge (`sourceId`, `targetId` ids), bulk enrich (`bandIds` non-empty id array, `imageOnly` boolean default false), bulk geocode (`concertIds` non-empty id array), single enrich (`imageOnly` boolean default false), query `dryRun` and `force`
- [X] T022 [P] [US4] Create `src/lib/validations/profile.ts`: `username` null, empty or `^[a-z0-9-]+$`; `currency` one of EUR, USD, GBP, SEK, NOK, DKK, CHF, PLN, CZK, HUF, or empty meaning unchanged; `isPublic`, `hideLocationPublic`, `hideCostPublic`, `includeUserIdInErrorReports` optional booleans
- [X] T023 [US4] In `app/api/admin/festivals/orphans/route.ts` `DELETE`, require the list and remove the "delete all orphaned" branch
- [X] T024 [P] [US4] Validate `dryRun` in `app/api/bands/orphans/route.ts` `DELETE`
- [X] T025 [P] [US4] Validate id and `force` in `app/api/admin/bands/[id]/route.ts`
- [X] T026 [P] [US4] Use the schema in `app/api/admin/bands/merge/route.ts`; keep the "must differ" check
- [X] T027 [P] [US4] Use the schema in `app/api/admin/bands/bulk-enrich/route.ts`; keep the 10-band maximum
- [X] T028 [P] [US4] Use the schema in `app/api/admin/concerts/bulk-geocode/route.ts`; keep the 5-concert maximum
- [X] T029 [P] [US4] Validate id and body (empty allowed) in `app/api/admin/bands/[id]/enrich/route.ts`
- [X] T030 [US4] Use the schema in `app/api/user/profile/route.ts`; refuse a username over 50 characters unless it equals the stored one (read by `session.user.id`); keep today's handling of absent fields
- [X] T031 [P] [US4] Validate the path value in `app/api/admin/users/[id]/resend-verification/route.ts`, `app/api/admin/concerts/[id]/geocode/route.ts` and `app/api/bands/[slug]/enrich/route.ts`
- [X] T032 [P] [US4] Validate the id in `app/api/admin/feedback/[id]/route.ts`, `app/api/admin/feedback/[id]/github/route.ts` and `app/api/admin/feedback/[id]/github/sync/route.ts`

**Checkpoint**: Story 4 works on its own.

## Phase 6: User Story 3 - Lists and searches answer predictably (P3)

**Goal**: No paging, filter or search value causes a server error.

**Independent Test**: Odd paging values give a normal page; bad concert filters give 400.

### Tests

- [X] T033 [P] [US3] Extend `app/api/concerts/route.test.ts`: `direction=sideways`, `year=20`, `year=abcd`, empty or 65-character `cursor`, 201-character `bandSlug` or `city` give 400; empty `direction`, `year`, `bandSlug`, `city` count as absent; the scroll requests of `ConcertListInfinite` succeed
- [X] T034 [P] [US3] Create `app/api/admin/list-paging.test.ts`: for users, activity, both orphan lists, missing-city, missing-lastfm, missing-images and enrichment-failed, `limit=abc`, `limit=-5`, `limit=10000`, `offset=-1`, `offset=1e30` and `offset=100000000000000000000` reach Prisma as valid `take` and `skip`; duplicates with `threshold=2` gives 400; over-long `action` gives 400
- [X] T035 [P] [US3] Create `app/api/lookups.test.ts`: festival search trims and shortens `q` to 100 and clamps `limit` (10/50); band and festival name checks refuse a 201-character name

### Implementation

- [X] T036 [US3] Create `src/lib/validations/lists.ts`: concert query (`direction` `forward` or `backward`, `year` four digits, `cursor` 1 to 64, `bandSlug` and `city` at most 200, empty treated as absent except `cursor`), festival search (`q` trimmed and shortened to 100, `limit` 10/50), activity (`action`, `targetType` at most 200), duplicates (`limit` 20/50, `threshold` 0 to 1, unreadable gives 0.75), name check (`name` trimmed, 2 to 200)
- [X] T037 [US3] Use the concert query schema in `app/api/concerts/route.ts` `GET` only; keep `parseLimit` behavior (20/100) and the target-user rules
- [X] T038 [P] [US3] Use the search schema in `app/api/festivals/search/route.ts`; under 2 characters still returns `[]`
- [X] T039 [P] [US3] Use paging 50/100 in `app/api/admin/users/route.ts`; unknown `filter` stays `all`
- [X] T040 [P] [US3] Use paging 20/100 and the filter limits in `app/api/admin/activity/route.ts`
- [X] T041 [P] [US3] Use paging 50/100 in the `GET` of `app/api/bands/orphans/route.ts` and `app/api/admin/festivals/orphans/route.ts` (after T023, T024)
- [X] T042 [P] [US3] Use paging 50/100 in `app/api/admin/concerts/missing-city/route.ts`, `app/api/admin/bands/missing-lastfm/route.ts`, `app/api/admin/bands/missing-images/route.ts` and `app/api/admin/bands/enrichment-failed/route.ts`
- [X] T043 [P] [US3] Use the duplicates schema in `app/api/admin/bands/duplicates/route.ts`
- [X] T044 [P] [US3] Use the name check schema in `app/api/bands/validate/route.ts` and `app/api/festivals/validate/route.ts`; keep the message `Name parameter is required (min 2 characters)`

**Checkpoint**: All stories work.

## Phase 7: Polish

- [X] T045 Search `app/api` for `request.json`, `searchParams` and `await params` and confirm every hit outside issue #473 is validated; record any gap in `specs/012-validate-api-inputs/tasks.md`
- [X] T046 Run `yarn lint`, `yarn test` and `yarn build`; `app/api/rate-limit-rollout.test.ts` and `app/api/rate-limited-handlers.test.ts` must still pass
- [ ] T047 Run the manual checks in `specs/012-validate-api-inputs/quickstart.md` (partly done: HTTP read and refusal checks passed against the local server; clicking through the screens is still open)
- [X] T048 Write the pull request description, naming the two behavior changes (no "delete all" for festivals, ban expiry sent with time zone) and the scope beyond the triage brief on issue #389

## Dependencies

- Phase 1, then Phase 2, then the stories. Phase 7 last.
- US1, US2 and US4 are independent after Phase 2.
- US3 edits the two orphan route files that US4 also edits: do T041 after T023 and T024.

## Parallel Examples

- US1: T006 and T007 together.
- US4: T016 to T020 together; after T021, T024 to T029 together.
- US3: T033 to T035 together; after T036, T038 to T044 together.

## Implementation Strategy

- **MVP**: Phases 1 to 3 (band data).
- **First pull request**: Phases 1 to 5 (all writes). **Second**: Phase 6 (reads). One pull request also works.
- Commit after each story with a Conventional Commit message.


## Gaps found in T045

- Fixed: concert list `username` and `userId` let a null character through.
- Open (routes left as they are by the spec): band search, venue search, feedback, data export and AI search were not given the null character rule.

## Phase 8: Convergence

- [X] T049 CRITICAL: add table-driven tests in `app/api/admin/auth.test.ts` showing that each changed admin handler answers 401 without a session and 403 for a non-admin, also with invalid input, and touches no data: bands merge, bulk-enrich, single enrich, duplicates, missing-lastfm, missing-images, enrichment-failed; concerts bulk-geocode, single geocode, missing-city; users list, resend-verification; activity; festival orphans `GET`; feedback `[id]` (`GET`, `PATCH`), `github`, `github/sync` per Constitution VII, FR-004 (partial)
