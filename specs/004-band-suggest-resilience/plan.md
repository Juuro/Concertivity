# Implementation Plan: Resilient Band Suggestions

**Branch**: `004-band-suggest-resilience` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

## Summary

External band suggestions (MusicBrainz, Last.fm) currently collapse every failure into `[]`, and `unstable_cache` stores that `[]` for 120s. Fix: source functions return a tagged result (`ok` vs failed); MusicBrainz retries once on 503; each source is cached separately and throws on failure so failures are never stored; the search response gains `externalUnavailable`; the dropdown shows "Suggestions temporarily unavailable" accordingly.

## Technical Context

**Language/Version**: TypeScript (strict), Node.js 22
**Primary Dependencies**: Next.js App Router (`unstable_cache`), React client component, `lastfm-ts-api`
**Storage**: N/A (Next data cache only, 120s TTL, unchanged)
**Testing**: Vitest (mocked fetch / SDK, fake timers), Testing Library for the component
**Target Platform**: Vercel serverless / browser
**Project Type**: Web application (single Next.js project)
**Performance Goals**: Failure path adds at most about 2s (one capped retry wait) (SC-005)
**Constraints**: MusicBrainz 1 req/s, shared single request slot, 2-minute global cooldown on rate limiting
**Scale/Scope**: 4 source files + 1 type file + 1 SCSS file; 1 consumer of the route

## Impact Statement (constitution workflow rule)

- **Security/privacy**: none new. Route stays unauthenticated read-only; response exposes only a boolean, no error details. No new cookies, identifiers or third parties.
- **Data model**: none. No Prisma change.
- **Concurrency/caching**: yes. Cache moves from one combined entry to one entry per source. Key includes normalized query, cap and source. Failures throw and are not stored; zero-hit successes are stored. TTL 120s unchanged. Shared (non-user) data, so no user in key.
- **External APIs**: yes. MusicBrainz gains one bounded retry (Principle VI); Last.fm gains failure signalling. Flags `ENABLE_MUSICBRAINZ`, `ENABLE_LASTFM`, `ENABLE_EXTERNAL_BAND_SUGGEST` respected unchanged.

## Constitution Check

| Principle | Status |
|---|---|
| I Security/privacy | Pass with known gap. No auth/data change. `/api/bands/search` has no rate limiter today (checked `proxy.ts` and the route); that is pre-existing and out of scope, but the retry can double upstream calls per request. Follow-up: add `createRateLimiter` by IP in a separate change. |
| II Data integrity | Pass. N/A. |
| III Type-safe, server-first | Pass. Response shape change migrates the only consumer in the same change. Typed response in `src/types/bandSearch.ts`. Verified `unstable_cache` semantics in installed Next source (a throwing callback is not stored). |
| IV Accessible UI | Pass. Notice in `role="status"` region; not an option row; existing SCSS tokens; no inline styles. |
| V Stateless | Pass. Module-level cooldown state is pre-existing; correctness of cache does not depend on it. |
| VI Resilient external APIs | Pass. Timeout kept, bounded retry with capped backoff, defined degraded state. |
| Observability (Technical Constraints) | Pass via task. Failures are logged (structured, no query text/PII) and reported to Sentry in T007/T009; distinguishable from zero-hit. |
| VII Tested, flag-gated | Pass. Regression tests per layer; fetch mocked; flags respected. |

No violations; Complexity Tracking not needed. No ADR (feature-local).

## Project Structure

### Documentation

```text
specs/004-band-suggest-resilience/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/band-search-response.md
└── tasks.md
```

### Source Code

```text
src/utils/musicbrainz.ts                              # tagged result + one 503 retry
src/utils/lastfm.ts                                   # tagged result
src/lib/bandSearchMerge.ts                            # per-source cache, externalUnavailable
src/types/bandSearch.ts                               # response + source result types
app/api/bands/search/route.ts                         # new response shape
src/components/BandAutocomplete/BandAutocomplete.tsx  # state + notice
src/components/BandAutocomplete/bandAutocomplete.scss # notice style
src/utils/__tests__/musicbrainz.test.ts (new), lastfm.test.ts
src/lib/__tests__/bandSearchMerge.test.ts (new)
src/components/BandAutocomplete/BandAutocomplete.test.tsx
```

**Structure Decision**: single Next.js project; changes stay inside existing module boundaries.

## Design Decisions

1. **Tagged result, not throw, at the adapter boundary.** `{ ok: true, artists } | { ok: false }`. The cache wrapper converts `ok: false` into a throw so `unstable_cache` skips storing.
2. **Retry before cooldown.** On first 503, wait `min(retry-after, 2s)` (default 1s) and retry once while bypassing the cooldown check. Set `globalRateLimitUntil` only if the retry also returns 503. Cooldown active at entry returns `ok: false` without a request.
3. **Per-source cache.** Avoids storing a partial outcome that would hide a failure (spec edge case).
4. **Flag semantics.** `externalUnavailable = anyAttemptedSourceFailed && noExternalSuggestions`. Source disabled by flag or missing API key is "not attempted", never a failure.
5. **Observability.** Adapters log a structured warning on failure (source, status/kind, retry count) and the cache layer reports unexpected failures to Sentry (`@sentry/nextjs`, as in `src/lib/venues.ts`) without query text.
6. **SC-005 scope.** The 2s bound applies to the 503 retry path. Timeouts are not retried and keep the existing request timeout.
7. **Retry timing.** The retry wait replaces the 1.1s inter-request interval wait for that request; `nextAllowedRequestAt` is updated after the retry attempt.
8. **Retry holds the request slot (review fix).** The suggest attempt, retry wait included, runs inside the shared MusicBrainz request slot, so a retry can never overlap another request and break the 1 req/s limit.
9. **Fail fast after non-503 failures (review fix).** Suggest uses a 4s timeout (not 10s). A timeout, network error or non-503 error status arms a separate 15s `suggestFailureUntil` so keystrokes don't each queue a slow attempt now that failures aren't cached. It does not pause enrichment calls.
10. **Lenient parsing (review fix).** Malformed artist entries are skipped; the response fails only if entries exist and none are usable.
11. **Client tolerates the legacy array body** for tabs loaded before a deploy.
12. **Hard break of the response shape** (`{ results, externalUnavailable }`); only `BandAutocomplete` consumes it.
