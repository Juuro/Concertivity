# Implementation Plan: Remove Concerts Without Attendees After Account Deletion

**Branch**: `017-orphaned-concert-cleanup` | **Date**: 2027-01-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/017-orphaned-concert-cleanup/spec.md` (issue #391)

## Summary

A new service function deletes the concerts that only the user attended, clears the old ticket price on concerts that stay, and deletes the user, all in one transaction. The account deletion route calls it after the Paddle erasure and then refreshes the concert caches. A script reports leftover concerts from past deletions and deletes them only with `--delete`. The settings page says what really happens to concerts.

## Technical Context

**Language/Version**: TypeScript (strict), Next.js ~16.4.5 route handlers, Node.js 22

**Primary Dependencies**: Prisma 7.5, Better Auth 1.7.16, Sentry. No new dependencies.

**Storage**: PostgreSQL, existing tables `user`, `concert`, `user_concert`, `concert_band`. No schema change.

**Testing**: Vitest with mocked Prisma; cascades and rollback checked by hand on a local database ([quickstart.md](./quickstart.md))

**Target Platform**: Vercel functions (through Prisma Accelerate); the script runs on the maintainer's machine with a direct connection

**Project Type**: Web application (Next.js App Router)

**Performance Goals**: Three statements per account deletion, whatever the number of concerts

**Constraints**: All or nothing; the answers of the route stay the same; the script changes nothing without the flag

**Scale/Scope**: 1 route handler, 2 new service files, 1 script, 1 page with text changes

## Constitution Check

| Principle | Status | Note |
|-----------|--------|------|
| I. Security and privacy | Pass | Closes a gap in the deletion path. Session, ban check and rate limit stay. The user id comes only from the session. The script prints no personal data |
| II. Data integrity | Justified deviation | One transaction, no loop per row, caches refreshed. Uses the deprecated `Concert.userId` and `Concert.cost`; see Complexity Tracking |
| III. Type-safe, server-first | Pass | Database logic in `src/lib/concerts` (ADR 0002). The route contract does not change |
| IV. Accessible UI | Pass | Text and list entries only, existing markup and classes |
| V. Stateless scaling | Pass | No state. The bulk cleanup runs outside the request path and can be repeated |
| VI. External APIs | Pass | Paddle erasure stays first and outside the transaction |
| VII. Tested change | Pass | Tests for the success, failure and refused cases |

Impact: privacy improved; no data model change; concurrency see [research.md](./research.md), decision 3; existing cache tags reused; external APIs unchanged.

Feature flags: none added or touched.

ADR: not needed. The change applies ADR 0002 and the existing rule of `deleteConcert()` to account deletion.

Post-design re-check: unchanged.

## Design system

Read on 2027-01-02 (`project/README.md`). The change follows its voice rules: second person, sentence case, short. It adds no component, token or icon, and the page keeps its legacy look. The existing title-case labels "Delete Account" and "Delete My Account" conflict with the sentence-case rule. They are not part of this change.

Texts ("added" instead of "attended", so that they also fit upcoming concerts):

- New entry in both lists, after the attendance entry: "Concerts that only you have added"
- Hint in the section, replacing the current sentence: "Concerts that other people have added too will stay. So will bands and festivals."

## Project Structure

### Documentation (this feature)

```text
specs/017-orphaned-concert-cleanup/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── account-deletion.md
│   └── leftover-script.md
└── tasks.md              # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/concerts/
├── mutations/delete-account.ts          # new: deleteUserAndConcerts(userId)
└── leftovers.ts                         # new: count and delete leftover concerts

src/lib/__tests__/concerts/
├── delete-account.test.ts               # new
└── leftovers.test.ts                    # new

app/api/
├── user/account/route.ts                # call the service, refresh caches, update comment
├── user/account/route.test.ts           # new calls, caches, failures
├── banned-callers.test.ts               # only if its mocks need it
└── rate-limit-rollout.test.ts           # only if its mocks need it

app/(protected)/settings/
├── page.tsx                             # texts
└── page.test.tsx                        # texts

scripts/delete-leftover-concerts.ts      # new: thin wrapper around leftovers.ts
package.json                             # cleanup:leftover-concerts
```

**Structure Decision**: The logic lives in the concert service layer, so the route and the script stay thin and the logic can be tested without a server.

## Order of steps in the route

1. Session and ban check, then rate limit (unchanged)
2. `erasePaddleDataForUser(userId)` (unchanged)
3. `deleteUserAndConcerts(userId)`
4. `revalidateConcertCaches(userId)`
5. Sign-out, with errors ignored (unchanged)

A failure in step 2 or 3 skips everything after it.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| New logic reads `Concert.userId` and clears `Concert.cost`, both deprecated | They can hold the ticket price the deleted user paid. Once the owner is cleared, nobody can tell whose price it was | Ignoring them leaves personal data behind. Dropping the columns needs a finished data migration and is out of scope |
