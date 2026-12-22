# Quickstart: validating the shared rate limiter

Contracts: [rate-limit-responses.md](./contracts/rate-limit-responses.md), [enforce-rate-limit.md](./contracts/enforce-rate-limit.md). Data: [data-model.md](./data-model.md).

## Prerequisites

- `yarn install` (adds `@upstash/ratelimit`, `@upstash/redis`).
- For steps 3–5 only: an Upstash Redis database in an EU region (Vercel Marketplace) and `KV_REST_API_URL`, `KV_REST_API_TOKEN` (already in `.env.local` from the Marketplace integration) a new `RATE_LIMIT_HASH_SECRET`, and `ENABLE_SHARED_RATE_LIMIT=true`. Steps 1–2 need none of these.
- Check for a running dev server before `yarn dev`.

## 1. Automated tests (no Redis)

```bash
yarn test src/lib/rate-limit
yarn test app/api
yarn lint && yarn build
```

Expected: allow, deny, user vs address keys, signed-in both/user-only, missing address (anonymous refused, signed-in served), store failure fallback, AI fail-closed 503, and unified 429 body all pass. A search for `new Map<string, { count` in `app/api` finds no copied limiter.

## 2. Local in-memory behavior (no Redis, development)

Run `yarn dev` and call a limited route past its limit (for example `GET /api/venues/search?q=berlin` 31 times in a minute).

Expected: request 31 returns `429`, `Retry-After`, `{"error":"rate_limited","retryAfterSeconds":<n>}`.

## 3. Shared counting (Redis configured)

Send the same number of requests to one route across two local server processes (or a preview deployment with several instances).

Expected: total accepted across all instances never exceeds the route's limit; a restart does not reset the count within the window.

## 4. Signed-in vs address

With two signed-in sessions on one address, each stays under the per-user limit on `mutation`/`external-cost` routes.

Expected: neither is refused. `ai-search` and `from-setlist` (both limits kept) are the documented exception.

## 5. Store outage

With `ENABLE_SHARED_RATE_LIMIT=true`, set `KV_REST_API_URL` to an unreachable host and restart.

Expected: `venues/search` and `feedback` still serve under the in-memory limit and log one structured error per minute; `ai-search` and `from-setlist` return `503` with `Retry-After`; no `429` appears for unlimited callers. Restore the URL and confirm shared counting resumes.

## 6. Production gate

Do not set `ENABLE_SHARED_RATE_LIMIT=true` in production until PR #456 (privacy policy and sub-processor list naming Upstash) is live and `RATE_LIMIT_HASH_SECRET` is set on the Vercel project. With the flag off, production behaves as it does today.
