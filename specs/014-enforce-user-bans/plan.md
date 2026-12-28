# Implementation Plan: Enforce Bans on Existing Sessions and API Changes

**Branch**: `014-enforce-user-bans` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/014-enforce-user-bans/spec.md` (issue #383)

## Summary

One server helper reads the session and the stored ban status. All 29 API handlers that change data for a signed-in caller (27 route files, including the AI concert search) use it and answer 403 to banned callers. Banning deletes the user's sessions in the ban transaction. After the commit, the ban cancels the user's Paddle subscription if it would charge them during the ban. A Paddle failure never undoes the ban.

## Technical Context

**Language/Version**: TypeScript (strict), Next.js ~16.4.5 route handlers

**Primary Dependencies**: Better Auth 1.7.16, Prisma, `@paddle/paddle-node-sdk` 3.8.0, Sentry. No new dependencies.

**Storage**: PostgreSQL. One additive index on `session.userId`; no table or column change.

**Testing**: Vitest, route tests with mocked auth, Prisma and Paddle client

**Target Platform**: Vercel functions

**Project Type**: Web application (Next.js App Router)

**Performance Goals**: One extra primary-key read per changing request

**Constraints**: The Paddle step may add at most 8 seconds to a ban request; ban and ended sessions never depend on it

**Scale/Scope**: 27 route files, 3 library modules, 2 admin components, 1 migration

## Constitution Check

| Principle | Status | Note |
|-----------|--------|------|
| I. Security and tenant isolation | Pass | Adds a server-side check. The helper reads the session through `auth.api.getSession()`. Cookies and expiry are unchanged. The 403 body holds no ban details |
| II. Data integrity | Pass | Ban, session deletion and activity record share one transaction. The new filter column gets an index through a migration |
| III. Type-safe, server-first | Pass | The helper returns a typed union. The ban response gains one field; nothing is removed |
| IV. Accessible UI | Pass | Reuses the existing toast, no new markup or styles |
| V. Stateless scaling | Pass | Ban status is read from the database on each request, with no cache |
| VI. External APIs | Pass | Paddle calls stay behind `src/lib/paddle/`, with a time limit, bounded retries and a defined fallback. The cancellation does not check `ENABLE_PAYWALL`; see below |
| VII. Tested change | Pass | Allowed and denied paths, plus a guard test over all route files |

Impact: security tightened; data model gets one index; concurrency covered in [research.md](./research.md) (expired-ban race); external APIs get one new Paddle call path. No new sub-processor and no new data sent to Paddle.

Feature flag: constitution VI wants cost-sensitive integrations behind a flag. Buying a subscription is behind `ENABLE_PAYWALL`, so none can exist unless the flag was on. Cancelling one must still work after the flag is switched off, because Paddle keeps charging. Account deletion already works this way.

ADR: required, because the helper becomes a convention for every future route. Drafted as [ADR-0007](../../docs/adr/0007-ban-check-on-changing-api-routes.md), status Proposed.

Post-design re-check: unchanged, all pass.

## Design system

- **Toast** (`components/Toast`): tone `danger`, one sentence, stays until dismissed, `role="alert"`. The existing `src/components/Toast` provides this with `type: "error"` and `duration: 0`.
- Legacy conflict: the current toast uses hard-coded Bootstrap colours. It is not restyled here.

## Project Structure

### Documentation (this feature)

```text
specs/014-enforce-user-bans/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api-bans.md
└── tasks.md              # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── active-session.ts     # new: readActiveSession(), requireActiveSession()
├── ban.ts                # safe lifting of expired bans; new banUser()
└── paddle/ban.ts         # new: cancelSubscriptionForBan()
app/api/**/route.ts       # 27 files use the helper
app/api/ban-check-coverage.test.ts                    # new: guard test
app/(protected)/admin/components/UserManagement.tsx   # message for a failed cancellation
app/(protected)/admin/components/ActivityLog.tsx      # label for the new activity
prisma/schema.prisma, prisma/migrations/              # session index
docs/adr/0007-ban-check-on-changing-api-routes.md
CLAUDE.md                 # guardrail names the helper
```

**Structure Decision**: Business rules live in `src/lib` as ADR-0002 asks; route handlers only translate results to HTTP.

## Work Order

1. Helper, safe lifting of expired bans, unit tests.
2. User routes and feedback (spec stories 1 and 5).
3. Admin routes (story 3), then the guard test.
4. Session deletion in the ban transaction and the index migration (story 2).
5. Subscription cancellation and the admin message (story 4).
6. `CLAUDE.md`, ADR status, full checks.

Delivery: steps 1 to 4 close #383 and can ship as one pull request. Step 5 does not depend on the route changes and can follow in a second one.

Open pull requests #478 (bands) and #480 (concert writes) may touch the same route files. Expect small conflicts.

## Complexity Tracking

No violations.
