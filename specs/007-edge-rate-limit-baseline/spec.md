# Feature Specification: Edge rate-limit baseline for API traffic

**Feature Branch**: `007-edge-rate-limit-baseline`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "#452 — Rate limiting: Vercel Firewall edge baseline for /api/*"

## Clarifications

### Session 2026-12-21

- Q: Should cron, Paddle webhook and auth-callback paths be explicitly exempted from the 300/min rule, or only verified to stay under it? → A: Exempt cron and Paddle webhook explicitly; auth paths stay under the rule and are verified.
- Q: Enforce immediately on activation, or log-only first? → A: Log-only for a 7-day observation window, then switch to enforce. A reminder to enforce must exist, due 7 days after go-live.
- Q: What if the plan does not allow the rule or the quota is full? → A: Stop, record the finding in docs and on the issue, and rely on app-layer limits (ADR 0004); no upgrade proposal and no in-app fallback in this feature.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Abusive API volume is blocked before it reaches the app (Priority: P1)

The operator wants a coarse per-IP flood guard in front of every API endpoint. A single client address that sends more than 300 API requests in one minute is blocked at the edge, so the abusive volume never triggers application work, database queries or paid third-party calls.

**Why this priority**: Today there is no edge-level limiting at all. Existing in-app limiters are per-instance and cover only a few routes, so a flood against any other API route reaches the app unchecked. This is the whole point of the feature.

**Independent Test**: From one IP, send more than 300 requests within a minute to an API route. Requests beyond the threshold are rejected with a "too many requests" response and do not appear as function invocations; requests resume after the window passes.

**Acceptance Scenarios**:

1. **Given** the rule is in enforcing mode, **When** one IP sends 301 requests to API routes within one minute, **Then** requests over the threshold receive a rate-limited response and never reach the application.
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

### User Story 3 - The rule is observed, then enforced (Priority: P1)

The rule first runs in log-only mode so the operator can see which IPs would have been blocked without blocking anyone. After 7 days of real traffic with no legitimate caller near the threshold, the operator switches the rule to enforcing mode. The operator is reminded when the 7 days are up, so the rule does not stay log-only by accident.

**Why this priority**: 300/min is an untested guess. Log-only protects real users from a wrong threshold, but only delivers value if enforcement actually follows.

**Independent Test**: Activate in log-only mode; confirm over-threshold traffic is logged but still served. After the window, switch to enforcing mode and confirm over-threshold traffic is blocked (Story 1).

**Acceptance Scenarios**:

1. **Given** the rule is in log-only mode, **When** an IP exceeds 300 requests in a minute, **Then** the request is served and the event is visible in the firewall logs.
2. **Given** the rule went live 7 days ago in log-only mode, **When** the 7th day arrives, **Then** the operator receives a reminder to review the logs and switch to enforcing mode.
3. **Given** the observation window logs show a legitimate caller above the threshold, **When** the operator reviews them, **Then** the threshold or exemptions are adjusted before enforcement is enabled.

---

### User Story 4 - The rule is verified and documented for the operator (Priority: P2)

The operator needs confirmation that the current hosting plan permits the rule, a record of what is configured, and how to verify, adjust or roll it back, so the setup is reproducible and reviewable.

**Why this priority**: Plan support and rule limits are unverified today; the rule is a dashboard-level setting that leaves no trace in the repository unless documented.

**Independent Test**: A person who did not configure the rule can read the documentation and (a) find the exact rule definition, (b) verify it is active, (c) verify the exempt paths, (d) disable it.

**Acceptance Scenarios**:

1. **Given** the documentation, **When** an operator follows the verification steps, **Then** they can confirm the rule is active at 300 requests per minute per IP on API paths.
2. **Given** the plan does not permit the rule, **When** this is discovered, **Then** the documentation and the issue record the finding, the rule is not configured, and protection relies on app-layer limits.

---

### Edge Cases

