# Feature Specification: Rate limiting rollout to unlimited routes and sign-in

**Feature Branch**: `009-rate-limit-rollout`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "#454 — Rate limiting: roll out limiter to unlimited routes and Better Auth"

## Clarifications

### Session 2026-12-22

- Q: Are password reset request and password reset submit in the auth group? → A: Yes, both, at 10 per minute per address.
- Q: Should sign-in actions stay at least as protected as today, given the sign-in system's stricter built-in limits for e-mail actions? → A: Sign-in, sign-up and password reset submit get 10 per minute per address. Password reset request and verification e-mail resend get 3 per minute per address. All counts are shared across instances. Accepted: sign-in and sign-up may now use all 10 attempts at once (before: 3 per 10 seconds, per instance). The limit per minute is lower than before and shared across instances.
- Q: When the band or festival name check is refused, does the form save the unchecked name or stop? → A: It continues without the check and shows no message, as for any other check failure. The save itself is limited separately.
- Q: What does a person see when a background request is refused (band search suggestions, festival search suggestions, loading more concerts)? → A: Suggestions show no message, and the typed name can still be added by hand. The concert list shows the wait time with a retry button and does not retry immediately on its own.
- Q: Normal typing exceeds 20 band searches per minute (SC-003). Raise the limit, lengthen the debounce, or relax SC-003? → A (2026-12-23): Band search gets its own limit of 60 per minute per account.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sign-in and account e-mails resist abuse (Priority: P1)

The operator wants sign-in, sign-up and password reset limited to 10 per minute per address, and the actions that only send e-mail (verification resend, password reset request) to 3 per minute per address, all counted once for the whole service. Today each server instance counts on its own, so password guessing and e-mail flooding get more attempts than intended.

**Why this priority**: Account takeover and e-mail abuse cost the most.

**Independent Test**: Send 11 sign-in attempts from one address within a minute. The 11th is refused. Loading pages while signed in is unaffected.

**Acceptance Scenarios**:

1. **Given** an address has made 10 sign-in attempts in a minute, **When** it tries again, **Then** the attempt is refused with the standard limited response and the password is not checked.
2. **Given** an address is over the limit on sign-up, verification resend or password reset request, **When** it tries again, **Then** no account is created and no e-mail is sent.
3. **Given** a signed-in user, **When** they browse the app (session checks, sign-out), **Then** the 10-per-minute limit does not apply.
4. **Given** a refused sign-in, sign-up, resend or password reset, **When** the form shows the result, **Then** the person reads a plain-language message with the wait time.
5. **Given** an address is over the limit on password reset submit, **When** it tries again, **Then** the password is not changed.
6. **Given** an address has asked for 3 password reset or verification e-mails in a minute, **When** it asks again, **Then** it is refused and no e-mail is sent.

---

### User Story 2 - Routes that call external services or are public are limited (Priority: P1)

Band search and band enrichment call quota-limited third parties. Festival search and the concert list are open to anonymous callers. Band and festival name validation call third parties too. All get a limit.

**Why this priority**: These are the routes where a flood costs quota or database load.

**Independent Test**: On each route, send requests up to the limit (served) and one more (refused).

**Acceptance Scenarios**:

1. **Given** band search or band enrichment, **When** a caller exceeds the external-cost limit, **Then** the request is refused and no third party is contacted.
2. **Given** the concert list, festival search, or band or festival validation, **When** an address exceeds the public-read limit, **Then** the request is refused.
3. **Given** a signed-in user paging through concerts within the limit, **When** they scroll, **Then** results and existing privacy rules are unchanged, and the page size stays between 1 and 100.

---

### User Story 3 - Data-changing actions are limited (Priority: P2)

Creating, editing and deleting bands and concerts, profile updates, account deletion and data export are limited per account.

**Why this priority**: All require a session, so the abuse risk is lower.

**Independent Test**: As one user, exceed the mutation limit on each route; a second user on the same address is still served.

**Acceptance Scenarios**:

1. **Given** a signed-in user over the mutation limit, **When** they try another listed action, **Then** it is refused and no data changes.
2. **Given** a refused action in the app, **When** the screen shows the result, **Then** the person reads a plain-language message with the wait time, and what they typed is kept.
3. **Given** the band or festival name check is refused, **When** the person adds that name, **Then** the form continues without the check and shows no message.
4. **Given** loading more concerts is refused, **When** the list shows the result, **Then** already loaded concerts stay, the wait time and a retry button are shown, and no automatic retry follows.

