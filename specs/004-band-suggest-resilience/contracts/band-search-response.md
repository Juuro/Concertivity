# Contract: GET /api/bands/search

Query: `q` (string, trimmed, ≥2 chars else empty response), `limit` (int, default 10, max 50).

200 response (new shape; replaces bare array):

```json
{ "results": [ /* BandSearchResultItem[] */ ], "externalUnavailable": false }
```

- `externalUnavailable: true` only when an attempted external source failed and no external suggestions were returned. Never set when `ENABLE_EXTERNAL_BAND_SUGGEST` is off.
- Short/empty query: `{ "results": [], "externalUnavailable": false }`.
- No error details, status codes or provider names are exposed.
- Breaking change: sole consumer `BandAutocomplete` migrated in the same change.
