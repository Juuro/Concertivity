# Tasks: Distinct Page Addresses for Every Band Name

**Input**: Design documents in `specs/015-band-slugs-non-latin/` (spec.md, plan.md, research.md, data-model.md, contracts/api-bands.md, quickstart.md)

**Tests**: Required (spec SC-006, constitution VII). Write them first and see them fail.

**Organization**: One phase per user story. The slug, matching and lookup rules are shared, so they come first.

## Rules for every task

- An uncommitted draft exists in all files named here. Change it in place; do not start over or discard it. A test that the draft already passes needs no failing run.
- Do not change `slugify` or `cityToSlug` in `src/utils/helpers.ts`.
- Tests use Vitest with `// @vitest-environment node` and a mocked Prisma client. Compare hashed slugs with `bandSlug(name)` or a pattern, not with a copied hash.

## Implementation notes

- T014, T015 and T019 ran on a temporary local PostgreSQL 15, not on the development database.
- T015 found that "İstanbul" was missed and that some white space was not trimmed. Both are fixed in the name query, which now lowercases both sides in the database. Every punctuation mark and white space character was compared with `artistNameKey`.
- T019 used the production build over HTTP (`POST /api/bands` and the band pages), not the concert form in a browser. The form is unchanged.
- T020: nothing is open except T021.
- Added after review: `freeBandSlug` no longer skips a slug that the same band has just taken, fallback slugs are shared by names that differ only in punctuation, the name query treats ς and σ alike, and the admin duplicate finder compares letters of all scripts.

## Phase 1: Setup

- [X] T001 Run `yarn lint` and `yarn test` on branch `fix/475-band-slugs-non-latin` with the draft in place, and note any failure that exists before further changes

## Phase 2: Foundational (blocks all stories)

- [X] T002 Extend `src/lib/__tests__/bandSlug.test.ts` for `bandSlug`: every row of the name table in `data-model.md`; Tőke, Tűke and "T-ke" all differ; Motörhead in NFC and NFD gives `motoerhead`; "Ÿ" equals "ÿ" and "GROẞ" equals "groß"; an apostrophe written as U+02BC gives `guns-n-roses` without a hash; !!! and ??? differ; a 200-character name stays within "at most 400 characters" and matches `^[a-z0-9]+(-[a-z0-9]+)*$`
- [X] T003 In the same file `src/lib/__tests__/bandSlug.test.ts`, add tests for `bandSlugs(name)` (three slugs in the order of `data-model.md`, the first equal to `bandSlug(name)`, the third always different from the others, each within the length and format rule) and for `isBandOfName(band, name)` (every row of the matching table in `data-model.md`, with A東京 stored as `a` against "A", !!! stored as `chk-chk-chk` against "Chk Chk Chk", and AC/DC against "AC DC")
- [X] T004 Export `artistNameKey(name)` from `src/utils/artistName.ts` (keyboard punctuation, trimmed, lowercase), and use it in `isSameArtistName` without changing its results
- [X] T005 Implement in `src/lib/bandSlug.ts`: a check whether a name needs a hash (its slug is empty, or `slugify` returns "" for any `\p{L}` character of `artistNameKey(name)`), used by both the slug and the matching rule, `bandSlug(name)`, `bandSlugs(name)` and `isBandOfName(band: { name: string; slug: string }, name: string)`, as decided in `research.md` ("Which names get a hash", "Hash", "Usual slug held by another band", "Matching rule"). Run `slugify` on the key, not on the raw name. Remove the non-Latin check
- [X] T006 Write tests in `src/lib/__tests__/bands.test.ts` for `findBandByName(name)`: a band with an equal name under any expected slug is returned without the raw query; Tőke stored with `t-ke` is found for "Tőke" but not for "Tűke"; A東京 stored with `a` is not returned for "A", nor !!! stored with `chk-chk-chk` for "Chk Chk Chk"; "AC DC" returns AC/DC; a band with an equal name wins over one that matches only by slug; a band with an unrelated slug is found through the raw query; a raw query result with a different name is ignored. Also for `freeBandSlug(name)`: usual slug if free, the second if the first is held, the third if both are held
- [X] T007 Implement in `src/lib/bands.ts`: `findBandByName(name)` in the order of `research.md` ("Name lookup": bands holding one of `bandSlugs(name)` or `slugify(name)`, then the raw query, then the match by slug) and `freeBandSlug(name)`. The raw query uses `prisma.$queryRaw` with bound parameters, applies NFC, the replacements of `toKeyboardPunctuation`, trimming and `lower()` to `"band"."name"`, compares with `= artistNameKey(name)`, orders by `"createdAt"`, and is confirmed with `isSameArtistName`. Add a comment there and in `src/utils/artistName.ts` that each has to follow the other

**Checkpoint**: The shared rules work. No caller uses the free slug yet.

## Phase 3: User Story 1 - Add a band whatever script its name uses (P1) 🎯 MVP

**Goal**: Every band added by hand is saved with a working page, or answered with the existing band.

**Independent Test**: `POST /api/bands` answers every row of `contracts/api-bands.md` as described.