### Edge Cases

- A caller without a session on a route that requires one still gets the existing "unauthorized" answer and consumes no allowance.
- Band search autocomplete sends several requests per search; a signed-in user has 60 per minute, counted apart from band enrichment. When band or festival suggestions are refused, no message is shown and the typed name can still be added by hand.
- An anonymous request with no determinable address is refused; a signed-in one on an account-counted route is served.
- When the shared store is off or down, every route in this feature falls back to the per-instance limit; none of them fails closed. Sign-in keeps working.
- Server-side account actions started by the app itself (for example an admin resending a verification e-mail, or session checks during page rendering) are not counted.
- One save in a form can call several limited routes; a refusal on a later call must not report the whole save as successful.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST apply the shared limiter from feature 008 to these routes, by group:

  | Group | Routes |
  |---|---|
  | external-cost | `GET /api/bands/search`, `GET /api/bands/[slug]/enrich` |
  | public-read | `GET /api/festivals/search`, `GET /api/concerts`, `GET /api/bands/validate`, `GET /api/festivals/validate` |
  | mutation | `POST /api/bands`, `PUT /api/bands/[slug]`, `DELETE /api/bands/orphans`, `POST /api/concerts`, `GET`, `PUT` and `DELETE /api/concerts/[id]`, `PUT /api/user/profile`, `DELETE /api/user/account`, `GET /api/user/export` |
  | auth | sign-in, sign-up, verification e-mail resend, password reset request, password reset submit |

- **FR-002**: Group limits, windows and key policy MUST be those already defined by feature 008; this feature MUST NOT change them. Two exceptions: password reset request and verification e-mail resend are limited to 3 per minute per address, and band search has its own allowance of 60 per minute per account (anonymous callers: 30 per minute per address).
- **FR-002a**: When the per-instance fallback is full, `auth` counters MUST drop the oldest entry instead of refusing new addresses. This is an exception to feature 008 FR-011; every request is still counted. Other groups are unchanged.
- **FR-003**: A refused request on any listed route, including the sign-in endpoints, MUST receive the standard limited response (429, `Retry-After`, `rate_limited` body).
- **FR-004**: A refused request MUST have no side effect: no data change, no e-mail, no third-party call, no password check.
- **FR-005**: Routes that require a session MUST verify it before counting, so that signed-in callers are counted by account where the group has a per-user limit.
- **FR-006**: Counts for all auth group actions MUST be shared across server instances when the shared store is enabled. Where and how sign-in sessions are stored MUST NOT change.
- **FR-007**: Other sign-in system endpoints MUST NOT become less protected than they are today.
- **FR-008**: These routes MUST stay untouched: admin, scheduled jobs, the billing webhook, developer login, and the billing subscription read. So MUST the six routes migrated by feature 008.
- **FR-009**: Screens that call a listed route and show errors MUST turn a refusal into a plain-language message with the wait time, never the raw error code. The band and festival name checks are the exception: a refusal is treated like any other check failure and the form continues silently. Band and festival suggestions also stay silent. The concert list shows the wait time with a retry button and MUST NOT retry a refused request automatically.
- **FR-010**: Each listed route MUST have automated tests for the served and the refused case.
- **FR-011**: The API contract document's rate limit section MUST list every route in FR-001.
- **FR-012**: The accepted deviation in `specs/006-public-profile-privacy-api/plan.md` (no limit on the concert list) MUST be marked closed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: No route outside the exempt list in FR-008 that changes data, calls a third party on request, or is named in FR-001 is left without a limit.
- **SC-002**: With the shared store enabled, one address gets at most 10 sign-in attempts and 3 reset or verification e-mails per action per minute, however many server instances run.
- **SC-003**: Normal use (entering a concert with a new band and festival, scrolling a profile, signing in) completes without a single refusal.
- **SC-004**: 100% of listed routes return the same limited response and have served and refused tests.

## Assumptions

- Feature 008 (#453) is merged and provides the limiter, groups, fallback and flag. ADR 0004 applies; no new architecture decision is expected.
- `ENABLE_SHARED_RATE_LIMIT` stays off by default. With it off, the new limits still apply per server instance from the day of deployment.
- Turning the flag on in production still depends on the privacy policy update described in feature 008. That policy must also cover counting sign-in attempts by hashed address.
- Unauthorized requests to session-only routes are left to the edge flood guard (#452).
- User-facing copy and any new message elements follow the design system.
