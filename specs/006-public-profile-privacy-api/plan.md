# Implementation Plan: Enforce Public Profile Privacy in Concert List API

**Branch**: `006-public-profile-privacy-api` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-public-profile-privacy-api/spec.md` (issue #379)

## Summary

`GET /api/concerts` strips hidden data only on the `?username=` path, and even there leaves `attendance.cost` and `attendance.notes` in the payload. The `?userId=` path strips nothing.

Approach: resolve one *target user* per request (precedence `userOnly` > `username` > `userId`), resolve the optional viewer session, decide ownership by identity, and run every response through one pure privacy-projection function. Non-owners get a uniform 404 for missing or non-public users. Owners get full data.

## Technical Context

**Language/Version**: TypeScript (strict), Node.js, Next.js ~16.4.5 App Router route handlers

**Primary Dependencies**: Better Auth (`auth.api.getSession`), Prisma (PostgreSQL), Zod ^4.6

**Storage**: PostgreSQL via shared Prisma client. No schema change, no migration.

**Testing**: Vitest (`vitest run`); route tests co-located like `app/api/user/export/route.test.ts` (`// @vitest-environment node`, mocked `@/lib/auth` and `@/lib/prisma`)

**Target Platform**: Vercel serverless (Fluid Compute)

**Project Type**: Web service (Next.js full-stack app)

**Performance Goals**: No measurable change. Adds at most one session lookup and one user lookup per request that targets another user.

**Constraints**: Response shape stays backward compatible (`TransformedConcert`). The deprecated top-level `cost` stays. The route stays dynamic.

**Scale/Scope**: One route handler, one new helper module, one test file. Only in-app consumer of another user's data is `app/u/[username]/page.tsx` via `ConcertListInfinite` (`filterParams={{ username }}`). Nothing in the app calls `?userId=` for other users.

## Constitution Check

*GATE: must pass before Phase 0 research; re-checked after Phase 1.*

| Principle | Status | Note |
|---|---|---|
| I. Security/privacy: read routes serving user data verify session; non-public users return not found; validate input with schema | **Pass (fixes violation)** | Session resolved for target-user requests, ownership by `userId`, uniform 404, Zod on `username`/`userId` |
| II. Data integrity: deprecated `Concert.userId`/`Concert.cost` not relied on | **Pass** | Only the legacy *response* field `cost` is nulled. No new logic on deprecated columns |
| II. Bounded queries | **Pass (fixed here)** | `limit` clamped to 1–100 in the same Zod schema; invalid values fall back to 20 |
| V. Abuse protection on public endpoints | **Deviation, tracked** | No rate limit on unauthenticated `GET /api/concerts` today. Not introduced by this feature and not made worse by it. Fixing it needs shared rate-limit infrastructure, so it is tracked in the follow-up issue (T017) and linked to #197 |
| III. Typed contracts; breaking response changes versioned | **Pass** | Shape unchanged. Fields are only removed or nulled for non-owners |
| IV. UI | **N/A** | No UI change, so the design system is not involved |

One deviation is accepted and tracked below. Everything else passes.

### Complexity Tracking

| Deviation | Why accepted | Simpler alternative rejected because |
|---|---|---|
| ~~No rate limit on `GET /api/concerts` (Principle V)~~ **Closed by spec 009 (#454): `public-read`, 60/min per address** | Pre-existing; this fix does not change request volume or cost | Adding rate limiting here would pull shared infrastructure into a privacy bug fix; it deserves its own spec |

**Post-design re-check**: Pass. The design adds one pure helper and no new dependencies.

## Project Structure

### Documentation (this feature)

```text
specs/006-public-profile-privacy-api/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── get-api-concerts.md
├── checklists/requirements.md
└── tasks.md              # /speckit-tasks (not created here)
```

### Source Code (repository root)

```text
src/lib/concerts/
├── public-privacy.ts                         # NEW: applyPublicProfilePrivacy(), types
└── __tests__/public-privacy.test.ts          # NEW: unit tests for the projection

app/api/concerts/
├── route.ts                                  # CHANGED: GET uses target resolution + helper
└── route.test.ts                             # NEW: route tests, both paths
```

**Structure Decision**: Single Next.js project. The projection is a pure function in `src/lib/concerts/` (next to `transform.ts`) so it can be unit tested without a request. The route handles target resolution and the viewer session, in line with ADR 0002 (shared service layer, no internal HTTP).

## Design

1. **Parse input (Zod)**: `username` and `userId` as optional non-empty trimmed strings (max 100), and `limit` as an integer clamped to 1–100, default 20. A malformed `username` or `userId` gets 400 with a generic message.
2. **Target resolution**, one winner:
   - `userOnly=true` → session required (401 otherwise). Target is the session user, so the viewer is the owner.
   - else `username` → look up user by username.
   - else `userId` → look up user by id.
   - A conflicting `userId` is ignored when `username` is present, so settings can never belong to a different user than the one returned.
3. **Viewer and ownership**: for username and userId targets, read the session (optional). `isOwner = session?.user.id === target.id`.
4. **Access**: not owner and (user missing or `!isPublic`) → one identical 404 `{ error: "User not found or not public" }`. Owner → allowed even if non-public.
5. **Query**: `filters.userId = target.id`. `filters.isPublic = true` is set only for non-owners.
6. **Projection** for non-owners (`applyPublicProfilePrivacy(items, {hideLocation, hideCost, now})`):
   - Always: `attendance.notes = null`.
   - `hideCost`: top-level `cost = null` and `attendance.cost = null`.
   - `hideLocation`: existing behaviour preserved exactly (venue null, lat/lon 0, empty normalized city, future date blanked).
   - Owner: items pass through untouched.
7. The filter-less path (`bandSlug`/`year`/`city` only) returns shared concerts without attendance, so no cost or notes. It is unchanged.

## Out-of-scope findings (flag to user, do not fix here)

- `app/u/[username]/page.tsx` passes `initialData` from `getConcertsPaginated` straight into the client list. Its serialized props therefore still carry cost, notes and location, and `hideLocation`/`hideCost` only hide them visually. This is the same leak family. Reusing `applyPublicProfilePrivacy` there is a small follow-up. Related to #197.
- The unauthenticated `GET` has no rate limit (accepted deviation, see Complexity Tracking). `limit` is now clamped in this feature.
