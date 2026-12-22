# Implementation Plan: Shared rate-limit store and enforcement helper

**Branch**: `008-shared-rate-limit-helper` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/008-shared-rate-limit-helper/spec.md`

## Summary

Add one `enforceRateLimit()` helper, gated by the off-by-default `ENABLE_SHARED_RATE_LIMIT` flag and backed by a shared Upstash Redis sliding-window counter (ADR 0004). Routes name a rate-limit group; the group config supplies limits and key policy. The helper returns either `null` (proceed) or a ready `NextResponse` (429, or 503 for fail-closed AI routes during a store outage). On store error or timeout it falls back to the existing in-memory limiter for that request. Six routes migrate onto it with their current limits, the three copied limiter implementations are deleted, and the 429 contract is documented.

## Technical Context

**Language/Version**: TypeScript (strict), Node.js 22, Next.js `~16.4.5` App Router route handlers (Node runtime)

**Primary Dependencies**: new `@upstash/ratelimit` and `@upstash/redis` (MIT, HTTP-based, serverless-safe); existing `@sentry/nextjs`, `zod`

**Storage**: Upstash Redis (EU region, Vercel Marketplace). Keys hold only a counter and TTL. No Prisma/PostgreSQL change.

**Testing**: Vitest (`yarn test`); the Upstash client is mocked, never called live

**Target Platform**: Vercel Functions (Fluid Compute, Node runtime)

**Project Type**: web-service (Next.js app)

**Performance Goals**: one Redis round trip per limited request; store time budget 1500 ms (see research R3)

**Constraints**: store failure never takes the API down; AI routes never run unchecked; no raw IP or user data in the store, logs or Sentry

**Scale/Scope**: 6 routes migrated, 5 groups, 1 helper, 2 small client message mappings

## Constitution Check

*GATE: passes before research and after design.*

| Principle | Result |
|---|---|
| I Security/privacy | Pass. Counter keys hold HMAC-hashed IP or user id only, TTL = twice the window plus one second (a sliding window needs the previous window too). No PII in logs/Sentry. Anonymous no-IP requests refused (closes the `"anonymous"` bucket bypass). Session verification stays in each route. The privacy-policy and sub-processor update is PR #456; the off-by-default flag keeps the store dark in production until that PR is live. |
| II Data integrity | Pass. No schema change, no migration. |
| III Type-safe, server-first | Pass. Typed group config, strict types, `@/*` imports. Response body is a typed contract. |
| IV UI | Pass. Only two toast/error message mappings change; no new styling. |
| V Stateless | Pass with note. Shared state lives in Redis. The in-memory limiter is retained only as the store-outage degradation path (ADR 0004), never as the primary counter. See Complexity Tracking. |
| VI External integration | Pass. Upstash sits behind one module (`src/lib/rate-limit/store.ts`), has a timeout, a defined fallback, and is server-side only (no CSP change). Gated by the off-by-default `ENABLE_SHARED_RATE_LIMIT` flag; with the flag off the in-memory limiter is used. |
| VII Tested, flag-gated | Pass. Vitest coverage for every spec scenario; AI feature flag keeps gating before counting. New flag `ENABLE_SHARED_RATE_LIMIT` (off by default) and env vars documented in `.env.example`. |

**Impact statements**

- **Security/privacy**: new sub-processor (Upstash, EU). Privacy policy and sub-processor list must be updated before production enablement. Stored: `hash(ip)` / `userId` plus counter.
- **Data model**: none.
- **Concurrency/caching**: sliding-window counters are atomic in Redis; per-instance "blocked" cache is an optimization only.
- **External APIs**: one new server-side integration (Upstash). No CSP change.

## Project Structure

### Documentation (this feature)

```text
specs/008-shared-rate-limit-helper/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── rate-limit-responses.md
│   └── enforce-rate-limit.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks, not created here
```

### Source Code (repository root)

```text
src/lib/rate-limit/
├── groups.ts            # typed group config + per-route overrides
├── store.ts             # Upstash client + cached Ratelimit instances (only file importing @upstash/*)
├── fallback.ts          # in-memory fallback registry, wraps createRateLimiter
├── clientIp.ts          # client address extraction + HMAC hashing
├── enforce.ts           # enforceRateLimit()
├── responses.ts         # 429 / 503 / no-address response builders
├── index.ts             # public exports
└── __tests__/           # enforce, groups, clientIp, store-failure tests

src/lib/rateLimit.ts     # kept: in-memory fallback primitive; clientIpFrom removed
app/api/concerts/ai-search/route.ts          # migrate
app/api/concerts/from-setlist/route.ts       # migrate
app/api/feedback/route.ts                    # migrate, delete copied limiter
app/api/venues/search/route.ts               # migrate, delete copied limiter
app/api/paddle/checkout/route.ts             # migrate
app/api/paddle/subscription/sync/route.ts    # migrate
src/components/FeedbackModal/FeedbackModal.tsx                       # map rate_limited
src/components/ConcertMemoryAssistant/ConcertMemoryAssistant.tsx     # map rate_limited / 503 on add
API_CONTRACT.md, .env.example, CLAUDE.md (flag list)
src/utils/featureFlags.ts                    # add ENABLE_SHARED_RATE_LIMIT
docs/privacy or sub-processor page                                    # separate PR, production gate
```

**Structure Decision**: single Next.js project. New code lives in a new directory `src/lib/rate-limit/` (kebab-case, so it does not collide with the existing `src/lib/rateLimit.ts` module). Only `store.ts` imports the Upstash packages, so the vendor can be swapped or mocked behind one boundary.

## Design Decisions

1. **Helper shape**: `enforceRateLimit(request, { group, userId?, scope?, failClosed? }): Promise<NextResponse | null>`. The route already resolves the session, so the caller passes `userId`; the helper does no session lookup. Usage: `const limited = await enforceRateLimit(...); if (limited) return limited`.
2. **Key policy** (spec FR-004, Q1/Q4): per group, a `user` limit and/or an `ip` limit. If the group has a user limit and `userId` is present, the caller is counted by user only, unless the route's override sets `signedIn: "both"`, in which case the user and the address are both checked. Otherwise the caller is counted by address. Groups with no user limit (`public-read`, `auth`, `feedback`) always key by address.
3. **Per-route overrides** keep current limits. A route that overrides a limit passes a `scope` (e.g. `ai-search`) so its counters do not mix with other routes in the same group.

   | Route | Group | Effective limits (today, kept) | Signed-in rule |
   |---|---|---|---|
   | `ai-search` | external-cost | user 10/min, ip 20/min | both |
   | `from-setlist` | external-cost | user 20/min, ip 40/min | both |
   | `paddle/checkout` | mutation | user 10/min, no ip limit | user only |
   | `paddle/subscription/sync` | mutation | user 20/min, no ip limit | user only |
   | `venues/search` | public-read | ip 30/min | n/a (ip only) |
   | `feedback` | feedback | ip 12 / 15 min | n/a (ip only) |

4. **Store failure**: error, thrown exception, or the library's `reason: "timeout"` all count as a store failure. Non-AI routes use the in-memory limiter with the same limits; `ai-search` and `from-setlist` pass `failClosed: true` and get a 503. Failure logging is throttled (once per minute per instance), structured, and carries only group, scope and failure kind.
5. **Feature flag (FR-017)**: `ENABLE_SHARED_RATE_LIMIT`, off by default. Flag off: every route uses the in-memory limiter silently (no log, AI routes not fail-closed), which is today's behavior. Flag on: the store settings (`KV_REST_API_URL`, `KV_REST_API_TOKEN`, `RATE_LIMIT_HASH_SECRET`) must all be present, otherwise it is a store failure in every environment. This lets the change merge before the privacy policy (PR #456) is live.
6. **No client address, anonymous**: refused with 400 `client_address_unavailable` (a retry will not help, so not a 429). Signed-in with no address is served.
6a. **Retry wait**: `retryAfterSeconds` is the full window length of the refused limit (60 or 900), not the time to the library's `reset`, because a sliding window can still refuse a request right after `reset`. This also matches the `Retry-After` values the routes send today.
7. **Responses and UI**: unified 429 body per FR-007. The two client handlers that display `error` text verbatim (`FeedbackModal`, from-setlist add in `ConcertMemoryAssistant`) map `rate_limited` to a friendly message using `retryAfterSeconds`; `ai-search` already shows a fixed message by status. Spec updated with FR-016.
8. **No new ADR**: ADR 0004 already covers store, groups, fallback and fail-closed. The per-route override and the 503 response are feature-local and live in the spec.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Module-level in-memory limiter retained (Principle V) | ADR 0004 requires per-request fallback during a store outage; it is a degradation path only | Failing open on every outage removes protection; failing closed everywhere turns a Redis outage into an API outage |
