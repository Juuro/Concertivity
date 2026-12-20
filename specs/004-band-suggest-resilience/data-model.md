# Data Model: Resilient Band Suggestions

No persisted entities. Transient types (in `src/types/bandSearch.ts`):

- **ExternalSourceResult<T>**: `{ ok: true; items: T[] } | { ok: false }`. `ok: true` with empty `items` is a genuine zero-hit or "not attempted" (flag off / no key) and is cacheable. `ok: false` is never cached.
- **BandSearchResponse**: `{ results: BandSearchResultItem[]; externalUnavailable: boolean }`.

State rule: `externalUnavailable = (some attempted source returned ok:false) AND (no external suggestions in results)`.
