# Research: Shared rate-limit store and enforcement helper

All Technical Context items are resolved; no open clarifications. Library facts come from the `@upstash/ratelimit` docs (Context7, `/websites/upstash_redis_sdks_ratelimit-`).

## R1. Counter library and algorithm

- **Decision**: `@upstash/ratelimit` with `Ratelimit.slidingWindow(max, window)` on an `@upstash/redis` HTTP client.
- **Rationale**: HTTP/REST, no connection pooling, built for serverless. Sliding window satisfies the "no double burst at window boundary" edge case. `limit()` returns `success`, `reset` (ms epoch) and `reason`. `reason` gives the timeout signal. `reset` is not used for `Retry-After`: after `reset` a sliding window still weighs the previous window, so a retry could be refused again; the wait is the full window length instead (R10).
- **Alternatives**: Postgres counter table (rejected in ADR 0004: attack traffic hits the primary DB); Vercel Runtime Cache (per-region, not a global counter); hand-rolled Lua on Redis (more code and tests for no gain).

## R2. Key layout and privacy

- **Decision**: one `Ratelimit` instance per `(group, scope, kind, max, window)`, cached at module level, with prefix `rl:<group>[:<scope>]:<kind>` and identifier `u:<userId>` or `ip:<hmac>`. IP identifiers are `HMAC-SHA256(ip, RATE_LIMIT_HASH_SECRET)` truncated to 32 hex chars. A sliding window reads the current and the previous window, so the library keeps each key for twice the window plus one second after the last request (about 31 minutes for the 15-minute group). The privacy policy states this.
- **Rationale**: a plain hash of an IPv4 address is trivially reversible by enumeration, so the issue's `hash(ip)` is implemented as a keyed hash. A dedicated secret avoids reusing the auth secret. Scope in the prefix stops two routes with different limits from sharing a counter.
- **Alternatives**: unsalted SHA-256 (reversible); reusing `BETTER_AUTH_SECRET` (secret reuse across purposes).

## R3. Store time budget and failure detection

- **Decision**: library `timeout: 1500` ms. A store failure is any of: thrown error, `reason === "timeout"`, or a malformed response.
- **Rationale**: the library's default timeout is 5 s and its timeout result is `success: true` (fail open), which would bypass the AI fail-closed rule, so the helper checks `reason` itself. 1500 ms keeps a slow store well under the route timeouts while allowing for normal EU round trips.
- **Alternatives**: own `Promise.race` timer (duplicates what the library offers); 5 s default (a slow store would stall every limited request).

## R4. Blocked-identifier cache

- **Decision**: keep the library's default per-instance `ephemeralCache`.
- **Rationale**: once an identifier is over its limit it stays blocked until `reset`, so answering from memory is correct and saves Redis calls during a flood. It is an optimization, not a correctness dependency.

## R5. Fallback limiter

- **Decision**: reuse `createRateLimiter` from `src/lib/rateLimit.ts`, one instance per `(group, scope, kind)` created lazily. It already fails closed when its map is full, which removes the venue-search fail-open.
- **Rationale**: no new fallback code; spec FR-011 and FR-012 are met by deleting the three copies and keeping this one.
- **Note**: `Retry-After` in fallback mode is computed from the window start approximated as the full window length (the in-memory limiter exposes only allow/deny). Acceptable for a degraded path.

## R6. Client address