- Plan does not allow a rate-limit rule, or its rule quota is exhausted: work stops, the finding is recorded in the documentation and on the issue, and protection relies on the app-layer limits from ADR 0004. No in-app fallback or plan-upgrade proposal is part of this feature, and nothing claims the rule is active.
- Rule matches too broadly (page routes, static assets) or too narrowly (misses some API routes such as nested paths): scope must be exactly API paths.
- Platform-originated calls (scheduled jobs) may not look like normal client traffic: exemption must be confirmed effective, not assumed.
- Billing provider retry storms after an outage may exceed 300/min from a small set of IPs: webhook path is exempt.
- Many users behind one shared IP (CGNAT, office) legitimately approach the threshold: limit is deliberately coarse; finer per-user limits are handled elsewhere.
- Application-level limiters keep working: edge rule does not replace them, and blocked requests are not double counted.
- Development and preview environments: behavior must be stated (covered or not) so the operator is not surprised.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST apply an edge-level rate limit of 300 requests per minute per client IP to all API paths in production, first in log-only mode, then in enforcing mode (FR-012).
- **FR-002**: Once enforcing, requests exceeding the limit MUST be rejected before reaching application code, with a standard "too many requests" response.
- **FR-003**: The limit MUST be tracked per client IP; one IP exceeding it MUST NOT affect other IPs.
- **FR-004**: The three scheduled-job endpoints MUST be explicitly exempt from the rule.
- **FR-005**: The billing-provider webhook endpoint MUST be explicitly exempt from the rule.
- **FR-006**: Authentication callback and session endpoints MUST remain subject to the rule (not exempt) and MUST NOT be rejected under normal use, including several users behind one shared IP.
- **FR-007**: Non-API routes (pages, static assets) MUST NOT be subject to the rule.
- **FR-008**: Before activation, it MUST be confirmed that the hosting plan permits the rule and that rule-count limits are not exceeded; the outcome MUST be recorded. If either check fails, the feature MUST stop at that point with the finding recorded in the documentation and on the issue, and MUST NOT add an in-app substitute.
- **FR-009**: The rule definition (match scope, threshold, window, key, action, exemptions), how to verify it, and how to disable it MUST be documented under `docs/`.
- **FR-010**: The rule MUST be introduced without changing existing in-app rate limiting behavior or API response contracts for allowed requests.
- **FR-011**: The documentation MUST state that this is the baseline layer from ADR 0004 and that per-user and per-endpoint limits are out of scope.
- **FR-012**: The rule MUST start in log-only mode (over-threshold requests served and logged) and stay there for a 7-day observation window before being switched to enforcing mode. Enforcement is enabled only if, in the logs, no legitimate IP (including known shared-network addresses) has over-limit log events; log-only data shows only requests over 300/min; otherwise the threshold or exemptions are adjusted and the 7-day window restarts.
- **FR-013**: A reminder to review the logs and enforce MUST be created at activation, due 7 days after go-live. The go-live date and the due date MUST be recorded in the documentation.

### Key Entities

- **Edge rate-limit rule**: A single firewall rule: path scope (API paths), threshold (300), window (1 minute), key (client IP), mode (log-only for 7 days, then enforcing), action when enforcing (reject with "too many requests"), exemptions (scheduled jobs and billing webhook only; auth paths stay covered).
- **Exempt caller path**: An API path excluded from the rule so it stays reachable regardless of volume (scheduled jobs, billing webhook). Auth paths are not exempt.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Once enforcing, a test client sending 400 requests in one minute to an API path is rejected for requests beyond 300 in 100% of attempts, and those requests produce zero application invocations. In log-only mode the same test serves all 400 and logs the excess.
- **SC-002**: 100% of the three scheduled jobs, billing webhook deliveries and authentication flows tested with the rule active succeed.
- **SC-003**: A normal user session (browsing, searching, editing concerts) never triggers the limit; zero legitimate IPs exceed the threshold in the 7-day log-only window, and zero legitimate-user blocks are reported in the first 14 days after enforcement.
- **SC-004**: An operator unfamiliar with the setup can verify the rule is active and disable it in under 10 minutes using only the documentation.
- **SC-005**: Plan eligibility is recorded as confirmed or denied before any claim that the rule is active.
- **SC-006**: The rule is switched to enforcing mode within 3 days of the 7-day mark in 100% of rollouts (it is never left log-only unnoticed).

## Assumptions

- Production traffic is the target; preview deployments are covered only if the platform applies project rules to them, and the documentation states which.
- The rule is configured through the hosting platform's firewall (dashboard, CLI or API) as chosen in ADR 0004; it is not implemented in application code.
- Go-live date is unknown until a human activates the rule, so the reminder is created at activation, not in advance.
- Requires operator access to the hosting dashboard (issue is labelled ready-for-human); the Vercel MCP did not expose firewall config.
- Exempt paths rely on their own secret/signature checks in the application; the edge rule does not protect them.
- Auth callbacks in normal use stay far below 300/min per IP.
- 300/min is a deliberately coarse number; tuning it is a later, data-driven change.
- Application-level and per-user limits, shared counter store and 429 body/`Retry-After` contract are covered by sibling issues and ADR 0004, not here. Edge response format is whatever the platform emits.
