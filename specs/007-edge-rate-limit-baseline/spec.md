# Feature Specification: Edge rate-limit baseline for API traffic

**Feature Branch**: `007-edge-rate-limit-baseline`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "#452 — Rate limiting: Vercel Firewall edge baseline for /api/*"

## Clarifications

### Session 2026-12-21

- Q: Should cron, Paddle webhook and auth-callback paths be explicitly exempted from the 300/min rule, or only verified to stay under it? → A: Exempt cron and Paddle webhook explicitly; auth paths stay under the rule and are verified.
- Q: Enforce immediately on activation, or log-only first? → A: Superseded by Q4 below. (Originally: log-only for 7 days, then enforce, with a reminder.)
- Q: What if the plan does not allow the rule or the quota is full? → A: Stop, record the finding in docs and on the issue, and rely on app-layer limits (ADR 0004); no upgrade proposal and no in-app fallback in this feature.
- Q: The Hobby project already has an enabled enforcing rule, `API baseline` (path starts with `/api`, 300 per 60 s per IP, Deny 403, no exemptions). Keep it enforcing and add exemptions, or restart with log-only? → A: Keep it enforcing and update it in place: add the cron and webhook exemptions and switch the over-limit response to the platform 429. No log-only phase and no 7-day reminder.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Abusive API volume is blocked before it reaches the app (Priority: P1)

The operator wants a coarse per-IP flood guard in front of every API endpoint. A single client address that sends more than 300 API requests in one minute is blocked at the edge, so the abusive volume never triggers application work, database queries or paid third-party calls.

**Why this priority**: Today there is no edge-level limiting at all. Existing in-app limiters are per-instance and cover only a few routes, so a flood against any other API route reaches the app unchecked. This is the whole point of the feature.

**Independent Test**: From one IP, send more than 300 requests within a minute to an API route. Requests beyond the threshold are rejected with a "too many requests" response and do not appear as function invocations; requests resume after the window passes.

**Acceptance Scenarios**:

1. **Given** the rule is enforcing, **When** one IP sends 301 requests to API routes within one minute, **Then** requests over the threshold receive a rate-limited response and never reach the application.
2. **Given** an IP was blocked, **When** its request rate drops back under the threshold and the window passes, **Then** its requests are served normally again.
3. **Given** two different IPs each send 200 requests in one minute, **When** the rule evaluates them, **Then** neither is blocked (the limit is per IP, not shared).

---

### User Story 2 - Legitimate system callers are never blocked (Priority: P1)

Scheduled jobs, the billing provider's webhook and authentication callbacks keep working. A baseline guard that breaks logins, subscription updates or nightly maintenance is worse than none.

**Why this priority**: Equal to the guard itself; a false positive on these paths causes outages or silent data drift (missed billing events, failed sync jobs).

**Independent Test**: With the rule active, confirm the three scheduled jobs and the billing webhook are exempt (still served when the same IP exceeds 300/min), and that a sign-in/sign-out/OAuth callback flow at normal volume is not rejected.

**Acceptance Scenarios**:

1. **Given** the rule is active, **When** the platform invokes each scheduled job on its schedule, **Then** the job runs and is exempt from rate limiting.
2. **Given** the rule is active, **When** the billing provider delivers webhook events, including a retry burst above 300/min from one IP, **Then** all events are accepted.
3. **Given** the rule is active, **When** a user signs in, signs out or completes an OAuth/session callback, **Then** the flow succeeds and is not rate limited.
4. **Given** several users share one network address (office, mobile carrier), **When** each browses normally, **Then** normal use stays under the threshold and nobody is blocked.

---

### User Story 3 - The existing rule is updated in place without a gap (Priority: P1)

The project already has an enabled flood-guard rule that blocks API traffic over 300 requests per minute per IP but has no exemptions and answers with a block (403) instead of a rate-limit response. The operator updates that rule in place so it gains the exemptions and the rate-limit response, and `/api/` is never unprotected while that happens.

**Why this priority**: The plan allows only one rate-limit rule and it is already in use, so a second rule cannot be added; deleting and recreating the rule would open a gap. Protection already exists and must not be weakened by the change.

**Independent Test**: Record the live rule, publish the update, and confirm the rule is still enabled with the new definition; a burst on a normal API route is still limited at 300/min and the exempt paths are not.

**Acceptance Scenarios**:

1. **Given** the enabled rule, **When** the operator publishes the update, **Then** the rule stays enabled throughout and afterwards matches the documented definition (exemptions added, rate-limit response).
2. **Given** the update is published, **When** a client sends more than 300 requests per minute to a normal API route, **Then** the excess gets the rate-limit response (429), not a block (403).
3. **Given** the update cannot be applied, **When** the operator tries, **Then** the existing rule is left unchanged and the finding is recorded.
4. **Given** the update only removes blocks (adds exemptions, narrows the path match) and changes the response code, **When** it is published, **Then** no request is blocked that the old rule let through.

---

### User Story 4 - The rule is verified and documented for the operator (Priority: P2)

The operator needs confirmation that the current hosting plan permits the rule, a record of what is configured, and how to verify, adjust or roll it back, so the setup is reproducible and reviewable.

**Why this priority**: Plan support and rule limits are unverified today; the rule is a dashboard-level setting that leaves no trace in the repository unless documented.

**Independent Test**: A person who did not configure the rule can read the documentation and (a) find the exact rule definition, (b) verify it is active, (c) verify the exempt paths, (d) disable it.

**Acceptance Scenarios**:

