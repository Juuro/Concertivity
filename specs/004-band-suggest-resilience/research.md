# Research: Resilient Band Suggestions

## R1: Does `unstable_cache` store a throwing callback?
- **Decision**: Throw from the cached callback on failure.
- **Rationale**: In `node_modules/next/dist/server/web/spec-extension/unstable-cache.js`, the entry is written via `cacheNewResult` only after the callback resolves; a rejection propagates to the caller and nothing is stored. Stale-revalidation rejections are caught and leave the old entry.
- **Alternatives**: Sentinel `null` return plus manual invalidation (`revalidateTag`): rejected, more moving parts. Skipping `unstable_cache` for failures: impossible, the wrapper decides after the callback.

## R2: Retry vs. global cooldown
- **Decision**: Retry once before arming the 2-minute cooldown; arm it only when the retry fails.
- **Rationale**: Today the first 503 arms the cooldown, so any retry would short-circuit.
- **Alternatives**: Retry through the cooldown check with an override flag: same effect, more state.

## R3: Retry wait
- **Decision**: Parse `retry-after` (seconds), default 1s, clamp to [1s, 2s].
- **Rationale**: Honors the source hint while bounding dropdown latency (SC-005). The 300ms debounce plus stale-response handling already exist client side.
- **Alternatives**: Exponential backoff: rejected, only one retry allowed.

## R4: Per-source vs combined cache
- **Decision**: Per source.
- **Rationale**: A combined entry cannot be both "stored" and "reflects a failure"; a throw on partial failure would also discard the good half.
- **Alternatives**: Combined entry with a `failed` field: would cache the failure for 120s.

## R5: Response shape
- **Decision**: `{ results, externalUnavailable }`, no compatibility shim.
- **Rationale**: Only `BandAutocomplete` (and its test) call the route; constitution III requires consumers be migrated in the same change.
