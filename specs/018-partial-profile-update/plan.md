# Implementation Plan: Partial Profile Updates Keep Omitted Fields

**Branch**: `018-partial-profile-update` | **Date**: 2027-01-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/018-partial-profile-update/spec.md` (issue #384)

## Summary

The handler in `app/api/user/profile/route.ts` passes only the fields that the request contains to the user update. The on/off settings are passed on as sent. `username` is written when present, with empty text stored as `null`. `currency` is written when it has a value. The input schema stays as it is.

## Technical Context

**Language/Version**: TypeScript (strict), Next.js ~16.4.5 route handlers

**Primary Dependencies**: Zod 4, Prisma 7. No new dependencies.

**Storage**: PostgreSQL, existing `user` table. No schema change.

**Testing**: Vitest, route tests with mocked session and Prisma

**Target Platform**: Vercel functions

**Project Type**: Web application (Next.js App Router)

**Performance Goals**: No additional queries

**Constraints**: Address, method, answers and the result of a full request stay the same

**Scale/Scope**: 1 route handler, 2 test files, 1 line in an existing contract

## Constitution Check

| Principle | Status | Note |
|-----------|--------|------|
| I. Security and tenant isolation | Pass | Session, ban check, rate limit and the `userId`-scoped update do not change. Omitted privacy settings are no longer overwritten |
| II. Data integrity | Pass | No schema change. One update without a read before it, so simultaneous partial requests do not undo each other |
| III. Type-safe, server-first | Pass | Input keeps its Zod schema. The response shape does not change |
| IV. Accessible UI | Pass | No UI change |
| V. Stateless scaling | Pass | No state outside the database |
| VI. External APIs | Pass | None involved |
| VII. Tested change | Pass | Regression tests for every field, plus the existing refusals |

Impact: security and privacy improved as above; data model, caching and external APIs not affected.

Feature flags: none. ADR: not needed, the decision concerns one route.

Post-design re-check: unchanged.

## Design system

No component, token or text changes.

## Project Structure

### Documentation (this feature)

```text
specs/018-partial-profile-update/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/profile-update.md
└── tasks.md              # /speckit-tasks
```

### Source Code (repository root)

```text
app/api/
├── user/profile/
│   ├── route.ts                    # write only the fields that are present
│   └── route.test.ts               # each field alone, removal, {}, long saved name
└── rate-limited-handlers.test.ts   # correct the test that expects the resets

specs/012-validate-api-inputs/contracts/api-input.md   # describe absent fields
```

**Structure Decision**: Everything stays in the existing files.
