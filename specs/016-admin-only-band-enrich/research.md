# Research: Admin-Only Band Enrichment on the Band Page

No open unknowns. These are the decisions behind the plan.

## 1. Change the existing route instead of using the admin route

- **Decision**: Keep `/api/bands/[slug]/enrich` and change it to `POST`.
- **Rationale**: It waits for the result, and the button refreshes the page right after the answer.
- **Alternatives considered**: `POST /api/admin/bands/[id]/enrich` queues the work with `after()` and answers at once, so the refreshed page would still show the old data.

## 2. `POST` without an extra CSRF token

- **Decision**: Rely on `POST` together with the session cookie's `SameSite=Lax`, as all other changing routes do.
- **Rationale**: Better Auth sets `sameSite: "lax"` by default, and `src/lib/auth.ts` does not override it. Browsers send such a cookie when somebody follows a link from another site, but not with a `POST` from another site. Links, prefetching and images only send `GET`.
- **405**: Next.js answers 405 for methods that a route does not export (`node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`). No own `GET` handler is needed. `HEAD` was only available through `GET`, so it goes away too.
- **Alternatives considered**: A `GET` that is limited to admins. An admin could still trigger it by following a link.

## 3. Role check between session and rate limit

- **Decision**: Check `session.user.role !== "admin"` directly after `requireActiveSession()`.
- **Rationale**: Same check and same place as in the admin routes. Non-admins always get 403, never 429, and cause no rate-limit or band lookup.
- **Known limit**: The role comes from the session, which can be up to 5 minutes old. This applies to all admin routes. Only the ban status is read from the database each time (ADR-0007).
- **Alternatives considered**: Reading the role from the database here. It would make this route differ from every other admin route.

## 4. Activity entry before the enrichment, without a transaction

- **Decision**: Write the entry after the band is found and before `enrichBand()`, inside the existing `try`.
- **Rationale**: Same order as in the admin route. The entry records that the admin started the enrichment, so it stays if nothing is found or the lookup fails. If the entry cannot be saved, the existing 500 answer applies and no lookup starts.
- **Alternatives considered**: One transaction around both would stay open during slow external calls. Writing the entry afterwards would lose it when the lookup fails.

## 5. No shared helper for the entry

- **Decision**: Write the entry inline.
- **Rationale**: All admin routes do so. Whether the audit log needs a helper belongs to #390.

## 6. Tests

- **Decision**: Test the method by checking that the module exports `POST` and no `GET`. The real 405 comes from Next.js and is checked by hand ([quickstart.md](./quickstart.md)).
- **Guard test**: It collects every `POST` handler by itself, so removing `CHANGING_GETS` keeps this route covered.
- **Existing mocks**: `route.test.ts` needs an admin session and a mocked `adminActivity.create`. In `rate-limit-rollout.test.ts` and `path-values.test.ts` the default session is already an admin.
