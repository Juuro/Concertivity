---

description: "Task list for shared rate-limit store and enforcement helper"
---

# Tasks: Shared rate-limit store and enforcement helper

**Input**: Design documents from `/specs/008-shared-rate-limit-helper/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/rate-limit-responses.md, contracts/enforce-rate-limit.md, quickstart.md

**Tests**: Included. Constitution VII requires Vitest tests for new behavior, and spec SC-006 lists the scenarios. The Upstash packages are mocked at the `store.ts` boundary; tests never call a live service.

**Organization**: By user story. Phase order puts US5 (outage fallback) before US4 (route migration) because migrating routes without the fallback would let a store failure break them. Tasks marked **(HUMAN)** need dashboard access or a decision only the operator can make.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- All commands use Yarn 4 (`yarn`, `yarn dlx`); never `npm`/`npx`.
- Run `yarn lint` and the touched tests before checking a phase off.

## Phase 1: Setup

- [X] T001 Add the dependencies with `yarn add @upstash/ratelimit @upstash/redis` (updates `package.json` and `yarn.lock`). Confirm both are MIT-licensed and note the resolved versions in the commit message.
- [X] T002 [P] Document the new variables in `.env.example`: `ENABLE_SHARED_RATE_LIMIT` (commented, default off; see FR-017), `KV_REST_API_URL`, `KV_REST_API_TOKEN` (the names the Marketplace integration injects; never `KV_REST_API_READ_ONLY_TOKEN`) and `RATE_LIMIT_HASH_SECRET` (random, at least 32 characters; explain it keys the IP hash). Comment that with the flag off every route uses the in-memory limiter, and that with the flag on a missing variable is a store failure (research R7, R8). Add `ENABLE_SHARED_RATE_LIMIT` to `FEATURE_FLAGS` in `src/utils/featureFlags.ts`.
- [X] T003 Create the directory `src/lib/rate-limit/` and `src/lib/rate-limit/__tests__/` (empty files are added by later tasks).

## Phase 2: Foundational (blocks all stories)

**Purpose**: shared types, group configuration, address handling, fallback registry and response builders that every story uses.

**⚠️ CRITICAL**: no user story work starts until this phase is complete.

- [X] T004 Create `src/lib/rate-limit/groups.ts` with the types from `contracts/enforce-rate-limit.md` (`RateLimitGroupName`, `RateLimit`, `RateLimitOptions`) and the `GROUPS` config exactly as in `data-model.md`: external-cost user 20 / "60 s", ip 30 / "60 s"; public-read user null, ip 60 / "60 s"; mutation user 60 / "60 s", ip 120 / "60 s"; auth user null, ip 10 / "60 s"; feedback user null, ip 12 / "15 m". Export `resolveLimits(options)` that merges a route override (`user`, `ip`, `signedIn`, `scope`) over the group and throws if both limits end up `null` or if a limit is overridden without a `scope`.
- [X] T005 [P] Create `src/lib/rate-limit/clientIp.ts`: `getClientAddress(headers: Headers): string | null` (first non-empty entry of `x-forwarded-for`, then `x-real-ip`, else `null`; never returns `"anonymous"`) and `hashAddress(ip: string): string` (HMAC-SHA256 keyed with `RATE_LIMIT_HASH_SECRET`, first 32 hex characters, via `node:crypto`; throws if the secret is missing or shorter than 32 characters, never hashing with an empty key).
- [X] T006 [P] Create `src/lib/rate-limit/responses.ts` with builders matching `contracts/rate-limit-responses.md`: `limitedResponse(retryAfterSeconds)` → 429 `{ "error": "rate_limited", "retryAfterSeconds": n }` with `Retry-After: n` (whole seconds, minimum 1); `unavailableResponse(routeScope)` → 503 with `Retry-After: 30` and the route's message (`ai-search`: "Search is unavailable right now. Please use the form below."; `from-setlist`: "Adding is unavailable right now. Please add the show with the form below."); `noAddressResponse()` → 400 `{ "error": "client_address_unavailable" }`.
- [X] T007 [P] Create `src/lib/rate-limit/fallback.ts`: lazily creates one `createRateLimiter` (from `src/lib/rateLimit.ts`) per `(group, scope, kind)` using the resolved window and max, exposes `checkFallback(key, limit)` returning `{ allowed, retryAfterSeconds }` (the full window length, per research R5) and `resetFallbackForTests()`.
- [X] T008 [P] Tests in `src/lib/rate-limit/__tests__/groups.test.ts`: every default from the group table; override replaces a limit; `null` removes one; missing `scope` on an override throws; both limits `null` throws.
- [X] T009 [P] Tests in `src/lib/rate-limit/__tests__/clientIp.test.ts`: first `x-forwarded-for` entry wins and is trimmed; `x-real-ip` fallback; empty or missing header returns `null`; the hash is 32 hex characters, stable for one IP and secret, different for a different IP or secret, and never contains the raw IP; `hashAddress` throws when the secret is missing or shorter than 32 characters.
- [X] T010 [P] Tests in `src/lib/rate-limit/__tests__/responses.test.ts`: 429 status, header and body agree; retry value is a whole number, at least 1; 503 bodies and `Retry-After: 30`; 400 body.
- [X] T011 [P] Tests in `src/lib/rate-limit/__tests__/fallback.test.ts`: allows up to max then denies, separate keys and scopes do not share counts, resets after the window (fake timers), rejects new keys when full (never fails open, FR-011).

**Checkpoint**: building blocks tested; stories can start.

## Phase 3: User Story 1 - Limits hold across the whole service (Priority: P1) 🎯 MVP

**Goal**: one shared sliding-window count per caller, independent of server instance.

**Independent Test**: with a mocked store, N requests are allowed and request N+1 is refused with the 429 contract; counters are namespaced by group and scope; after the window, requests are allowed again.

- [X] T012 [US1] Create `src/lib/rate-limit/store.ts`, the only file that imports `@upstash/ratelimit` and `@upstash/redis`. Build the client with `new Redis({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN })` (not `Redis.fromEnv()`, whose default names do not exist here); `isStoreEnabled()` is true only when `ENABLE_SHARED_RATE_LIMIT` is on and `KV_REST_API_URL`, `KV_REST_API_TOKEN` and `RATE_LIMIT_HASH_SECRET` are all non-empty; `hasStoreFlag()` reports the flag alone. Export `isStoreEnabled()`, `hasStoreFlag()` and `checkStore({ group, scope, kind, identifier, limit })` returning `{ success, retryAfterSeconds }`. Cache one `Ratelimit` per `(group, scope, kind, max, window)` at module level with `Ratelimit.slidingWindow(max, window)`, `prefix: "rl:<group>[:<scope>]:<kind>"`, `timeout: 1500`, default ephemeral cache. Set `retryAfterSeconds` to the window length of the limit in seconds ("60 s" → 60, "15 m" → 900), not the library's `reset` (research R10). Throw a typed `StoreUnavailableError` on any thrown error, on `reason === "timeout"`, or on a malformed result (research R2, R3).
- [X] T013 [US1] Create `src/lib/rate-limit/enforce.ts` with `enforceRateLimit(request, options): Promise<Response | null>`: resolve limits (T004), get the address (T005) and apply the key policy from `plan.md` decision 2 (signed-in with a user limit on the group → user check only, unless `signedIn: "both"`, then also the address check when an address exists; groups with no user limit and anonymous callers → address check). Run the shared-store check (T012) for each applicable key (`u:<userId>` or `ip:<hash>`) and return `limitedResponse` when any check denies (all checks run together and each counts the request; the longest wait is reported, see research R11), otherwise `null`. Add `src/lib/rate-limit/index.ts` exporting `enforceRateLimit` and the public types.
- [X] T014 [US1] Tests in `src/lib/rate-limit/__tests__/store.test.ts` (mock `@upstash/ratelimit` and `@upstash/redis`): one `Ratelimit` instance is reused for the same `(group, scope, kind, limit)`; prefix and identifier layout as in `data-model.md`; `timeout` is 1500; success maps through; a denied result yields `retryAfterSeconds` equal to the window length of the limit in seconds (60 for `"60 s"`, 900 for `"15 m"`) and never the library's `reset`; thrown error, `reason: "timeout"` and a malformed result each throw `StoreUnavailableError`.
- [X] T015 [US1] Tests in `src/lib/rate-limit/__tests__/enforce.test.ts` (mock `./store`): allowed returns `null`; denied returns the 429 contract; two scopes in one group use different prefixes; the stored identifier is the hash, never the raw IP; a denied then allowed sequence after the mocked reset behaves as the store says.

**Checkpoint**: the shared count works and is covered by tests.

## Phase 4: User Story 2 - Clear limits per endpoint class, keyed by person (Priority: P1)

**Goal**: signed-in callers are counted by account, anonymous callers by address; missing-address handling follows the clarifications.

**Independent Test**: two signed-in users on one address are both served under their own limits; an anonymous caller is counted by address; an anonymous request with no address is refused, a signed-in one is served.

- [X] T016 [US2] Extend `src/lib/rate-limit/enforce.ts` with the missing-address rules: anonymous with no address → `noAddressResponse()` (400) before any counting; signed-in with no address → user check only, no refusal, and the address check is skipped even with `signedIn: "both"`.
- [X] T017 [US2] Add tests to `src/lib/rate-limit/__tests__/enforce.test.ts` for each rule: signed-in default uses only the `u:` key; `signedIn: "both"` checks `u:` and `ip:` and refuses when either is denied; two signed-in users sharing an address are not refused for each other's traffic; anonymous uses the `ip:` key; group without a user limit (public-read, auth, feedback) uses `ip:` even when `userId` is given; anonymous with no address gets the 400; signed-in with no address is served and never calls the address check.

**Checkpoint**: key policy complete and tested.

## Phase 5: User Story 3 - One predictable refusal response (Priority: P1)

**Goal**: every covered route refuses in the same shape, documented in the API contract, and users never see the raw code.

**Independent Test**: the global 429 section in `API_CONTRACT.md` matches `responses.ts`; `FeedbackModal` and the from-setlist add handler show a plain message with the wait time for `rate_limited`.

- [X] T018 [P] [US3] In `API_CONTRACT.md` update section 1 ("Common status codes" 429 row and the "Rate limiting" and "Content type" rows) to describe the unified 429 body `{ "error": "rate_limited", "retryAfterSeconds": n }` plus `Retry-After`, add the 503 fail-closed and 400 `client_address_unavailable` responses from `contracts/rate-limit-responses.md`, and remove the venues plain-text 429 exception. Do not yet edit per-route sections or section 8 (T032).
- [X] T019 [P] [US3] Update `src/components/FeedbackModal/FeedbackModal.tsx`: when the response is 429 and `data.error === "rate_limited"`, show "You've sent a lot of feedback. Please try again in about {n} seconds." using `retryAfterSeconds` (round up to whole minutes when 60 or more); keep the existing `data.error || "Could not send feedback."` path for other errors.
- [X] T020 [P] [US3] Update the from-setlist add handler in `src/components/ConcertMemoryAssistant/ConcertMemoryAssistant.tsx` (the `else` branch around `data?.error`): for `data.error === "rate_limited"` show "Slow down a moment. Try again in about {n} seconds."; for status 503 show the server `error` message. Leave the ai-search handler as it is (it already maps by status).
- [X] T021 [US3] Add tests: in `src/components/ConcertMemoryAssistant/__tests__/ConcertMemoryAssistant.test.tsx` a 429 `rate_limited` add shows the friendly message with the wait time and never the text `rate_limited`, and a 503 add shows the server message; create `src/components/FeedbackModal/__tests__/FeedbackModal.test.tsx` (follow the existing component test style, mock `fetch`) with the equivalent 429 case.

**Checkpoint**: contract documented and UI shows human messages.

## Phase 6: User Story 5 - A store outage degrades safely (Priority: P2)

**Goal**: ordinary routes fall back to the in-memory limit, AI routes fail closed with a 503, and failures are logged without identifiers. Implemented before US4 so migrated routes are safe from day one.

**Independent Test**: with the store mocked to throw or time out, a non-AI call is still limited by the in-memory limiter, an AI call returns the 503, and logs contain no address or user id.

- [X] T022 [US5] Extend `src/lib/rate-limit/enforce.ts`: when `hasStoreFlag()` is false, run all checks on `checkFallback` (T007) silently (no store call, no log, never a 503, even with `failClosed`). When the flag is on, wrap the store checks so a `StoreUnavailableError` (including `isStoreEnabled()` being false because a variable is missing) triggers, per `failClosed`, either `unavailableResponse(scope)` (503) or the same checks on `checkFallback` using the same keys and limits (research R7). Add a throttled reporter (at most once per 60 s per instance) that calls `console.error` with a structured object `{ event: "rate_limit_store_unavailable", group, scope, reason }` and `Sentry.captureMessage` with the same fields; no address, hash or user id in either.
- [X] T023 [US5] Add tests to `src/lib/rate-limit/__tests__/enforce.test.ts`: flag off → in-memory limiter only, `store` never called, no log, `failClosed` routes still served; flag on and store throws → non-AI call is allowed under the limit and refused over it by the fallback; `failClosed: true` → 503 with `Retry-After: 30` and never a 429; recovery uses the shared count; flag on with a missing variable (URL, token or secret) behaves as a store failure; two failures within 60 s produce one log and one Sentry call (fake timers); logged and captured payloads contain no address, hash or user id.

**Checkpoint**: outage behavior complete.

## Phase 7: User Story 4 - Existing routes move to the shared limiter (Priority: P1)

**Goal**: six routes use the helper with their current limits and the copied limiter code is gone.

**Independent Test**: each route returns the unified 429 one request over its limit; flag-off still returns 403 before any counting; searching for per-route limiter implementations finds none.

**Dependency**: T022 complete (US5) before merging this phase.

Order inside every route stays: session (401) → feature flag (403) → rate limit → body validation.

- [X] T024 [P] [US4] Migrate `app/api/concerts/ai-search/route.ts`: replace the two `createRateLimiter` calls and the `clientIpFrom` check with `enforceRateLimit(request, { group: "external-cost", scope: "ai-search", userId: session.user.id, user: { max: 10, window: "60 s" }, ip: { max: 20, window: "60 s" }, signedIn: "both", failClosed: true })`; return its response when non-null. Remove the unused imports.
- [X] T025 [P] [US4] Migrate `app/api/concerts/from-setlist/route.ts`: same pattern with `scope: "from-setlist"`, `user: { max: 20, window: "60 s" }`, `ip: { max: 40, window: "60 s" }`, `signedIn: "both"`, `failClosed: true`.
- [X] T026 [P] [US4] Migrate `app/api/paddle/checkout/route.ts`: `group: "mutation"`, `scope: "paddle-checkout"`, `user: { max: 10, window: "60 s" }`, `ip: null`, `userId: session.user.id`; replace the inline 429. Keep the `ENABLE_PAYWALL` check before it. Update `app/api/paddle/checkout/route.test.ts`: replace the `@/lib/rateLimit` mock with a mock of `@/lib/rate-limit` and assert the call options and that a returned response is passed through.
- [X] T027 [P] [US4] Migrate `app/api/paddle/subscription/sync/route.ts`: `group: "mutation"`, `scope: "paddle-subscription-sync"`, `user: { max: 20, window: "60 s" }`, `ip: null`. Update `app/api/paddle/subscription/sync/route.test.ts` the same way as T026.
- [X] T028 [P] [US4] Migrate `app/api/venues/search/route.ts`: delete the local `rateLimitMap`, cleanup function and `checkRateLimit`; use `group: "public-read"`, `scope: "venues-search"`, `ip: { max: 30, window: "60 s" }`, passing no `userId` (the route resolves the session later). Remove the `"anonymous"` default.
- [X] T029 [P] [US4] Migrate `app/api/feedback/route.ts`: delete the local `rateLimitMap`, cleanup function, `checkRateLimit` and `clientIp`; use `group: "feedback"` with no override (12 per "15 m" per address). The route accepts anonymous users, so pass no `userId`.
- [X] T030 [US4] Add route tests (new files `route.test.ts` next to each route, following `app/api/paddle/checkout/route.test.ts` for mocking `auth`, `next/headers`, `@sentry/nextjs`): `ai-search` and `from-setlist` — flag off returns 403 and `enforceRateLimit` is not called; flag on calls it with the options above; a returned 429/503 is passed through unchanged; `venues/search` and `feedback` — a returned 429 is passed through and the options match.
- [X] T031 [US4] Remove `clientIpFrom` from `src/lib/rateLimit.ts` and its test in `src/lib/__tests__/rateLimit.test.ts`; update the file header comment to say it is the fallback limiter used by `src/lib/rate-limit/fallback.ts`. Confirm with `grep -rn "createRateLimiter\|rateLimitMap\|clientIpFrom" app src` that only `src/lib/rateLimit.ts`, its test and `fallback.ts` remain (no per-route limiter, SC-002).
- [X] T032 [US4] In `API_CONTRACT.md` update the per-route "Rate limit" lines for `ai-search`, `from-setlist`, `venues/search`, `feedback`, `paddle/checkout` and `paddle/subscription/sync` to the unified response and the fail-closed 503 on the two AI routes, rewrite section 8 as a table of group, key policy and limits (store-backed, in-memory fallback on outage), and delete the venues fail-open note.

**Checkpoint**: all six routes migrated; duplicate code removed.

## Phase 8: Polish & cross-cutting

- [X] T033 Run `yarn lint`, `yarn test` and `yarn build`; fix failures. Check that no new `any` was added without a comment and that no inline styles or hardcoded values were introduced in the two component edits. **Status 2026-12-22**: `yarn lint` (0 errors), `yarn tsc --noEmit` and `yarn test` (1325 passed) are green; `yarn build` was not run because a dev server is using `.next`. Run it with the dev server stopped. **Build**: `yarn build` ran successfully (reported by the operator, 2026-12-22).
- [X] T034 (HUMAN) The Upstash Redis database is already provisioned through the Vercel Marketplace (its `KV_REST_API_URL` and `KV_REST_API_TOKEN` are in `.env.local`). Confirm it is in an EU region, and that both variables exist in the Vercel project for Production and Preview. Generate `RATE_LIMIT_HASH_SECRET` and add it to the Vercel project (Production and Preview). Leave `ENABLE_SHARED_RATE_LIMIT` unset in Production; set it to `true` in Preview only. **Done 2026-12-22 (reported by the operator)**: variables set in Vercel, Redis in an EU region, and `ENABLE_SHARED_RATE_LIMIT=true` already set in Production. Because the flag is already on in Production, merge PR #456 (T035) before this feature is merged and deployed.
- [X] T035 (HUMAN) Merge PR #456 (privacy policy and sub-processor list). Check that it names Upstash (EU) with purpose (rate limiting), data (hashed address, user id, request counter) and retention (window length). Only after it is live, set `ENABLE_SHARED_RATE_LIMIT=true` in Production. This gates the flag, not the merge of this feature. **Done 2026-12-22**: PR #456 merged at 11:28 UTC. Verified against the live page https://concertivity.app/privacy (last updated 22 December 2026): it names Upstash, Inc. for rate limiting, the data (hashed IP address or internal user ID plus a request count), an EU-region database, the DPA and transfer safeguards, and the retention (counters deleted after at most twice the window plus one second, about 31 minutes).
- [X] T036 Follow `quickstart.md` steps 1–5 against a Preview deployment with `ENABLE_SHARED_RATE_LIMIT=true` and the store configured and record the result in the pull request (shared counting across instances, signed-in versus address, outage behavior). **Done so far**: quickstart step 2 on the local dev server (flag off): requests 1–30 returned 200, request 31 returned `429 {"error":"rate_limited","retryAfterSeconds":60}` with `retry-after: 60`. **Done 2026-12-22** (optional outage check not run, so the fail-closed 503 path has no real-store verification): steps 1-2 passed on a Preview deployment with the real store (40 parallel requests gave exactly 30 x 200 and 10 x 429, `retry-after: 60`, body `{"error":"rate_limited","retryAfterSeconds":60}`). The first run failed because `RATE_LIMIT_HASH_SECRET` was missing from Vercel; it is now set for Preview and Production. Step 3 checked in the Upstash Data Browser: keys are `rl:public-read:venues-search:ip:<32 hex>:<window>`, no raw IP, value is a bare counter. Fresh-key TTL seen in the Data Browser: after 5 requests the counter read 5 with a TTL of 1m 48s about 11 s later, so the TTL starts at 120 s (twice the 60 s window), well under the 31 minutes the privacy policy states. The optional outage check (wrong token on Preview) was not run.
- [X] T037 [P] Update `FEATURE_INVENTORY.md` and `GLOSSARY.md` only if they list rate limiting or the terms "rate-limit group" and "fail closed"; otherwise leave them unchanged.
- [X] T038 [P] Add `ENABLE_SHARED_RATE_LIMIT` to the feature-flag list in `CLAUDE.md` ("Feature Flags": off by default; shared Upstash rate-limit store, gated until the privacy policy update in PR #456 is live). The list in constitution principle VII is not extended here; amend it separately if desired.

## Dependencies & Execution Order

- Phase 1 → Phase 2 → Phase 3 (US1) → Phase 4 (US2) → Phase 6 (US5) → Phase 7 (US4) → Phase 8. All three of US1, US2 and US5 edit `enforce.ts`, so they run in sequence.
- Phase 5 (US3) depends only on Phase 2 and can run in parallel with Phases 3, 4 and 6.
- US4 needs US1, US2 and US5 complete. Do not merge US4 without US5.
- Within Phase 2, T005–T007 are parallel and T008–T011 are parallel once their files exist. Within Phase 7, T024–T029 touch different files and run in parallel; T030 follows them.
- Production enablement (setting `ENABLE_SHARED_RATE_LIMIT=true` in Production) needs T034, T035 and T036.

### Parallel examples

```text
Phase 2:  T005 + T006 + T007, then T008 + T009 + T010 + T011
Phase 5:  T018 + T019 + T020 (while Phases 3 and 4 are in progress)
Phase 7:  T024 + T025 + T026 + T027 + T028 + T029
```

## Implementation Strategy

- **MVP**: Phases 1–3 give a tested shared counter and helper (US1). It is not shippable alone, because no route uses it yet and a store failure is unhandled.
- **Safe first release**: Phases 1–7 with `ENABLE_SHARED_RATE_LIMIT` off. This delivers the six migrated routes with the unified response, outage handling and no behavior change in production beyond the unified 429 body: every route keeps its current per-instance limits until the flag is turned on.
- **Production enablement**: T034, T035 (PR #456 live), then T036 on a Preview deployment, then set `ENABLE_SHARED_RATE_LIMIT=true` in Production.

## Phase 9: Convergence

- [X] T039 Show the wait time in the AI-search refusal in `src/components/ConcertMemoryAssistant/ConcertMemoryAssistant.tsx`: for a 429 read the body with `parseRateLimited` and show "Too many searches. Try again in {formatWait(n)}." instead of the fixed message; keep the fixed message when the body is not the unified shape. Update the "shows rate-limit and generic search errors" test in `src/components/ConcertMemoryAssistant/__tests__/ConcertMemoryAssistant.test.tsx` to assert the wait time per FR-016 and US3/AC1 (partial)
- [X] T040 Show a rate-limit message with the wait time when checkout is refused in `src/components/checkout/PaddleCheckoutButton.tsx`: for a 429 with the unified body show "Too many attempts. Try again in {formatWait(n)}." (German variant when `localeDe`, matching the existing notice) instead of "Could not start checkout. Please try again."; add a test to the component's test file (create `src/components/checkout/__tests__/PaddleCheckoutButton.test.tsx` if none exists) per FR-016 (partial)
- [X] T041 Add the missing `503 {error:"Adding is unavailable right now. Please add the show with the form below."}` with `Retry-After: 30` (shared store unavailable, fails closed) to the `POST /api/concerts/from-setlist` "Errors" list in `API_CONTRACT.md` per FR-013 (partial)
