# Research

## Shared ban check
- **Decision**: `src/lib/active-session.ts` with two functions. `readActiveSession(headers)` allows anonymous callers (feedback). `requireActiveSession(headers)` also answers 401 when there is no session. Both return typed data or a ready response, like `parseBody`.
- **Rationale**: 29 handlers need the same steps. The existing helper style keeps the check order visible in each route.
- **Alternatives**: `getSession()` returning null for banned users (breaks `/banned`, and the issue rules it out); a check in `proxy.ts` (far from the handlers, and would hit reads too); a handler wrapper (hides the order of checks).

## Where the check sits
- **Decision**: It replaces the session read in each route. Role check, rate limit and validation follow. In feedback it moves ahead of reading the body; the IP rate limit stays first. The paywall flag check in the Paddle routes also stays first.
- **Rationale**: The refusal comes before validation and side effects (FR-006). An IP limit or a disabled feature changes nothing.

## Reading the session
- **Decision**: The helper uses `getSession()` from `@/lib/auth`, which does not extend the session.
- **Rationale**: One typed reader with the role field. Admin routes already use it. Browsers still extend sessions through the auth client (`useSession` in the header).
- **Side effect**: If the session lookup itself fails, user routes answer 401 instead of an unhandled 500, as admin routes do today. Feedback keeps treating this as anonymous.

## Unreadable ban status
- **Decision**: The helper catches the error, reports it to Sentry and returns 500 `{ "error": "Internal server error" }`.
- **Rationale**: FR-009. The caller is never treated as "not banned".

## Impersonated sessions
- **Decision**: If the session has `impersonatedBy`, the helper checks that admin as well as the user.
- **Rationale**: Better Auth's admin plugin exposes impersonation. A banned admin could otherwise keep acting through an impersonation session for up to 1 hour. The app has no screen for it, but the endpoint is reachable.
- **Alternatives**: Deleting those sessions too (conflicts with FR-001, "only of that user").

## Lifting expired bans safely
- **Decision**: `checkUserBan` lifts a ban with a conditional update that repeats "banned and expired" in its filter.
- **Rationale**: Today it updates by id only. An admin can now ban again over an expired ban, so an unconditional update could wipe a ban saved a moment earlier.

## Banning again after an expired ban
- **Decision**: "Already banned" applies only when `isBanActive()` is true.
- **Rationale**: FR-008 and the spec's edge case. Today such a user is refused as already banned until the ban is cleaned up.

## Ending sessions
- **Decision**: `tx.session.deleteMany({ where: { userId } })` in the existing transaction, moved with it into `banUser()` in `src/lib/ban.ts`.
- **Rationale**: Atomic with the ban and the activity record (FR-002).
- **Alternatives**: Better Auth's `revokeUserSessions` or `banUser` (run outside our transaction and write no activity record).

## Session index
- **Decision**: Add `@@index([userId])` to `Session` in a migration.
- **Rationale**: The table has no index on `userId`, and the constitution requires one for filtered columns. It also speeds up the cascade on account deletion. It is additive, so the deployed code keeps working.

## Cancelling the subscription
- **Decision**: After the commit, `cancelSubscriptionForBan()` in `src/lib/paddle/ban.ts`:
  1. Reads the local subscription. None, `CANCELED`, `LIFETIME` or no Paddle id: done, without calling Paddle.
  2. Reads the subscription at Paddle. Already cancelled: done.
  3. Past due: cancels with `immediately`, even if a cancellation is already scheduled. Any other status with a scheduled cancellation: done.
  4. Paused: a temporary ban is done unless `scheduledChange` is a `resume` with `effectiveAt` before or at the ban's end. Otherwise cancels with `immediately`.
  5. Active or trialing with a scheduled pause: a temporary ban is done unless `resumeAt` is before or at the ban's end, because nothing is charged while it is paused. Otherwise cancels with `next_billing_period`.
  6. Any other active or trialing one: a temporary ban with `nextBilledAt` after the ban ends is done. Otherwise, also if `nextBilledAt` is missing, cancels with `next_billing_period`.
- **Rationale**: Paddle's own data decides, because the local copy can be out of date. Paddle's docs say that paused subscriptions can only be cancelled immediately, that Paddle keeps retrying the payment of a past-due one until its period ends, and that a second cancellation at period end is refused. An immediate cancellation of a past-due subscription takes away no paid time.
- **Alternatives**: `cancelAtPaddleOrConfirm()` (always cancels immediately, takes away time already paid for); deciding from local dates (could be stale).

## Paddle failure
- **Decision**: At most 8 seconds in total: 1.5 seconds for the local read, then two attempts of at most 3 seconds each, with a pause of 500 ms between them. Each attempt starts by reading the subscription again, so a cancellation that went through without a reply counts as done. On failure: Sentry, an activity record `user_ban_subscription_cancel_failed`, and `subscriptionCancellation: "failed"` in the response. If that record cannot be written, only Sentry gets it; the ban response stays a success.
- **Rationale**: FR-016 and constitution VI.
- **Alternatives**: Retrying in a scheduled job (rejected during clarification); `after()` (the admin would not see the result).

## Local subscription data
- **Decision**: The cancellation does not write the local row. Paddle's webhook updates `cancelScheduledFor`, and the reconcile job covers a missed webhook.
- **Rationale**: One writer for this data, as today.

## Paywall flag
- **Decision**: The cancellation does not depend on `ENABLE_PAYWALL`.
- **Rationale**: The flag gates buying and showing billing. A subscription that exists keeps charging even if the flag is switched off, and account deletion ignores the flag too. Without a local subscription no call is made. A subscription can only come from a checkout, which the flag gates, so with the flag never switched on this code never calls Paddle.

## Routes that stay unchecked
- `GET /api/paddle/subscription` refreshes the local copy of Paddle's data. It changes nothing the user controls, so it counts as a read.
- Exempt by FR-011: `auth/[...all]`, `paddle/webhook`, `cron/*`, `dev/login`.

## Keeping future routes covered
- **Decision**: A guard test scans `app/api/**/route.ts`. Every `POST`, `PUT`, `PATCH` or `DELETE` handler, and the band enrichment `GET`, must call the helper unless the file is on a short list of exceptions.
- **Rationale**: SC-002, and one forgotten route reopens the hole.

## Known limits
- Better Auth's own routes accept a cached session for up to 5 minutes after a ban. Accepted in the issue. Its admin routes, `/update-user` and `/update-session` do not (`src/lib/auth-ban-hook.ts`).
- A checkout opened before the ban can still be paid at Paddle afterwards. The resulting subscription is not cancelled by this feature.
- A ban placed through Better Auth's own admin endpoint ends sessions but does not cancel a subscription. The app does not use that endpoint.
