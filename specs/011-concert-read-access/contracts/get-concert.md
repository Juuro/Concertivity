# Contract: `GET /api/concerts/[id]`

| Case | Status | Body |
|---|---|---|
| No session | 401 | `{ "error": "Unauthorized" }` |
| Over the limit | 429 | Standard `enforceRateLimit()` response |
| Unknown id, or caller did not attend | 404 | `{ "error": "Concert not found" }` |
| Caller attended | 200 | `TransformedConcert` with the caller's `attendance` |

Checks run in this order: session, limit, lookup.
