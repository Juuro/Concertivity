# Implementation Plan: Admin-Only Band Enrichment on the Band Page

**Branch**: `016-admin-only-band-enrich` | **Date**: 2026-12-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/016-admin-only-band-enrich/spec.md` (issue #382)

## Summary

The handler in `app/api/bands/[slug]/enrich/route.ts` changes from `GET` to `POST`, refuses callers without the admin role, and writes a `band_enrich` activity entry before it starts the enrichment. `RetryEnrichButton` sends `POST`. The ban-check guard test then covers the route without its special case.

## Technical Context

**Language/Version**: TypeScript (strict), Next.js ~16.4.5 route handlers

**Primary Dependencies**: Better Auth 1.7.16, Prisma, Sentry. No new dependencies.

**Storage**: PostgreSQL, existing `admin_activity` table. No schema change.

**Testing**: Vitest, route tests with mocked auth, Prisma and band functions; Testing Library for the button

**Target Platform**: Vercel functions

**Project Type**: Web application (Next.js App Router)

**Performance Goals**: One extra insert per enrichment. Refused non-admins cost less than today.

**Constraints**: Path and all answers for admins stay the same; the answer comes after the enrichment

**Scale/Scope**: 1 route handler, 1 client component, 6 test files

## Constitution Check

| Principle | Status | Note |
|-----------|--------|------|
| I. Security and tenant isolation | Pass | Adds the missing server-side admin check. The session still comes from `requireActiveSession()` (ADR-0007). The rate limit stays |
| II. Data integrity | Pass | No schema change. The entry is written before the enrichment, not in a transaction with it; see [research.md](./research.md), decision 4 |
| III. Type-safe, server-first | Pass | The method change breaks the old contract. Its only consumer changes in the same commit. 405 behavior checked in the bundled Next.js docs |
| IV. Accessible UI | Pass | No change to markup, styles or texts |
| V. Stateless scaling | Existing deviation | The enrichment runs inside the request; see Complexity Tracking |
| VI. External APIs | Pass | No change to the calls, their timeouts or their retries |
| VII. Tested change | Pass | Allowed and denied paths, plus a regression test for the method |

Impact: security tightened; no data model change; concurrency and caching unchanged; external APIs unchanged, with fewer possible callers.

Feature flags: none added. The existing handling of `ENABLE_MUSICBRAINZ` is not touched.

ADR: not needed. The change applies ADR-0007 and the existing admin rule to one route.

Post-design re-check: unchanged.

## Design system

No component, token or text changes. The button keeps its current look, so there is nothing to map to the design system.

## Project Structure

### Documentation (this feature)

```text
specs/016-admin-only-band-enrich/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/band-enrich.md
└── tasks.md              # /speckit-tasks
```

### Source Code (repository root)

```text
app/api/
├── bands/[slug]/enrich/
│   ├── route.ts                  # GET → POST, role check, activity entry
│   └── route.test.ts             # POST, 403, entry, order, failed entry, no GET
├── admin/path-values.test.ts     # call as POST, no activity entry
├── ban-check-coverage.test.ts    # remove CHANGING_GETS
├── banned-callers.test.ts        # call as POST
└── rate-limit-rollout.test.ts    # call and name as POST

app/band/[slug]/
├── RetryEnrichButton.tsx                      # method: "POST"
└── __tests__/RetryEnrichButton.test.tsx       # asserts address and method
```

**Structure Decision**: Everything stays in the existing files. The activity entry is written inline, as in the other admin routes.

## Order of checks in the handler

1. `requireActiveSession()`: 401, 403 for a ban, 500 if the ban status cannot be read
2. Admin role: 403 `{ "error": "Forbidden" }`
3. `enforceRateLimit()`, unchanged: 429
4. Slug format, then band lookup: 404
5. Activity entry, inside the existing `try`: a failure gives 500 and stops here
6. `enrichBand()`, then the answer as today

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| V: external lookups run inside the request | Exists today and is required by FR-009: the page refreshes right after the answer to show the result. It handles one band, for admins only, with a rate limit and a timeout per external call | The queued admin route answers at once, so the page would refresh before the result is saved. Polling would be a new mechanism and is out of scope |
