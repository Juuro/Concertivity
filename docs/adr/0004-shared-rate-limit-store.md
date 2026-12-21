# 0004. Shared rate-limit store with in-memory degradation

Status: Proposed
Date: 2026-12-21

## Context

Rate limiting exists on only a few API routes and every limiter is an in-memory map per serverless instance. Limits are therefore not global, reset on cold start, and are keyed on the first `x-forwarded-for` entry, which collapses unrelated users behind one carrier IP (CGNAT) and shares a single `"anonymous"` bucket when the header is missing. Several routes that call paid or external services (Groq, Setlist.fm, MusicBrainz, Last.fm) or are public and unauthenticated (`GET /api/concerts`) have no limit at all. The planned iOS app (#198) makes per-user limits necessary.

## Decision

Rate limiting runs in two layers. The edge layer is a Vercel Firewall rule that applies a coarse per-IP baseline to `/api/*`. The app layer is a shared counter store, Upstash Redis in an EU region accessed through `@upstash/ratelimit` (sliding window), behind a single `enforceRateLimit()` helper. Endpoints are assigned to a rate limit group (`external-cost`, `public-read`, `mutation`, `auth`, `feedback`) and each group defines its limit and key policy: `userId` when a session exists, IP otherwise, and a request with no client IP is rejected. When the store errors or times out, the helper falls back to the existing in-memory limiter for that request and logs the error; cost-bearing AI routes (`ai-search`, `from-setlist`) fail closed instead. Limited requests return `429` with a `Retry-After` header and a `rate_limited` JSON error body.

## Consequences

- Easier: limits are global and survive cold starts, per-user keys protect mobile users behind shared IPs, and one helper replaces the copied limiter code in `feedback` and `venues/search`.
- Harder: Upstash becomes a runtime dependency and a new sub-processor. It stores hashed IP and user id keys with a TTL equal to the window, so the privacy policy and sub-processor list must be updated before production use.
- Accepted: during a store outage non-AI routes fall back to per-instance limits, so global accuracy is lost until the store recovers.
- Edge layer setup, exempt paths and rollout are documented in `docs/runbooks/edge-rate-limit.md`.
- Alternatives rejected: a Postgres counter table (no new vendor, but attack traffic would hit the primary database), Vercel Runtime Cache (per-region, not a global counter), Firewall rules only (IP-only keys, no per-user or per-endpoint policy).
