# Contract: rate-limit responses

Applies to every route that calls `enforceRateLimit`. To be copied into `API_CONTRACT.md` (global section, plus the per-route "Rate limit" lines).

## 429 — over the limit

```
HTTP/1.1 429 Too Many Requests
Content-Type: application/json
Retry-After: <n>

{ "error": "rate_limited", "retryAfterSeconds": <n> }
```

- `n` is the window length of the limit that refused the request (60 for per-minute limits, 900 for the feedback limit). A retry after `n` seconds always starts in a fresh allowance.
- Same shape on every covered route. This replaces the route-specific 429 bodies, including the plain-text `"Too many requests"` on `GET /api/venues/search` and the message bodies on `ai-search`, `from-setlist` and `feedback`.

## 503 — store unavailable on a fail-closed route

Only `POST /api/concerts/ai-search` and `POST /api/concerts/from-setlist`, only when the shared store errors or times out.

```
HTTP/1.1 503 Service Unavailable
Content-Type: application/json
Retry-After: 30

{ "error": "<route unavailable message>" }
```

| Route | Body |
|---|---|
| `ai-search` | `{ "error": "Search is unavailable right now. Please use the form below." }` (existing body) |
| `from-setlist` | `{ "error": "Adding is unavailable right now. Please add the show with the form below." }` |

Never a 429 and never `rate_limited`: the caller is not over a limit.

## 400 — anonymous request with no determinable client address

```
HTTP/1.1 400 Bad Request
Content-Type: application/json

{ "error": "client_address_unavailable" }
```

Signed-in requests with no address are served.

## Per-route limits after migration

| Route | Limits (unchanged) | Fail mode on store outage |
|---|---|---|
| `POST /api/concerts/ai-search` | user 10/min and ip 20/min | 503 |
| `POST /api/concerts/from-setlist` | user 20/min and ip 40/min | 503 |
| `POST /api/paddle/checkout` | user 10/min | in-memory fallback |
| `POST /api/paddle/subscription/sync` | user 20/min | in-memory fallback |
| `GET /api/venues/search` | ip 30/min | in-memory fallback |
| `POST /api/feedback` | ip 12 / 15 min | in-memory fallback |

Order of checks inside a route stays: session (401) → feature flag (403) → rate limit → body validation. The flag check precedes counting (FR-014).
