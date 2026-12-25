# Contract

Response shapes: `specs/008-shared-rate-limit-helper/contracts/rate-limit-responses.md`.

An anonymous request with no determinable address gets `400 {"error":"client_address_unavailable"}`, including on the sign-in paths.

Group defaults (feature 008): `external-cost` 20 per user / 30 per address, `public-read` 60 per address, `mutation` 60 per user / 120 per address, `auth` 10 per address, all per 60 s. Routes without their own counter share one per group and caller.

**Rolled-out routes** (in-memory fallback on store outage)

| Endpoint | Group | Counted by |
|---|---|---|
| `GET /api/bands/search` (queries of 2+ characters); own counter, 60 / 60 s per user, 30 / 60 s per IP | `external-cost` | user, else IP |
| `GET /api/bands/[slug]/enrich` | `external-cost` | user |
| `GET /api/concerts`, `GET /api/festivals/search` | `public-read` | IP |
| `GET /api/bands/validate`, `GET /api/festivals/validate` (session required) | `public-read` | IP |
| `POST /api/bands`, `PUT /api/bands/[slug]`, `DELETE /api/bands/orphans` | `mutation` | user |
| `POST /api/concerts`, `GET`/`PUT`/`DELETE /api/concerts/[id]` | `mutation` | user |
| `PUT /api/user/profile`, `DELETE /api/user/account`, `GET /api/user/export` | `mutation` | user |

Session-only routes answer `401` before anything is counted.

**Sign-in system** (`POST /api/auth/*`, counted by IP). Better Auth's own limiter is switched off for exactly these paths; all other auth paths keep its defaults.

| Path | Window | Max | Counter |
|---|---|---|---|
| `/sign-in/*`, `/sign-up/*`, `/reset-password` | 60 s | 10 | shared |
| `/request-password-reset` | 60 s | 3 | own |
| `/send-verification-email` | 60 s | 3 | own |

When the in-memory fallback holds 5000 counters, sign-in counters drop the oldest; all other groups refuse new keys.

`POST /api/bands` answers `409` with `{ error, band: { id, name, slug } | null }` for an existing band.
