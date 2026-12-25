# Implementation Plan: Validate Input on the Remaining API Routes

**Branch**: `012-validate-api-inputs` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/012-validate-api-inputs/spec.md` (issue #389)

## Summary

Every route handler that still reads unchecked input gets a Zod schema. Invalid input answers 400 `{ "error": string }` before any database work. Paging values are clamped instead of refused. Two behaviors change on purpose: orphaned-festival deletion requires a list, and the ban form sends the expiry with its time zone.

## Technical Context

**Language/Version**: TypeScript (strict), Next.js ~16.4.5 route handlers

**Primary Dependencies**: Zod ^4.6.6 (already installed), Prisma, Better Auth. No new dependencies.

**Storage**: PostgreSQL. No schema change.

**Testing**: Vitest ^4.1.11, route tests with mocked auth, rate limit and Prisma

**Target Platform**: Vercel functions

**Project Type**: Web application (Next.js App Router)

**Performance Goals**: None beyond current behavior; validation is in-memory

**Constraints**: Requests the app sends today keep working; check order stays session, role, rate limit, validation, database

**Scale/Scope**: About 29 route files, one client component

## Constitution Check

| Principle | Status | Note |
|-----------|--------|------|
| I. Security and tenant isolation | Pass | Adds schema validation; auth, role, ownership and rate limits unchanged |
| II. Data integrity | Pass | No schema change; refused requests write nothing; list bounds kept |
| III. Type-safe, server-first | Pass | Typed input contracts; only screen change is the ban form payload |
| IV. Accessible UI | Pass | No markup or style change |
| V. Stateless scaling | Pass | No new state |
| VI. External APIs | Pass | None added; name lookups get a length limit |
| VII. Tested change | Pass | Allowed and denied tests per route; flags untouched |

Impact: security/privacy tightened; data model none; concurrency/caching none (existing revalidation calls stay); external APIs none. No ADR: the helper is an internal convention of the existing constitution rule.

Post-design re-check: unchanged, all pass.

## Project Structure

### Documentation (this feature)

```text
specs/012-validate-api-inputs/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api-input.md
└── tasks.md              # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/validations/
├── request.ts            # new: parse helpers (body, query, path value)
├── fields.ts             # new: shared building blocks
└── <area>.ts             # new: one schema per route, grouped by area
app/api/**/route.ts       # use the schemas; tests sit beside the routes
src/utils/banExpiry.ts    # new: form value to ISO string, with test
app/(protected)/admin/components/UserManagement.tsx   # send expiry with time zone
```

**Structure Decision**: Follow the existing `src/lib/validations/` folder (already holds `paddle.ts`).

## Work Order

1. Helpers and building blocks, with unit tests.
2. Band create and edit (spec story 1).
3. Destructive or locking writes: festival orphan deletion, band orphan deletion, band deletion, admin ban, ban form.
4. Other admin writes: merge, bulk enrich, bulk geocode, single enrich.
5. Profile settings.
6. Lists and searches.
7. Name checks and remaining path values.

Delivery: the diff is wide. It may be split into two pull requests (steps 1 to 5, then 6 and 7).

## Complexity Tracking

No violations.
