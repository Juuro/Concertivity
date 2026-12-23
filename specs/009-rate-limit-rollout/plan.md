# Implementation Plan: Rate limiting rollout

**Branch**: `009-rate-limit-rollout` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Summary

Call the feature 008 helper `enforceRateLimit()` from every listed route, and from the `POST` handler of the sign-in system's route. Show refusals in plain language on the screens that call them.

## Technical Context

TypeScript (strict), Next.js App Router, Better Auth 1.7.7, Vitest. No schema change, no new dependency, no new environment variable.

## Constitution Check

| Principle | Status |
|---|---|
| I. Security/privacy | Session verified before counting. Hashed addresses only. Better Auth's 3-per-10-seconds burst rule is dropped for sign-in and sign-up in favour of a shared 10/min (spec clarification 2). Privacy policy must cover this before the shared store is enabled. |
| II. Data integrity | No data change. |
| III. Typed contracts | New `429` on the listed routes, documented in `API_CONTRACT.md`. |
| IV. UI | Messages reuse existing error patterns. |
| V. Abuse protection | Closes the deviation accepted in spec 006. |
| VI. External APIs | No new integration. Limits now run before MusicBrainz and Last.fm calls; refused requests make none. |
| VII. Tested, flag-gated | Route, auth and screen tests. Shared store stays behind `ENABLE_SHARED_RATE_LIMIT`. |
| Concurrency/caching | Counters shared via Upstash when enabled, per instance otherwise. No cache or revalidation change. |

UI: new styles use design system tokens `space-2`, `space-4`, `body-sm` and `danger`. Messages inside existing screens keep their legacy containers; no restyle.

## Structure

- `src/lib/rate-limit/authRules.ts`: the one list of limited auth paths; also produces Better Auth's `customRules`.
- `app/api/auth/[...all]/route.ts`: guards `POST`.
- `app/api/**/route.ts`: one call per handler.
- Tests: `app/api/rate-limit-rollout.test.ts`, `app/api/auth/[...all]/route.test.ts`, screen tests under `src/components/*/__tests__/`.

No ADR: ADR 0004 already covers the `auth` group and the shared store.
