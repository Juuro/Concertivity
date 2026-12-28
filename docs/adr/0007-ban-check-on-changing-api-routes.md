# 0007. Check bans in the database on every API route that changes data

Status: Accepted
Date: 2026-12-28

## Context

A ban was enforced only when a session was created and in the layout for signed-in pages. API routes ignored it, so a banned user with a valid session could keep changing data (#383). Deleting sessions on ban is not enough: Better Auth's cookie cache answers session reads for up to 5 minutes without a database lookup, and the ban fields in the session object can be stale. Native clients with long-lived tokens (#198, #394) will make this more important.

## Decision

Every API route that changes data for a signed-in caller gets its session from `requireActiveSession()` in `src/lib/active-session.ts`, or from `readActiveSession()` if anonymous callers are allowed. The helper reads the current ban status from the database and answers 403 for an active ban. If the status cannot be read, the request fails. A guard test over `app/api` enforces this. Better Auth's own routes, the Paddle webhook, cron jobs and the development login are exempt. Two kinds of Better Auth routes are not exempt: a hook (`src/lib/auth-ban-hook.ts`) refuses banned callers on its admin routes, because a banned admin could otherwise lift their own ban, and on `/update-user` and `/update-session`, because these renew the cached session. Read-only routes are not checked, except where the spec of a feature says so.

## Consequences

- Easier: a ban takes effect on the next changing request, new routes get the check by using one helper, and a forgotten route fails the tests.
- Harder: each changing request costs one extra primary-key read, and route tests must mock the ban lookup.
- Accepted: read-only routes and Better Auth's other routes keep working for a banned user until the cached session expires.
- Accepted: a database failure during the ban check blocks changes instead of letting them through.
- Alternatives rejected: turning off the cookie cache (a database read on every session check, including page views), making `getSession()` return null for banned users (breaks the `/banned` page), and a check in `proxy.ts` (far from the handlers, and it would also cover reads).