- **Decision**: first entry of `x-vercel-forwarded-for`, then `x-forwarded-for`, then `x-real-ip`; empty or missing is "no address". On Vercel all three are set by the platform and overwrite anything the client sends (Vercel request-headers docs); `x-vercel-forwarded-for` is read only when `VERCEL` is set. `x-vercel-forwarded-for` comes first because a proxy placed in front of Vercel replaces `x-forwarded-for` but not that header.
- **Rationale**: matches current behavior minus the `"anonymous"` default. Spoofing of these headers is a platform concern already covered by the edge layer (#452).

## R7. Feature flag and unconfigured store

- **Decision**: `ENABLE_SHARED_RATE_LIMIT`, off by default (constitution VI, `CLAUDE.md` flag rules). Flag off: in-memory limiter for every route, silently, AI routes not fail-closed (today's behavior). Flag on: all of `KV_REST_API_URL`, `KV_REST_API_TOKEN` and `RATE_LIMIT_HASH_SECRET` must be present, else a store failure (AI fail closed, others fall back, log throttled), in every environment.
- **Rationale**: the Marketplace variables already exist in the environment, so without a flag the store would turn on at merge, before the privacy policy update (PR #456) is live. Tests and development need no Redis because the flag is off.

## R8. Environment variables

- **Decision**: read `KV_REST_API_URL` and `KV_REST_API_TOKEN` (the names the Vercel Marketplace Upstash integration injects, as seen in `.env.local`) and a new `RATE_LIMIT_HASH_SECRET`; document all three in `.env.example`.
- **Not used**: `KV_REST_API_READ_ONLY_TOKEN` (read-only, cannot increment counters), `KV_URL` and `REDIS_URL` (TCP/TLS connection strings; the HTTP client needs the REST URL).
- **Rationale**: no `UPSTASH_REDIS_*` names exist in the project, so the store passes `url` and `token` to `new Redis({ url, token })` explicitly instead of `Redis.fromEnv()`.
- **Check**: the same variables must exist in the Vercel project for Production and Preview (task T034).

## R9. Client-visible body change

- **Finding**: `FeedbackModal` and the from-setlist add handler print the server `error` string to the user. A unified body would show the raw code `rate_limited`. `ai-search` and `venues/search` clients only check status.
- **Decision**: map `rate_limited` and the 503 case to friendly messages in those two handlers.

## R10. Retry wait

- **Decision**: `retryAfterSeconds` and `Retry-After` equal the window length of the limit that refused the request (60 or 900 seconds).
- **Rationale**: the library's `reset` is the end of the current window bucket; the sliding-window estimate still counts part of the previous bucket, so waiting only until `reset` can be refused again. A full window always clears it, and matches the `Retry-After: 60` and `900` the routes send today.
- **Alternative**: compute the exact moment the estimate drops under the limit (needs extra Redis reads; not worth it).

## R11: Review follow-ups kept as designed (2026-12-22)

- **Wait time is the full window (R10 stands).** A review suggested returning the store's remaining time instead. A sliding window can still refuse a request right after the store's `reset`, so a shorter wait makes honest clients retry into another 429. The cost is a longer wait than strictly needed.
- **A refused request still counts against every limit that applies.** With `signedIn: "both"` the user and address checks run at the same time, so one store timeout bounds the wait (two checks one after the other could wait about 3 s on a degraded store) and a request is never counted twice after a partial failure. The cost: a request refused on one limit also spends the other. Checking all counters before spending any would need an extra store round trip per request on the two AI routes. Accepted.
- **The failure log is throttled per group and scope**, once a minute on each instance, so a failure on one route cannot hide a failure on another.
- **Client address headers.** `x-vercel-forwarded-for` is read only when `VERCEL` is set. `x-forwarded-for` and `x-real-ip` are read everywhere, as before. A self-hosted deployment needs a proxy in front that overwrites `x-forwarded-for`; there is no trusted-proxy setting. Hex IPv4-mapped IPv6 (`::ffff:c000:0201`) is converted to its IPv4 address.
- **Address-less anonymous callers still get 400** (clarification Q2). `yarn dev` and Vercel both supply a forwarding header; the feedback form now shows a plain message instead of the raw code.
- **IPv6 is counted per /64.** One subscriber normally holds a whole /64, so full-address keys would give a caller unlimited buckets.
- **The fallback follows the store's rule.** It also counts every check and reports the longest wait among the refusing limits, so a retry after the reported wait is not refused again by a longer limit.
- **Venues search stays address-only.** A signed-in caller with no determinable address gets the same 400 as an anonymous one, because the route has no user limit (clarification Q2 applies to routes that have one). Both `yarn dev` and Vercel supply a forwarding header, so this only shows behind a proxy that strips them. Adding a user limit to a public read route, or resolving the session before the limit, was judged out of scope.
- **The 400 for an address-less anonymous request applies with the flag off too.** Before this change such callers shared one `"anonymous"` bucket, which let a caller who sends no address ride a shared limit; the issue's brief says to reject them. A pull request description that says "with the flag off, every route behaves as before" should list this one exception. Tested in `enforce.test.ts`.
- **T040 is localized.** `PaddleCheckoutButton` shows the German wait message (`Zu viele Versuche. Bitte versuche es in etwa 15 Minuten erneut.`) when `localeDe` is set.