1. **Given** the documentation, **When** an operator follows the verification steps, **Then** they can confirm the rule is active at 300 requests per minute per IP on API paths.
2. **Given** the plan does not permit the rule, **When** this is discovered, **Then** the documentation and the issue record the finding, the existing rule is left as it is, and protection relies on it and the app-layer limits.

---

### Edge Cases

- The plan's single rate-limit slot is already used by an existing rule: that rule is updated in place; no second rule is added and the rule is never deleted and recreated. If the existing rule cannot be updated, work stops, the finding is recorded in the documentation and on the issue, the existing rule stays as it is, and no in-app fallback or plan-upgrade proposal is part of this feature.
- Rule matches too broadly (page routes, static assets) or too narrowly (misses some API routes such as nested paths): scope must be exactly API paths.
- Platform-originated calls (scheduled jobs) may not look like normal client traffic: exemption must be confirmed effective, not assumed.
- Billing provider retry storms after an outage may exceed 300/min from a small set of IPs: webhook path is exempt.
- Many users behind one shared IP (CGNAT, office) legitimately approach the threshold: limit is deliberately coarse; finer per-user limits are handled elsewhere.
- Application-level limiters keep working: edge rule does not replace them, and blocked requests are not double counted.
- Development and preview environments: behavior must be stated (covered or not) so the operator is not surprised.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST apply an edge-level rate limit of 300 requests per minute per client IP to all API paths in production, in enforcing mode.
- **FR-002**: Requests exceeding the limit MUST be rejected before reaching application code, with the platform's standard "too many requests" (HTTP 429) response, not a block (403).
- **FR-003**: The limit MUST be tracked per client IP; one IP exceeding it MUST NOT affect other IPs.
- **FR-004**: The three scheduled-job endpoints MUST be explicitly exempt from the rule.
- **FR-005**: The billing-provider webhook endpoint MUST be explicitly exempt from the rule.
- **FR-006**: Authentication callback and session endpoints MUST remain subject to the rule (not exempt) and MUST NOT be rejected under normal use, including several users behind one shared IP.
- **FR-007**: Non-API routes (pages, static assets) MUST NOT be subject to the rule.
- **FR-008**: Before the change, the plan's rate-limit allowance MUST be confirmed and the existing rule's full definition recorded in the documentation (as the rollback copy). If a rate-limit rule already occupies the allowance, it MUST be updated in place; a second rule MUST NOT be added and the rule MUST NOT be deleted and recreated. If the rule cannot be updated, the feature MUST stop with the finding recorded in the documentation and on the issue, the existing rule left unchanged, and no in-app substitute added.
- **FR-009**: The rule definition (match scope, threshold, window, key, action, exemptions), how to verify it, and how to disable it MUST be documented under `docs/`.
- **FR-010**: The rule MUST be introduced without changing existing in-app rate limiting behavior or API response contracts for allowed requests.
- **FR-011**: The documentation MUST state that this is the baseline layer from ADR 0004 and that per-user and per-endpoint limits are out of scope.
- **FR-012**: The rule MUST stay enabled and enforcing while it is updated, so `/api/` is never unprotected during the change. The update MUST NOT block any request that the previous definition allowed (it only adds exemptions, narrows the path match and changes the response code). Where the plan offers per-rule traffic data, recent blocks SHOULD be reviewed before the change; where it does not (Hobby), that is recorded as unavailable and is not a precondition.
- **FR-013**: The date of the change and the rule's definition before and after MUST be recorded in the documentation so the change can be reverted.

### Key Entities

- **Edge rate-limit rule**: A single firewall rule: path scope (API paths), threshold (300), window (1 minute), key (client IP), action (rate-limit response, HTTP 429), exemptions (scheduled jobs and billing webhook only; auth paths stay covered).
- **Exempt caller path**: An API path excluded from the rule so it stays reachable regardless of volume (scheduled jobs, billing webhook). Auth paths are not exempt.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A test client sending 400 requests in one minute to an API path is rejected for requests beyond 300 in 100% of attempts, and those requests produce zero application invocations.
- **SC-002**: 100% of the three scheduled jobs, billing webhook deliveries and authentication flows tested with the rule active succeed.
- **SC-003**: A normal user session (browsing, searching, editing concerts) never triggers the limit; zero legitimate-user blocks are reported in the first 14 days after the change, and the update blocks nothing that the previous definition allowed.
- **SC-004**: An operator unfamiliar with the setup can verify the rule is active and disable it in under 10 minutes using only the documentation.
- **SC-005**: Plan eligibility is recorded as confirmed or denied before any claim that the rule is active.
- **SC-006**: During the update the rule is never disabled or deleted: `/api/` stays limited at 300/min per IP before, during and after the change, with the exemptions in place afterwards.

## Assumptions

- Production traffic is the target; preview deployments are covered only if the platform applies project rules to them, and the documentation states which.
- The rule is configured through the hosting platform's firewall (dashboard, CLI or API) as chosen in ADR 0004; it is not implemented in application code.
- The project is on the Hobby plan, which allows one rate-limit rule; the existing enabled `API baseline` rule holds it (seen in the dashboard on 2026-12-21: path starts with `/api`, fixed window 60 s, 300 requests, IP key, Deny 403).
- Requires operator access to the hosting dashboard (issue is labelled ready-for-human); the Vercel MCP did not expose firewall config.
- Exempt paths rely on their own secret/signature checks in the application; the edge rule does not protect them.
- Auth callbacks in normal use stay far below 300/min per IP.
- 300/min is a deliberately coarse number; tuning it is a later, data-driven change.
- Application-level and per-user limits, shared counter store and 429 body/`Retry-After` contract are covered by sibling issues and ADR 0004, not here. Edge response format is whatever the platform emits.
