# Tasks: Remove Last.fm and Use Open Music Sources

**Input**: Design documents from `/specs/013-remove-lastfm/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, quickstart.md

**Tests**: Included, because FR-019 and the constitution (principle VII) require them. External services are always mocked.

**Organization**: Tasks are grouped by user story. Paths are relative to the repository root.

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: The user story the task belongs to
- T047 to T050 were added after the analysis. Follow the order in this file, not the numbers

---

## Phase 1: Setup

- [X] T001 Run `yarn install`, `yarn prisma generate`, `yarn lint`, `yarn tsc --noEmit` and `yarn test` on the untouched branch. List failures that already exist in the pull request, so they are not mistaken for regressions

---

## Phase 2: Foundational (blocks user stories 2 and 3)

**Purpose**: One shared path to MusicBrainz and one definition of "without genres". T002 and T003 go into their own commit, with no change in behaviour.

- [X] T002 In `src/utils/musicbrainz.ts`, move the code that `getArtistImageUrl` and `getArtistWebsiteUrl` duplicate (switch and blank-name guard, cooldown, result cache, pending requests, request slot, 503 and network retries, error logging) into one internal runner used by both. Keep results, log wording, retry counts and caching as they are
- [X] T003 Run `src/utils/__tests__/musicbrainz-enrichment.test.ts` and `src/utils/__tests__/musicbrainz.test.ts` unchanged against T002; all tests pass without edits
- [X] T004 In `src/utils/musicbrainz.ts`, add the remembered artist: key is the trimmed lower-case band name, value is matched name, Wikidata id and homepage, or "no such artist"; "Lives 10 minutes, at most 500 entries, one per instance". Failures are not remembered. Wait for the MusicBrainz request window only when a request is really sent. Use it in the image and website lookups. Write the tests from T005 first
- [X] T005 In `src/utils/__tests__/musicbrainz-enrichment.test.ts`, test T004: image plus website cause 2 MusicBrainz requests, an entry expires after 10 minutes, a failure is not remembered, the oldest entry goes when the limit is reached. Adjust existing tests only where they count requests
- [X] T006 In `src/lib/bandFilters.ts` (own file, since tests mock `@/lib/bands`), export one filter for bands without genres that matches an empty list or null (`OR` of `isEmpty: true` and `equals: null`), with a comment saying that `isEmpty` alone misses null

**Checkpoint**: Image and website enrichment work as before with half the MusicBrainz requests.

---

## Phase 3: User Story 1 - Add a band without Last.fm (Priority: P1) 🎯 MVP

**Goal**: Suggestions and the name check use MusicBrainz alone, and no text mentions Last.fm.

**Independent Test**: Search for an unknown band, pick a suggestion, then type a near-miss name and get the correction, with no request to Last.fm.

### Tests

- [X] T007 [P] [US1] In `src/lib/__tests__/bandSearchMerge.test.ts`, remove the Last.fm cases and cover: suggestions only from MusicBrainz with `source: "musicbrainz"`, unchanged results with `ENABLE_EXTERNAL_BAND_SUGGEST` off, `externalUnavailable` true when MusicBrainz fails and false for zero hits
- [X] T008 [P] [US1] In `app/api/lookups.test.ts`, cover `GET /api/bands/validate`: near miss returns `correctedName`; match ignoring case has none; no match and an error both return `{ "found": false }`; `source` is `"musicbrainz"`
- [X] T009 [P] [US1] In `src/components/BandAutocomplete/BandAutocomplete.test.tsx`, remove Last.fm fixtures and check the "MusicBrainz" label

### Implementation

- [X] T010 [US1] In `src/lib/bandSearchMerge.ts`, remove the Last.fm source, its cache, cap and switch check; keep caching and failure handling for MusicBrainz as they are
- [X] T011 [US1] In `src/types/bandSearch.ts`, narrow `BandSearchSuggestionItem.source` to `"musicbrainz"`
- [X] T012 [P] [US1] In `app/api/bands/validate/route.ts`, remove the Last.fm fallback
- [X] T013 [P] [US1] In `src/components/BandAutocomplete/BandAutocomplete.tsx`, always label suggestions "MusicBrainz"
- [X] T014 [P] [US1] In `src/components/ConcertForm/ConcertForm.tsx`, change the warning to: "{name}" was not found on MusicBrainz. Are you sure the name is correct?

**Checkpoint**: User story 1 works and can be tested alone.

---

## Phase 4: User Story 2 - See genres on bands (Priority: P2)

**Goal**: New bands get genres from Wikidata, existing genres are kept, and the band page shows them.

**Independent Test**: Create a band that Wikidata knows and see its genres; enrich a band that has genres and see them unchanged.

### Tests

- [X] T015 [P] [US2] Create `src/utils/__tests__/musicbrainz-genres.test.ts` for `getArtistGenres`: preferred before normal, deprecated left out, claims without value and genres without name skipped, fallback label used, duplicates removed ignoring case, cut to 5 after that filtering. Empty result for: different matched name, no Wikidata entry, no `P136`, malformed response, error status, timeout, switch off, blank name. Image, website and genres together cause 2 MusicBrainz requests. A Wikidata 503 gives no genres and does not pause later MusicBrainz lookups
- [X] T016 [P] [US2] Create `src/lib/__tests__/bands.enrichment.test.ts` for the shared enrichment: empty and null genres are filled; existing genres are never written; the genre write carries the "without genres" filter; image and website are saved when genres fail; image-only never looks up genres; `imageEnrichedAt` is set as today. Genres are looked up after image and website
- [X] T017 [P] [US2] Create `app/api/bands/[slug]/enrich/route.test.ts`: 401 without a session, 404 for an unknown band, response with `genres` and no `lastfm`, existing genres unchanged when nothing is found, `{ "message": "No enrichment data available" }`, 500 when saving fails
- [X] T018 [P] [US2] In `app/api/bands/route.test.ts`, check that `lastfmUrl` and `bio` are ignored even when invalid (band is created, neither is written) and that the response has `genres` and no `lastfm`. When enrichment fails, the band is still created (201)
- [X] T047 [P] [US2] Create `app/band/[slug]/__tests__/page.test.tsx`: genres show without a stored Last.fm link, at most 5 are shown, no Last.fm link appears, and an admin sees `RetryEnrichButton` only when the image is missing
- [X] T049 [US2] In `app/api/bands/route.test.ts` and the existing tests for `src/lib/concerts/aiSearch.ts`, check that enrichment of a new band is scheduled through `after()`, mocking `after` from `next/server`

### Implementation

- [X] T019 [P] [US2] In `src/utils/musicbrainz.ts`, add Zod schemas for genre claims (rank, entry id) and genre names beside the suggestion schemas, without changing the image types
- [X] T020 [US2] In `src/utils/musicbrainz.ts`, add `getArtistGenres(artistName)` on the shared runner, following research.md: names must be equal after trimming and ignoring case; read `P136`; load names with `languages=en&languagefallback=1` in one request of at most 50 ids; validate both responses with Zod; use the fetch and body timeouts and the existing `User-Agent`. Do not cache an empty result. Returns 0 to 5 names and never throws. A Wikidata failure must not start the MusicBrainz cooldown or its 15-second retry
- [X] T021 [US2] In `src/lib/bands.ts`, make one enrichment function that throws, used by `enrichBandData`, which keeps catching and logging. Look up genres unless image-only. "Filled only when null or empty, with 1 to 5 names": write them with `updateMany` on the band id plus the filter from T006, separate from the image and website update. Remove the Last.fm lookup and `updateBandLastfm`. Look up genres after image and website have finished
- [X] T050 [US2] In `app/api/bands/route.ts` and `src/lib/concerts/aiSearch.ts`, start `enrichBandData` through `after()` instead of an unawaited call, as the admin routes do. Check the `after` guide in `node_modules/next/dist/docs/` first
- [X] T022 [US2] In `app/api/bands/[slug]/enrich/route.ts`, replace the route's own enrichment with the shared function and answer as in contracts/api.md
- [X] T023 [US2] In `src/lib/bands.ts` and `src/types/bandSearch.ts`, replace `lastfm` with `genres: string[]` (null becomes an empty list) and remove `lastfmUrl` and `bio` from `CreateBandInput` and `createBand`
- [X] T024 [US2] In `src/lib/validations/bands.ts` and `app/api/bands/route.ts`, drop `lastfmUrl` and `bio` from the input so that they are ignored; keep the limit of 20 genres
- [X] T025 [US2] In `src/lib/concerts/types.ts`, `src/lib/concerts/transform.ts` and `src/types/concert.ts`, remove `lastfm` from bands inside concerts
- [X] T026 [US2] In `app/band/[slug]/page.tsx`, show the first 5 `band.genres` whenever there are any, remove the Last.fm link, and show `RetryEnrichButton` only when the image is missing. Remove `.lastfmLink` from `app/band/[slug]/page.module.scss`
- [X] T027 [US2] Remove the `lastfm`, `lastfmUrl` and `bio` fixtures and assertions from `additional-branch-coverage`, `fork-logic`, `pagination`, `query-functions`, `read`, `transform` and `update` in `src/lib/__tests__/concerts/*.test.ts`

**Checkpoint**: New bands get genres, and no enrichment can erase them.

---

## Phase 5: User Story 3 - Admins find bands without genres (Priority: P3)

**Goal**: "Missing genres" replaces "Missing Last.fm" as list, count and tab.

**Independent Test**: Compare list and count with known bands, enrich one, and see it leave the list once it has genres.

### Tests

- [X] T028 [P] [US3] In `app/api/admin/auth.test.ts`, `app/api/admin/handlers.test.ts`, `app/api/admin/list-paging.test.ts` and `app/api/admin/path-values.test.ts`, replace the missing-Last.fm cases with missing genres: 401, 403 and allowed access, paging of 50 by default and 100 at most, the filter includes null, `bandsWithoutGenres` uses the same filter, and merge copies genres but neither link nor biography
- [X] T048 [P] [US3] Create `app/(protected)/admin/components/__tests__/BandManagement.test.tsx`: the "Missing genres" tab loads `/api/admin/bands/missing-genres`, shows its empty text, and sends `imageOnly: false` for single and bulk enrichment

### Implementation

- [X] T029 [US3] Create `app/api/admin/bands/missing-genres/route.ts` from the missing-Last.fm route with the filter from T006, as in contracts/api.md, and delete `app/api/admin/bands/missing-lastfm/`
- [X] T030 [P] [US3] In `app/api/admin/stats/route.ts`, replace `bandsWithoutLastfm` with `bandsWithoutGenres`, using the filter from T006
- [X] T031 [P] [US3] In `app/api/admin/bands/merge/route.ts`, stop selecting and copying `lastfmUrl` and `bio`; still copy genres when the remaining band has none
- [X] T032 [US3] In `app/(protected)/admin/components/BandManagement.tsx`, replace the tab with id `missing-genres`, label "Missing genres" and empty text "No bands missing genres". Single and bulk enrichment from this tab send `imageOnly: false`. Leave the other tabs' labels alone

**Checkpoint**: Admins can find bands without genres and enrich them.

---

## Phase 6: User Story 4 - The privacy policy names the real services (Priority: P3)

**Goal**: The policy lists the music services that are really contacted.

**Independent Test**: Read `/privacy`: Last.fm is absent; MusicBrainz, Wikidata and Wikimedia Commons are named.

- [X] T033 [US4] In `app/privacy/page.tsx`, remove the Last.fm entry and add MusicBrainz (MetaBrainz Foundation) and Wikidata / Wikimedia Commons (Wikimedia Foundation) as sources for band data: contacted by our server, band names and identifiers only, no user data. Update the policy's "last updated" date if it has one

**Checkpoint**: All user stories are done.

---

## Phase 7: Removal, Records and Final Checks

**Purpose**: Delete what nothing uses any more. Needs phases 3 to 6.

- [X] T034 Delete `src/utils/lastfm.ts`, `src/types/lastfm.ts`, `src/utils/__tests__/lastfm.test.ts` and `scripts/prefetch-lastfm.ts`; remove the export from `src/types/index.ts`
- [X] T035 Remove `ENABLE_LASTFM` from `src/utils/featureFlags.ts` (including the example in its comment) and `src/utils/__tests__/featureFlags.test.ts`, and the three Last.fm variables from `src/types/env.d.ts` and `.env.example`. Reword the suggestion comment in `.env.example`
- [X] T036 Run `yarn remove lastfm-ts-api`, which updates `package.json` and `yarn.lock`
- [X] T037 Remove remaining Last.fm mocks from `app/api/rate-limit-rollout.test.ts` and `app/api/rate-limited-handlers.test.ts`, and remaining mentions in comments of `src/utils/musicbrainz.ts` and `src/utils/setlistfm.ts`
- [X] T038 In `prisma/schema.prisma`, mark `lastfmUrl` and `bio` as deprecated in the style used for `Concert.userId`, with no other schema change. Run `yarn prisma generate` and check that `yarn prisma migrate diff` shows no database change
- [X] T039 In `src/lib/prisma.ts`, set the global `omit` for `lastfmUrl` and `bio` of `band` on both the Accelerate and the direct client. Adjust helper types to `Omit<Band, "lastfmUrl" | "bio">` in `src/lib/bands.ts`, `src/lib/concerts/transform.ts` and `src/lib/concerts/read.ts`
- [X] T040 [P] Write `docs/adr/0006-open-sources-for-music-metadata.md` from `docs/adr/template.md`: open sources only (MusicBrainz, Wikidata), why Last.fm was removed, biographies dropped, the licences (Wikidata CC0; MusicBrainz tags and genre associations CC BY-NC-SA 3.0 and therefore not used), and the open question of commercial use of the MusicBrainz API
- [X] T041 [P] Amend `.specify/memory/constitution.md`: remove Last.fm from principle VI and `ENABLE_LASTFM` from principle VII, bump to 1.1.1, set the amendment date
- [X] T042 [P] Remove Last.fm from `CLAUDE.md` (switch list), `.cursorrules`, `README.md`, `TESTING.md` (replace its mocking example with a MusicBrainz `fetch` mock) and `DESIGN.md`
- [ ] T043 [P] Replace the Last.fm label in `admin-dashboard.pen` with "Missing genres", using the Pencil tools only. If they are unavailable, leave the file and say so in the pull request
- [X] T044 Run the leftover search from `specs/013-remove-lastfm/quickstart.md` and clear every hit it does not allow. Confirm that `proxy.ts` needs no change and that no `concert-statistics` revalidation call was changed
- [X] T045 Run `yarn lint`, `yarn tsc --noEmit`, `yarn test` and `yarn build`; all pass
- [X] T046 Do the manual checks in `specs/013-remove-lastfm/quickstart.md` on a local database, including the 20-band genre check (SC-003) and screenshots of the admin tab and a band page

---

## Dependencies & Execution Order

- **Phase 1** first.
- **Phase 2** blocks user stories 2 and 3. In order: T002, T003, T004, T005. T006 is independent of them.
- **User story 1** needs only phase 1 and can run beside phase 2.
- **User story 2** needs phase 2. T019 → T020 → T021 → T022 and T050; T023 before T024 and T026. T011 and T023 both edit `src/types/bandSearch.ts`.
- **User story 3** needs T006 for list and count, and T021 for enrichment to bring genres.
- **User story 4** is independent, but must ship together with user story 2.
- **Phase 7** needs all stories. T034 → T035 → T036, and T038 → T039. T044 to T046 come last, in order.

In each story, write the tests first and see them fail.

### Parallel Examples

- **Story 1**: T007, T008 and T009 together; then T012, T013 and T014 together.
- **Story 2**: T015, T016, T017, T018 and T047 together, with T019. T049 follows T018, because both edit `app/api/bands/route.test.ts`.
- **Story 3**: T028 and T048 together; then T030 and T031 together.
- **Story 4**: beside any other story.
- **Phase 7**: T040, T041, T042 and T043 together.

---

## Implementation Strategy

**MVP**: Phase 1 and user story 1 (T001, T007 to T014). Adding a band no longer depends on Last.fm.

**Then**: phase 2 and user story 2 bring genres back, story 3 gives admins the list, story 4 corrects the policy, and phase 7 deletes the rest.

**Delivery**: One pull request with one commit or more per phase. Keep T002 separate so that the move can be reviewed as a move.

**After the release (owner)**: delete `ENABLE_LASTFM`, `LASTFM_API_KEY` and `LASTFM_SECRET` on Vercel.

---

## Phase 8: Convergence

- [X] T051 CRITICAL: Raise coverage to at least 80% for lines, functions, statements and branches in every file that fails `yarn test:coverage` in CI: `src/lib/bands.ts`, `app/(protected)/admin/components/BandManagement.tsx`, `app/band/[slug]/page.tsx` and `app/api/admin/stats/route.ts`. Test real behaviour, and neither lower the threshold nor exclude files. Run `yarn test:coverage`, not only `yarn test` per Constitution: Development Workflow, quality gates (partial)
- [X] T052 CRITICAL: In `src/utils/musicbrainz.ts`, make the artist search and artist lookup, which genres and the name check now depend on, validate the response with Zod and limit the time for reading the body (`readJsonWithTimeout`). A stalled body can hold the request slot far beyond our 10-second limit today. Do the same for the Wikidata and Commons image reads. Send the name check (`app/api/bands/validate/route.ts`) through the request slot, the one-request-per-second wait and one short 503 retry. Keep results and contracts as they are, and write the tests first per Constitution VI, FR-003 (partial)
- [X] T053 Settle the answer of the old missing-Last.fm address: the spec asks for "not found", the application answers 405 because the path falls to `/api/admin/bands/[id]`. Recommended: correct the scenario in `specs/013-remove-lastfm/spec.md` to 405, as `contracts/api.md` already says, instead of adding a route only to return 404 per US3/AC4 (contradicts)
- [X] T054 Record two approved changes that go beyond the documents: `thumb.wikimedia.org` in `next.config.mjs` and `proxy.ts`, and the 2-second 503 retry, which changes image and website lookups. Update FR-007 in `specs/013-remove-lastfm/spec.md` and the constraint "image and website results unchanged" in `specs/013-remove-lastfm/plan.md` per FR-007, plan: Constraints (unrequested)
