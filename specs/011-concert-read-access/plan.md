# Implementation Plan: Attendee-Only Read Access to a Single Concert

**Branch**: `011-concert-read-access` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

## Summary

`GET /api/concerts/[id]` requires a session, is rate limited per user, and returns a concert only when the caller has a `UserConcert` for it. See [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript (strict)

**Primary Dependencies**: Next.js route handlers, Better Auth, Prisma, `enforceRateLimit()`

**Storage**: PostgreSQL, no schema change

**Testing**: Vitest

**Target Platform**: Server

**Project Type**: Web application

**Performance Goals**: One concert query per request, as before

**Constraints**: `401` before anything is counted or read

**Scale/Scope**: One endpoint, one lookup function

## Constitution Check

| Principle | Result |
|---|---|
| I. Security, privacy, tenant isolation | Pass: this change closes a gap |
| II. Data integrity | Pass: access rests on `UserConcert`, no migration |
| III. Type-safe, server-first | Pass: response shape unchanged; `id` is only used as a bound query value |
| IV. UI | No UI change |
| V. Scalable, stateless | Pass: uses the existing limit helper |
| VI. External APIs | None |
| VII. Tested | Pass: allowed and denied paths covered |

Impact: security/privacy improved; data model none; concurrency/caching none; external APIs none.

Re-check after design: unchanged.

## Project Structure

```text
app/api/concerts/[id]/route.ts      GET
src/lib/concerts/read.ts            getConcertById
app/api/rate-limit*.test.ts         handler and limit tests
src/lib/__tests__/concerts/         lookup tests
specs/009-rate-limit-rollout/       route tables
```

## Complexity Tracking

No violations.
