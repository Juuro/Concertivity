# 0002. Shared service layer for web and API; no internal HTTP calls

Status: Proposed
Date: 2026-12-18

## Context

Concertivity serves two kinds of consumers:

- **Web app** — Next.js App Router server components (`app/**/page.tsx`, layouts) render on the server and can call server code directly.
- **HTTP API** — route handlers under `app/api/**` used by client components today and by a planned native iOS app (#198).

Today the data access is split unevenly:

- Most pages already call functions in `src/lib/**` (`concerts/stats`, `concerts/spending`, `concerts/pagination`, `concerts/read`, `bands`): `/`, `/band/[slug]`, `/map`, the `(protected)` layout.
- Some pages query Prisma inline: `/city/[slug]` and `/year/[year]` (2 queries each), `/u/[username]` (4), and admin dashboard server components (e.g. `AdminStats`, `HealthScore`, `ActivityChart`).
- Business rules are sometimes implemented in a single route handler instead of a shared function. Example: the public-profile privacy stripping (`hideLocationPublic`, `hideCostPublic`) lives inside `GET /api/concerts` on the `?username=` path only, so the `?userId=` path returns unstripped data (#379).

The iOS app needs JSON endpoints for screens that currently exist only as server components (#398). One option is to make the web app consume its own HTTP API ("API for everything"). In the App Router this means server components calling `fetch()` against their own server, which adds a network hop, requires forwarding cookies and re-resolving the session, and bypasses the function-level caching the app relies on (`unstable_cache` + `revalidateTag`, e.g. the `concert-statistics` tags).

## Decision

All data access and business rules live in a shared service layer under `src/lib/**`; server components and route handlers are both thin adapters over it, and server-side code never calls the app's own HTTP API.

Concretely:

- `src/lib/**` functions own: Prisma queries, ownership/visibility checks (attendance, `isPublic`, privacy stripping), feature-flag checks that affect data, and cache tags/revalidation.
- **Server components** read the session, call service functions, and render. No inline `prisma.*` calls in `app/**/page.tsx`, layouts or page components.
- **Route handlers** (`app/api/**`) read the session (cookie or bearer token), validate input with Zod, call the same service functions, and map results/errors to HTTP. They contain no business rules of their own.
- **Client components** keep using route handlers (they cannot call server code directly; there are no server actions in the codebase today).
- A new API endpoint for a screen (e.g. for iOS) is added by exposing the existing service function through a route handler, not by re-implementing the query.

## Consequences

Easier:

- Web and iOS behave identically by construction; a privacy or authorization rule fixed once is fixed for every consumer (prevents bugs like #379).
- Mobile endpoints (#398) become small adapters once the service functions exist.
- Server components keep direct-call performance, streaming and tag-based caching; no self-HTTP round trips.
- Service functions are unit-testable without HTTP.

Harder / trade-offs:

- Requires refactoring the pages with inline Prisma (`/city/[slug]`, `/year/[year]`, `/u/[username]`, admin dashboard components) into `src/lib`. Many existing route handlers (notably `app/api/admin/**`, `app/api/user/**`, `app/api/bands/**`) also query Prisma inline; they can be migrated incrementally, starting with endpoints the iOS app will use.
- The web app does not exercise the HTTP API for server-rendered screens, so API endpoints need their own tests (contract tests against `API_CONTRACT.md` / the future OpenAPI spec, #397); a broken endpoint will not be noticed by using the website.
- Discipline needed: reviewers must reject business rules added directly in route handlers or pages. Consider a lint rule forbidding `@/lib/prisma` imports in `app/**` outside of `src/lib`.
