# Contract: `enforceRateLimit` (internal module interface)

Module: `@/lib/rate-limit`. Server-only; imported by route handlers.

```ts
export type RateLimitGroupName =
  | "external-cost"
  | "public-read"
  | "mutation"
  | "auth"
  | "feedback"

export interface RateLimit {
  max: number
  window: "60 s" | "15 m"
}

export interface RateLimitOptions {
  group: RateLimitGroupName
  /** Session user id; omit for anonymous callers. */
  userId?: string
  /** Counter namespace; required when any limit is overridden. */
  scope?: string
  /** Replace the group's limit for this route; null removes it. */
  user?: RateLimit | null
  ip?: RateLimit | null
  /** "user" (default): signed-in callers use the user limit only. "both": also check the address. */
  signedIn?: "user" | "both"
  /** Refuse with 503 instead of using the in-memory fallback when the store fails. */
  failClosed?: boolean
}

/** Returns null when the request may proceed, otherwise the response to return. */
export function enforceRateLimit(
  request: Request,
  options: RateLimitOptions
): Promise<Response | null>
```

## Behavior

0. If `ENABLE_SHARED_RATE_LIMIT` is off, run every check on the in-memory limiter (no store call, no log, never a 503).
1. Resolve the client address (first entry of `x-vercel-forwarded-for` when running on Vercel, then `x-forwarded-for`, then `x-real-ip`). IPv6 is counted per /64; an IPv4-mapped address counts as the IPv4 address.
2. Anonymous and no address → 400 `client_address_unavailable`.
3. Choose checks: signed-in with a user limit → user (plus address when `signedIn: "both"` and an address exists); otherwise address.
4. Run each check against the shared store (timeout 1500 ms).
5. Store failure (throw, `reason: "timeout"`, bad response): `failClosed` → 503 per route; otherwise run the same checks on the in-memory limiter. Log once per minute per instance, structured, no identifiers.
6. All checks run at the same time and each counts the request. Any denied check → 429, with the longest window among the denying limits as `retryAfterSeconds`.

## Test seams

- `store.ts` exports `checkStore(...)`, `hasStoreFlag()` and `StoreUnavailableError`; `enforce` tests mock this module, and `store` tests mock `@upstash/*` (never a live service).
- Fallback registry exposes `resetFallbackForTests()`.
- Route tests mock `@/lib/rate-limit` and assert the call options (group, scope, userId, failClosed).
