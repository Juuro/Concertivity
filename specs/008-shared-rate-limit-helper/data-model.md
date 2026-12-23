# Data Model: Shared rate-limit store and enforcement helper

No relational schema change and no Prisma migration. The only persisted state is short-lived counters in the shared store.

## RateLimitGroup (static configuration, in code)

| Field | Type | Notes |
|---|---|---|
| `name` | `"external-cost" \| "public-read" \| "mutation" \| "auth" \| "feedback"` | Closed union |
| `user` | `Limit \| null` | Per-user limit; `null` means the group never keys by user |
| `ip` | `Limit \| null` | Per-address limit |
| `Limit` | `{ max: number; window: "60 s" \| "15 m" }` | Window as accepted by the store library |

Defaults (spec table):

| Group | user | ip |
|---|---|---|
| external-cost | 20 / 60 s | 30 / 60 s |
| public-read | none | 60 / 60 s |
| mutation | 60 / 60 s | 120 / 60 s |
| auth | none | 10 / 60 s |
| feedback | none | 12 / 15 m |

## RouteOverride (per call)

| Field | Type | Notes |
|---|---|---|
| `scope` | `string` | Counter namespace; required whenever limits are overridden |
| `user` / `ip` | `Limit \| null` | Replaces the group value; `null` removes it |
| `signedIn` | `"user" \| "both"` | Default `"user"` (Q1); `"both"` keeps today's two-limit behavior (Q4) |
| `failClosed` | `boolean` | Default `false`; `true` for `ai-search`, `from-setlist` |

Validation: if `user` is `null` the caller is always keyed by address; if both are `null` the config is invalid and fails at module load in tests.

## Counter (shared store)

| Part | Value |
|---|---|
| Key | `rl:<group>[:<scope>]:<kind>:<identifier>:<window bucket>` (library-managed) |
| `kind` | `u` (user) or `ip` |
| `identifier` | user id, or 32 hex chars of `HMAC-SHA256(ip)` |
| Value | request count (library-managed sliding window) |
| TTL | window length |
| Never stored | raw IP, session, email, request content |

## Decision (in-process result of `enforceRateLimit`)

States: `allowed` → returns `null`; `limited` → 429 response; `store-unavailable` + `failClosed` → 503 response; `no-address` (anonymous only) → 400 response. Store failure without `failClosed` re-evaluates with the in-memory limiter and then resolves to `allowed` or `limited`.

## Fallback counter (in memory, per instance)

Map of `key → { count, resetAt }`, key `<group>[:<scope>]:<kind>:<identifier>`, capped at 5000 entries, rejects new keys when full. Lost on restart; used only while the store is unavailable.
