# Feature Specification: Enforce Bans on Existing Sessions and API Changes

**Feature Branch**: `014-enforce-user-bans`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "#383" (GitHub issue #383, including its triage brief, which defines the scope)

## Clarifications

### Session 2026-12-28

- Q: Should banned users also be refused the AI concert search, which costs money per call but saves no data? → A: Yes. Other read-only routes that call an external service are not checked.
- Q: What should happen to a paid subscription when its owner is banned? → A: The ban also cancels it at the end of the paid period (limited for temporary bans, see below).
- Q: If the payment provider cannot be reached or refuses the cancellation, should the ban still go through? → A: Yes. The admin sees that the cancellation failed, it is recorded and reported, and the admin cancels by hand.
- Q: Should a temporary ban also cancel the subscription? → A: Only if the next charge falls before or at the end of the ban. A permanent ban always cancels. The subscription stays cancelled after the ban ends.
- Q: What happens to a subscription with a failed renewal payment? → A: It is cancelled at once by every ban, because the payment provider would otherwise keep retrying the charge.
- Q: What happens to a paused subscription? → A: A permanent ban cancels it. A temporary ban cancels it only if it is set to resume before the ban ends.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A banned user can no longer change anything (Priority: P1)

A user is banned while still signed in. From that moment, every attempt to add, edit or delete something is refused, even if their browser still holds a sign-in that has not run out yet.

**Why this priority**: This is the actual harm today: a banned user can keep changing data, including bands that all users share. Ending sessions alone leaves a gap of up to 5 minutes.

**Independent Test**: Ban a user while keeping a sign-in that is still accepted, send a change request to each route in scope, and confirm a refusal and unchanged data.

**Acceptance Scenarios**:

1. **Given** a banned user whose sign-in is still accepted, **When** they send any request that changes data, **Then** it is refused as forbidden and nothing is changed.
2. **Given** a banned user whose sign-in details still say "not banned", **When** they send a request that changes data, **Then** it is refused, because the current ban status decides.
3. **Given** a banned user, **When** they send a change request with invalid input, **Then** they get the same refusal as for valid input.
4. **Given** a user whose ban has expired, **When** they send a valid change request, **Then** it succeeds as for any other user.
5. **Given** a user who is not banned, **When** they use the app, **Then** everything works as before.
6. **Given** a person who is not signed in, **When** they send a request that requires sign-in, **Then** they are told to sign in, as before.

---

### User Story 2 - Banning signs the user out everywhere (Priority: P1)

An admin bans a user. All of that user's sessions, on every device, end together with the ban.

**Why this priority**: Without it, a banned user stays signed in for up to 7 days, and longer if they stay active.

**Independent Test**: Sign a user in on two devices, ban them, and confirm that both sessions are gone and other users are still signed in.

**Acceptance Scenarios**:

1. **Given** a user with several sessions, **When** an admin bans them, permanently or until a date, **Then** all their sessions end and no other user's session is affected.
2. **Given** an admin banning a user, **When** the ban, the ending of sessions or the activity record fails, **Then** none of the three is applied and the admin is told that the ban failed.
3. **Given** a ban request that is refused (invalid input, unknown user, already banned, banning yourself, not an admin), **When** it is answered, **Then** no session ends.

---

### User Story 3 - A banned admin loses admin powers at once (Priority: P2)

An admin account is banned, for example because it was taken over. It can no longer use any admin action that changes data, including lifting its own ban.

**Why this priority**: The possible damage is high, but banning an admin is rare.

**Independent Test**: Ban an admin while keeping a sign-in that is still accepted, then try admin actions, including lifting their own ban.

**Acceptance Scenarios**:

1. **Given** a banned admin whose sign-in is still accepted, **When** they use an admin action that changes data, **Then** it is refused as forbidden and nothing is changed.
2. **Given** a banned admin, **When** they try to lift their own ban or ban someone else, **Then** it is refused and no activity is recorded.

---

### User Story 4 - A banned user is not charged while locked out (Priority: P2)

An admin bans a user who has a paid subscription. Because the user can no longer reach the app to cancel, the ban cancels the subscription if it would otherwise charge them during the ban.

**Why this priority**: Charging a person who is locked out is unfair and leads to disputes, but only paying users are affected.

**Independent Test**: Ban users with different subscriptions and ban lengths, and check at the payment provider which subscriptions are set to end.

**Acceptance Scenarios**:

1. **Given** a user with a running subscription, **When** they are banned permanently, **Then** the subscription is set to end with the current paid period or trial.
2. **Given** a user whose next charge is in 10 days, **When** they are banned for 30 days, **Then** the subscription is set to end; **When** they are banned for 3 days instead, **Then** it is unchanged.
3. **Given** the payment provider is unavailable, **When** an admin bans a paying user whose subscription has to be cancelled, **Then** the ban applies, and the admin is told to cancel the subscription by hand.
4. **Given** a user without a running subscription or with lifetime access, **When** they are banned, **Then** no billing step happens.
5. **Given** a user whose renewal payment failed, **When** they are banned for any length of time, **Then** the subscription is cancelled at once.
6. **Given** a user with a paused subscription that is not set to resume, **When** they are banned for 3 days, **Then** it is unchanged.
7. **Given** a subscription cancelled by a ban, **When** the ban is lifted or expires, **Then** the subscription stays cancelled.

---

### User Story 5 - Feedback stays open to anonymous visitors (Priority: P3)

Anyone can send feedback without signing in. This keeps working, but a caller recognised as a banned user is refused.

**Why this priority**: It protects an existing feature from a side effect of this change. The harm of banned users sending feedback is small.

**Independent Test**: Send feedback as an anonymous visitor, as a signed-in user and as a banned user.

**Acceptance Scenarios**:

1. **Given** an anonymous visitor, **When** they send valid feedback, **Then** it is saved without a user.
2. **Given** a signed-in user who is not banned, **When** they send valid feedback, **Then** it is saved under their account.
3. **Given** a caller recognised as a banned user, **When** they send feedback, **Then** it is refused and nothing is saved.

### Edge Cases

- The ban status cannot be read: the request fails and nothing is changed. The caller is not treated as "not banned".
- A user signs in at the same moment as they are banned and a session survives: their changes are still refused.
- A banned user requests deletion of their own account: refused. They request deletion and data export through support.
- The enrichment request for a single band looks like a read but changes data, so it is refused for banned users.
- A user was banned before this change and still has sessions: the release removes them once. Until then their changes are refused.
- The payment provider is unavailable during a ban: the ban applies, and the admin is told to cancel the subscription by hand.
- A user whose earlier ban has expired but was never cleared is banned again: the new ban applies. The request is not refused as "already banned".
- A ban is lifted or expires: ended sessions do not come back; the user signs in again.
- A banned admin acts as another user through an impersonated session: their changes are refused, because the ban of the admin counts too.
- A banned user is also over a rate limit: either refusal may come first; nothing is changed in both cases.

## Requirements *(mandatory)*

### Functional Requirements

**Ending sessions**

- **FR-001**: Banning a user MUST end all sessions of that user, including those in which they act as somebody else, and no other sessions.
- **FR-002**: The ban, the ending of sessions and the admin activity record MUST be applied together or not at all.
- **FR-003**: A refused ban request MUST NOT end any session.

**Refusing changes**

- **FR-004**: Every API route that changes data for a signed-in caller, and the AI concert search, MUST refuse callers with an active ban. This includes admin routes, account deletion and the single-band enrichment request. In an impersonated session, the ban status of both the user and the impersonating admin counts. FR-011 lists the only exceptions.
- **FR-005**: The refusal MUST be "forbidden" (403) in the form `{ "error": string }` and MUST NOT contain the ban reason or its end date.
- **FR-006**: The refusal MUST happen before input is validated and before anything is changed, sent or recorded.
- **FR-007**: The decision MUST use the current stored ban status, not the status remembered in the caller's session.
- **FR-008**: An expired ban MUST count as lifted, using the same rule as sign-in and the signed-in pages.
- **FR-009**: If the ban status cannot be read, the request MUST fail with a server error and change nothing.
- **FR-010**: Callers without a session MUST get the same answers as before (401 where sign-in is required). Anonymous feedback MUST keep working.
- **FR-011**: These routes are exempt: the sign-in system's own routes, the payment provider's notifications, scheduled jobs and the development-only sign-in. The sign-in system's admin routes are not exempt, because a banned admin could lift their own ban there. Its routes that renew a remembered sign-in are not exempt either, because a banned user could stay signed in through them.
- **FR-012**: All routes in scope MUST apply one shared rule, so that the decision cannot differ between routes.
- **FR-013**: The page that tells banned users about their ban MUST keep recognising a banned user whose sign-in is still accepted.

**Paid subscription**

- **FR-014**: A permanent ban MUST cancel the user's paid subscription at the end of the current paid period or trial, so that they are not charged again. A temporary ban MUST do so only if the next charge falls before or at the end of the ban, or if the date of the next charge is unknown. Users without a running subscription, with one that is already set to end, or with lifetime access are banned without any billing step.
- **FR-015**: A refused ban request MUST NOT change any subscription.
- **FR-016**: The ban MUST NOT depend on the payment provider. If the cancellation fails or takes too long, the ban and the ended sessions stay in place. The admin MUST see that the subscription still has to be cancelled by hand, and the failure MUST be recorded in the admin activity and reported as an error.
- **FR-017**: Lifting a ban, or its expiry, MUST NOT restart a cancelled subscription.
- **FR-018**: Two kinds of subscription are cancelled at once instead of at the end of the period:
  - One with a failed renewal payment, by every ban and even if it is already set to end, because the payment provider keeps retrying the charge.
  - A paused one, by a permanent ban, or by a temporary ban if it is set to resume before or at the end of the ban. Otherwise a temporary ban leaves it unchanged, because it charges nothing.

### Key Entities

- **User**: Has a ban status with an optional reason and end date. A ban without an end date is permanent.
- **Session**: One sign-in of one user on one device. A user can have several.
- **Subscription**: A user's paid plan at the payment provider, which renews until it is cancelled. Lifetime access does not renew.
- **Admin activity record**: States which admin banned whom, when and why.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After a ban, 0 stored sessions of the banned user remain, and the number of other users' sessions is unchanged.
- **SC-002**: 100% of the routes in scope refuse a banned caller whose sign-in is still accepted, and stored data is unchanged.
- **SC-003**: A ban takes effect on changes with the next request that starts after it is saved, instead of after up to 7 days or more.
- **SC-004**: Users without an active ban, including those with an expired ban, can complete every task they could complete before.
- **SC-005**: No user is charged for a subscription renewal during a ban, unless the admin was told that the cancellation failed.
- **SC-006**: Automated tests cover ending sessions, the shared rule (no session, not banned, banned, expired ban, unreadable ban status), at least one user route, one admin route and feedback, and the subscription cases (permanent ban, temporary ban before and after the next charge, failed cancellation).

## Assumptions

- **AI concert search is covered although it saves nothing**: Each call costs money and sends the user's text to a third party. Other searches that call an external service only read and are not covered.
- **Subscription cancellation extends the brief**: Issue #383 does not mention billing. It was added during clarification.
- **Account deletion stays blocked for banned users**: This is a deliberate maintainer decision from the brief. Support handles export and deletion requests.
- **The sign-in system's own routes**, except those named in FR-011, can still accept a remembered sign-in for up to 5 minutes after a ban. The brief accepts this.
- **Sessions of users banned before this change are removed**: The brief left this out. The maintainer added it during review, because a banned admin with an old session could lift their own ban.
- **Out of scope**:
  - changes to the "banned" page, which can no longer be reached once the remembered sign-in runs out
  - self-service export or deletion for banned users
  - ban checks on routes that only read, including data export
  - how long a sign-in is remembered
  - cancelling subscriptions of users banned before this change, and refunds
  - sign-in tokens for native apps (#394), consistent admin status codes (#388), gaps in the admin activity log (#390), and other changes to band enrichment (#382)
- No new or changed stored information, no new third-party services and no new screens. The only new texts on screens are the message to the admin about a failed cancellation and its label in the activity log.
