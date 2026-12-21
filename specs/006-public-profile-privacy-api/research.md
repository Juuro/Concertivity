# Research: Public Profile Privacy in Concert List API

No NEEDS CLARIFICATION items remain. Decisions below came from reading the code and the clarified spec.

## D1: One projection function for every path

- **Decision**: Add `applyPublicProfilePrivacy` as a pure function. The route calls it for every non-owner response.
- **Rationale**: The bug is two code paths with different handling. A single function that takes the target's settings removes the divergence (FR-007).
- **Alternatives**: Duplicate the strip in the `userId` branch (re-creates the bug class). Drop the `userId` path (breaks API consumers; no in-app caller exists, but the spec keeps it).

## D2: Target precedence `userOnly` > `username` > `userId`

- **Decision**: Resolve exactly one target user. Ignore the other identifiers.
- **Rationale**: Today `userId` silently overwrites the `username` filter while the `username` user's privacy settings stay in force. That applies one user's settings to another user's data (FR-008).
- **Alternatives**: Reject conflicting params with 400. Rejected: a stricter contract than needed, and it could break existing callers.

## D3: Ownership by identity (clarification Q1)

- **Decision**: `isOwner = session.user.id === target.id`. The session is read only when a username or userId target is given.
- **Rationale**: Matches the clarified FR-006. It also lets owners view a non-public profile of their own.
- **Alternatives**: Owner only via `userOnly`. Rejected by the clarification.

## D4: Uniform 404 (clarification Q2)

- **Decision**: Missing and non-public users return the same status and body on both paths.
- **Rationale**: Prevents account enumeration. The username path already behaves this way.

## D5: Notes are never public

- **Decision**: Null `attendance.notes` for every non-owner response. No setting.
- **Rationale**: No public-notes feature exists. Spec assumption.

## D6: Input validation

- **Decision**: Zod schema for `username` and `userId` (non-empty string, bounded length). Other query params (`limit`, `cursor`) are not changed here.
- **Rationale**: Constitution I requires schema validation of external input. The scope is limited to the parameters this feature touches.

## D7: Tests

- **Decision**: Unit tests for the projection plus route tests with mocked auth and prisma, following `app/api/user/export/route.test.ts`.
- **Rationale**: Spec FR-009 requires both paths covered.

## Findings outside scope

See "Out-of-scope findings" in [plan.md](./plan.md): SSR initial data on `/u/[username]`, rate limiting, `limit` clamp.
