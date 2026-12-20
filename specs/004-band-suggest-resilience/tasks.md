---

description: "Task list for resilient band suggestions"
---

# Tasks: Resilient Band Suggestions

**Input**: Design documents from `/specs/004-band-suggest-resilience/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/band-search-response.md
**Tests**: Included. Constitution Principle VII requires Vitest regression tests; external APIs are mocked, never live.
**Organization**: By user story. Paths are repo-root relative. Use `yarn` only.

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [X] T001 Add types in `src/types/bandSearch.ts`: `ExternalSourceResult<T> = { ok: true; items: T[] } | { ok: false }` and `BandSearchResponse = { results: BandSearchResultItem[]; externalUnavailable: boolean }`

## Phase 2: Foundational (blocks all stories)

**Purpose**: adapters must distinguish failure from zero hits before anything else can work.

- [X] T002 [P] Change `searchMusicBrainzArtists` in `src/utils/musicbrainz.ts` to return `ExternalSourceResult<{ mbid: string; name: string }>`: success (including zero hits) → `{ ok: true, items }`; timeout/network error, non-OK status, 503 and active `globalRateLimitUntil` cooldown → `{ ok: false }`; blank query or `limit <= 0` → `{ ok: true, items: [] }`. Keep existing 503 cooldown arming for now. Do not touch `searchMusicBrainzArtist` (enrichment, still throws).
- [X] T003 [P] Change `searchLastFmArtists` in `src/utils/lastfm.ts` to return `ExternalSourceResult<LastFmArtistSearchHit>`: SDK error, rate-limit cooldown → `{ ok: false }`; `ENABLE_LASTFM` off, missing `LASTFM_API_KEY`, blank query, no matches → `{ ok: true, items: [] }`. Update its doc comment.
- [X] T004 [P] Update existing Last.fm suggest tests in `src/utils/__tests__/lastfm.test.ts` for the tagged result: error → `{ ok: false }`, no matches → `{ ok: true, items: [] }`, disabled/no key → `{ ok: true, items: [] }`
- [X] T005 [P] Create `src/utils/__tests__/musicbrainz.test.ts` (mock global `fetch`, `vi.useFakeTimers`): zero hits → `{ ok: true, items: [] }`; non-503 error status → `{ ok: false }`; fetch rejection → `{ ok: false }`; cooldown active → `{ ok: false }` with no fetch call

**Checkpoint**: both adapters expose tagged results.

## Phase 3: User Story 1 - Failures are not remembered (P1) 🎯 MVP

**Goal**: A failed lookup is never cached; a genuine zero-hit still is.
**Independent Test**: fail once for "metallica", succeed next; second call returns real suggestions. Zero-hit twice makes one source call.

- [X] T006 [US1] In `src/lib/bandSearchMerge.ts` replace the combined `fetchExternalBandSuggestionsCached` with two `unstable_cache` wrappers (keys `band-search-mb-suggestions`, `band-search-lastfm-suggestions`, `revalidate: 120`) whose callbacks throw when the adapter returns `{ ok: false }` and otherwise return `items`. Key args: normalized query + cap (+ nothing user-specific).
- [X] T007 [US1] In `src/lib/bandSearchMerge.ts` rewrite `loadExternalSuggestions` to call each wrapper in try/catch (MusicBrainz always when `ENABLE_EXTERNAL_BAND_SUGGEST` on; Last.fm only when `ENABLE_LASTFM` on), returning `{ mb, lf, failed: boolean }` where `failed` is true if any attempted source threw. On each caught failure emit a structured `console.warn` (source name, outcome `unavailable`; no query text, no response body) and, for non-503 unexpected failures, `Sentry.captureException` (`@sentry/nextjs`, pattern in `src/lib/venues.ts`) with no PII in the payload (FR-014).
- [X] T008 [US1] Create `src/lib/__tests__/bandSearchMerge.test.ts`: mock `next/cache` `unstable_cache` with an in-memory store that mirrors Next (stores only resolved values), mock adapters and `@/lib/bands`. Cases: failure then success for same query refetches (no stale `[]`); zero-hit success is served from cache on repeat; one source fails while the other succeeds keeps the good results and caches only the good source

**Checkpoint**: US1 verifiable via unit tests alone.

## Phase 4: User Story 2 - One retry on 503 (P2)

**Goal**: One capped wait-and-retry on a MusicBrainz 503 before giving up.
**Independent Test**: 503 then 200 yields items; 503 twice yields `{ ok: false }` after exactly 2 fetches.

- [X] T009 [US2] In `searchMusicBrainzArtists` (`src/utils/musicbrainz.ts`): on a 503, read the `retry-after` header (seconds), wait `clamp(value, 1000ms, 2000ms)` (default 1000ms when missing/invalid) via `sleep`, then repeat the request exactly once while bypassing the cooldown check. Arm `globalRateLimitUntil` (existing `GLOBAL_RATE_LIMIT_COOLDOWN`) only if the retry also returns 503. Make no third attempt. The retry wait replaces the 1.1s interval wait for that request: do not also call `waitForNextRequestWindow` before the retry, and set `nextAllowedRequestAt = Date.now() + MIN_REQUEST_INTERVAL` after the retry attempt. Log a structured `console.warn` on the retry and on final failure (source, status, attempt number; no query text) (FR-014).
- [X] T010 [US2] Extend `src/utils/__tests__/musicbrainz.test.ts` (fake timers): 503→200 returns items and arms no cooldown; 503→503 returns `{ ok: false }`, exactly 2 fetches, cooldown armed; `retry-after: 1` waits about 1000ms; `retry-after: 30` is capped to 2000ms; `retry-after: 0` is raised to 1000ms; missing header waits 1000ms; two concurrent calls that both get 503 each make at most 2 fetches (no extra retries); on final failure a warning is logged without the query text

**Checkpoint**: US1 + US2 work at the adapter level.

## Phase 5: User Story 3 - Tell the user (P2)

**Goal**: API exposes `externalUnavailable`; dropdown shows the right copy.
**Independent Test**: mocked failing response shows "Suggestions temporarily unavailable"; healthy zero-hit shows "No bands found."

- [X] T011 [US3] In `src/lib/bandSearchMerge.ts` change `searchBandsWithSuggestions` to return `BandSearchResponse`: `externalUnavailable = failed && mb.length === 0 && lf.length === 0`, using the `loadExternalSuggestions` output. When `ENABLE_EXTERNAL_BAND_SUGGEST` is off return `externalUnavailable: false`. `mergeBandSearchResults` signature unchanged.
- [X] T012 [US3] Update `app/api/bands/search/route.ts` to return `BandSearchResponse` per `contracts/band-search-response.md`; short/empty query returns `{ results: [], externalUnavailable: false }`
- [X] T013 [US3] Extend `src/lib/__tests__/bandSearchMerge.test.ts`: flag false when flag off; true when MusicBrainz fails and Last.fm returns nothing; false when one fails but another returns suggestions; true when one fails and the other returns zero hits with no local match; local DB results always returned
- [X] T014 [US3] In `src/components/BandAutocomplete/BandAutocomplete.tsx`: parse the new `{ results, externalUnavailable }` body; add `externalUnavailable` state, reset on every new search, on short query and on fetch error; keep existing selected-band filtering. Empty results + flag: render `<span>Suggestions temporarily unavailable</span>` in place of "No bands found." (keep the create-band button). Results + flag: render a non-option `<li role="presentation">` notice after the options (not counted in `searchResults`, so Arrow/Enter/Escape indexes are unchanged). Announce the notice by calling the existing `announce("Suggestions temporarily unavailable")` when the flag becomes true for a completed search (FR-008). No hardcoded styles.
- [X] T015 [P] [US3] Add `.band-autocomplete__unavailable` notice styles in `src/components/BandAutocomplete/bandAutocomplete.scss` using existing SCSS tokens only (no inline styles, no `!important`, visible contrast)
- [X] T016 [US3] Update `src/components/BandAutocomplete/BandAutocomplete.test.tsx` fetch mocks to the new response shape and add cases: empty + flag shows "Suggestions temporarily unavailable" and not "No bands found."; results + flag shows results and the notice; healthy zero-hit shows "No bands found."; `announce` is called with the unavailable text when the flag is set and not when it is unset; Arrow/Enter/Escape and Enter-to-create still work with the notice visible

## Phase 6: Polish

- [X] T017 Grep for any other consumer of `/api/bands/search`, `searchBandsWithSuggestions`, `searchMusicBrainzArtists`, `searchLastFmArtists` (e.g. `src/lib/concerts/aiSearch.ts`) and migrate them to the new shapes
- [X] T018 Confirm in `specs/004-band-suggest-resilience/plan.md` that the rate-limiter gap on `/api/bands/search` is recorded as a follow-up (no code change here). Then run `yarn lint`, `yarn test`, `yarn build`; fix failures
- [ ] T019 Walk through `specs/004-band-suggest-resilience/quickstart.md` manual steps (check no dev server already running first)

## Dependencies & Order

- Phase 1 → Phase 2 → US1 → US2 → US3 → Polish.
- T002 and T003 touch different files ([P]); T004/T005 follow their adapters. T009 edits the same function as T002, so it follows it. T006/T007/T011 share `bandSearchMerge.ts` and run in order. T014 follows T012 (shape) and T016 follows T014. T015 is parallel with T014.
- US1 is the MVP: after T008 failures are no longer cached even before retry or UI work. US2 and US3 each add value independently of one another once Phase 2 is done (US3's UI depends only on T011/T012).

## Parallel Example

After T001: run T002 and T003 together; then T004 and T005 together. During US3: T015 alongside T014.

## Implementation Strategy

1. MVP: Phases 1–3 (stop caching failures).
2. Add retry (US2).
3. Add API flag and dropdown notice (US3).
4. Polish and full gate.

## Phase 7: Convergence

- [X] T020 Ignore stale search responses in `src/components/BandAutocomplete/BandAutocomplete.tsx`: in the debounced search effect add an `AbortController` (or a `cancelled` flag) cleaned up in the effect's return, pass `signal` to `fetch`, skip all state updates (`setSearchResults`, `setExternalUnavailable`, `setIsOpen`, `setIsSearching`) for an aborted/superseded request, and ignore `AbortError` without logging. Add a test in `src/components/BandAutocomplete/BandAutocomplete.test.tsx` where the first query's response resolves after the second query's and must not overwrite the newer results or the unavailable flag, per spec Edge Cases "User keeps typing" (partial)
- [X] T021 [P] Add a route test `app/api/bands/search/route.test.ts` (mock `@/lib/bandSearchMerge`): a query shorter than 2 chars returns `{ results: [], externalUnavailable: false }` without calling the service; a valid query returns the service's `{ results, externalUnavailable }` body unchanged; `limit` is capped at 50, per FR-005 and `contracts/band-search-response.md` (partial)
- [X] T022 [P] Extend the keyboard test in `src/components/BandAutocomplete/BandAutocomplete.test.tsx` ("external suggestions unavailable" block): with the unavailable notice visible, Escape clears the term and closes the list, and with no results Enter-to-create still calls `onCreateBand`, per FR-008 and US3/AC4 (partial)
- [X] T023 [P] Record the Last.fm error-code decision: add an Edge Cases bullet to `specs/004-band-suggest-resilience/spec.md` stating Last.fm "not found"/"invalid resource" (codes 6/7) count as a genuine zero-hit, not an outage, since `searchLastFmArtists` now returns `{ ok: true, items: [] }` for them, per plan: source result semantics (unrequested)

## Phase 8: Convergence

- [X] T024 CRITICAL: Validate `/api/bands/search` query input with Zod in `app/api/bands/search/route.ts` (`q` trimmed string, `limit` coerced to an integer clamped to 1..50 with default 10, so `?limit=abc` no longer yields `NaN` and a 500 from Prisma `take`); extend `app/api/bands/search/route.test.ts` with `limit=abc`, `limit=0` and `limit=-5` cases, per Constitution I (external input validated) (contradicts)
- [X] T025 CRITICAL: Validate the MusicBrainz suggest response with a Zod schema in `searchMusicBrainzArtists` (`src/utils/musicbrainz.ts`): `artists` must be an array of items with string `id` and `name`; a malformed body returns `{ ok: false }` with a structured warning (no body or query text) instead of throwing or passing `undefined` names into the merge step; add cases to `src/utils/__tests__/musicbrainz.test.ts` (non-array `artists`, item without `name`), per Constitution VI (third-party responses validated) and FR-001/FR-014 (partial)