- [X] T008 [US1] Update `app/api/bands/route.test.ts` to cover every row of `contracts/api-bands.md`: free slug for a new name; "A" while A東京 holds `a` (201 with the second slug); sent slug kept unchanged; existing name with a sent slug (409 with the band); +44 and 44 (409, `band: null`, nothing created); sent slug taken (409, `band: null`); `P2002` with the same name now stored (409 with the band); failing lookup after `P2002` (409, `band: null`). `band` contains only `id`, `name` and `slug`. Replace the draft's assertion that `findBandByName` is not called when a slug is sent
- [X] T009 [US1] Update `POST` in `app/api/bands/route.ts`: always call `findBandByName`; answer 409 if the band has an equal name, or if it matches only by slug and no slug was sent; otherwise create the band with the sent slug or `freeBandSlug(name)`; on `P2002`, look up again with `findBandByName`, treating an error as no band, and include the band in the 409 only if its name is equal. Keep session check, rate limit, validation and enrichment as they are
- [X] T010 [US1] Adjust the `@/lib/bands` mock in `app/api/rate-limit-rollout.test.ts` to the functions that the route now imports

**Checkpoint**: Bands in any script can be added by hand.

## Phase 4: User Story 2 - An import links the right band (P1)

**Goal**: An import uses the band that was named, and creates it only once.

**Independent Test**: Call `getOrCreateBand` for Ария, 日本語 and again 日本語, and compare the returned bands.

- [X] T011 [US2] Add tests to `src/lib/__tests__/bands.test.ts` for `getOrCreateBand`: 日本語 is created while Ария exists; a second call returns the same band; Guns N’ Roses returns Guns N' Roses; "A" while A東京 holds `a` is created with the second slug, and a second call returns it; a band renamed from Ария to another Cyrillic name keeps its slug and Ария gets the third one; on `P2002` the band stored meanwhile is returned; on `P2002` without such a band the error is rethrown. With an in-memory fake of the band table, add the seven names of SC-003 in the given and in reverse order, each twice, and expect 7 bands with 7 different slugs
- [X] T012 [US2] Update `getOrCreateBand` in `src/lib/bands.ts`: `findBandByName`, else create with `freeBandSlug(name)`; on `P2002` look up once more and return that band, or rethrow

**Checkpoint**: Imports never link a band with another name because of lost letters.

## Phase 5: User Story 3 - Existing bands stay where they are (P2)

**Goal**: A stored empty slug is replaced, and nothing else changes.

**Independent Test**: Run the migration on a local database with and without an empty slug, and compare all slugs before and after.

- [X] T013 [US3] Check that `prisma/migrations/20261228230000_fill_empty_band_slug/migration.sql` changes only the row with `slug = ''`, and that its comment still matches the lookup by name
- [X] T014 [US3] Confirm, without printing credentials, that the host Prisma uses is local; `prisma.config.ts` prefers `POSTGRES_PRISMA_URL` over `DATABASE_URL`. Stop and ask the user if it is not. Then do steps 1 and 2 of "Local database" in `specs/015-band-slugs-non-latin/quickstart.md`
- [X] T015 [US3] Do step 3 of "Local database" in `specs/015-band-slugs-non-latin/quickstart.md` against the real `findBandByName` in `src/lib/bands.ts`: Cyrillic capitals, both apostrophes, NFD, "İstanbul", "Ари_", and Tőke stored with `t-ke`. Remove the test bands and any temporary script

**Checkpoint**: Migration and raw query have run on a real PostgreSQL.

## Phase 6: User Story 4 - The search marks only shows the user already has (P3)

**Goal**: Only the matching headliner is marked as already added.

**Independent Test**: With one stored concert, search results with two names on the same date give one mark.

- [X] T016 [US4] Update `src/lib/concerts/__tests__/aiSearch.test.ts`: Ария stored, АРИЯ marked and 日本語 not; Tőke stored with `t-ke`, Tőke marked and Tűke not; A東京 stored with `a`, "A" not marked; the same name on another date not marked; `editPath` leads to the stored concert
- [X] T017 [US4] Update `markAlreadyAdded` in `src/lib/concerts/aiSearch.ts`: load the user's concerts in the date range without a band filter, selecting only id, date, and name and slug of the headliners, and compare date and `isBandOfName` in code

**Checkpoint**: All stories work.

## Phase 7: Polish

- [X] T018 Run `yarn lint`, `yarn test:coverage` (80 % per file) and `yarn build`, and fix what this change causes
- [X] T019 Do the steps under "Manual" in `specs/015-band-slugs-non-latin/quickstart.md`, after checking whether a dev server already runs, and remove the test bands
- [X] T020 Compare the acceptance criteria of issue #475 and the requirements in `specs/015-band-slugs-non-latin/spec.md` with the result, and note anything open in `specs/015-band-slugs-non-latin/tasks.md`
- [ ] T021 After the release, ask the user to do "After the release" in `specs/015-band-slugs-non-latin/quickstart.md`. Do not access the production database without their approval. The list of slugs has to be saved before the release

## Dependencies

- Phase 1, then phase 2 in order. T002 and T003 come before T005, T006 before T007, and T004 before T005.
- US1 (T008 to T010), US2 (T011, T012) and US4 (T016, T017) each need only phase 2 and do not depend on each other.
- US3: T013 and T014 depend on nothing else. T015 needs T007.
- Phase 7 needs all stories. T021 comes after the release and does not block the pull request.
- Release US1 to US4 together. Without T012, an import could still fail on a slug that is taken.

## Parallel example

After phase 2, these touch different files:

```text
US1: T008 → T009 → T010   app/api/bands/, app/api/rate-limit-rollout.test.ts
US2: T011 → T012          src/lib/bands.ts and its test
US4: T016 → T017          src/lib/concerts/aiSearch.ts and its test
```

No task has a [P] mark, because within each phase the tasks build on each other or share a file.

## Implementation strategy

1. **MVP**: Phases 1 to 3. Bands in any script can be added by hand.
2. Add US2, which stops wrong links in imports.
3. Add US3 and US4, then phase 7.
4. Ship everything in one pull request that closes #475.
