# Feature Specification: Shared rate-limit store and enforcement helper

**Feature Branch**: `008-shared-rate-limit-helper`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "#453 — Rate limiting: shared limiter store and enforceRateLimit() helper"

## Clarifications

### Session 2026-12-22

- Q: When a signed-in user calls a route with both a per-user and a per-address limit, does the per-address limit also apply to them? → A: No. Signed-in callers are limited only by the per-user limit; anonymous callers only by the per-address limit.
- Q: If a signed-in user's request has no determinable client address, is it still served under their per-user limit? → A: Yes. Only anonymous requests with no determinable address are refused.
- Q: What response do the AI search and from-setlist routes give when they refuse a request because the counter store is down? → A: 503 with a `Retry-After` header and the route's "unavailable" message (AI search keeps its existing body), not a 429, since the caller is not over a limit.
- Q: Migrated routes apply both a per-user and a per-address limit to signed-in callers today. Do they keep the per-address limit? → A: Yes. Routes that have both limits today keep both for signed-in callers, as a per-route override of the default rule. All other routes follow the default (signed-in: per-user only).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Limits hold across the whole service, not per server instance (Priority: P1)

The operator wants rate limits that are counted once for the whole service. Today each server instance counts on its own, so the real ceiling is the limit multiplied by the number of running instances, and counters vanish whenever an instance restarts. With one shared counter, a client that exceeds a route's limit is refused no matter which instance serves the request.

**Why this priority**: This is the defect the feature exists to fix. Without a global count, every other rule in this feature is only approximate.

**Independent Test**: Send requests to one limited route from one client so that they are spread over several instances (or after an instance restart). The number of accepted requests in a window never exceeds the route's limit, and the request over the limit is refused.

**Acceptance Scenarios**:

1. **Given** a route limited to N requests per window, **When** one client sends N+1 requests in the window, **Then** the first N are served and the N+1th is refused as rate limited.
2. **Given** a client has used part of its allowance, **When** the serving instance is replaced or restarted, **Then** the client's earlier requests still count toward the limit.
3. **Given** a client was refused, **When** the window has passed, **Then** its requests are served again.

---

### User Story 2 - Each endpoint class has a clear limit, and limits follow the person, not just the address (Priority: P1)

The operator groups endpoints into five classes and gives each class a limit. Signed-in users are counted by account, so users who share one network address (mobile carrier, office) do not block each other. Anonymous callers are counted by address. An anonymous request whose address cannot be determined is refused instead of being pooled with every other unknown caller.

| Group | Limit (by default the per-user limit applies to signed-in callers and the per-address limit to anonymous callers) |
|-------|-------|
| External-cost (calls paid or quota-limited third parties) | 20 per minute per user, 30 per minute per address |
| Public read | 60 per minute per address |
| Mutation | 60 per minute per user, 120 per minute per address |
| Auth | 10 per minute per address |
| Feedback | 12 per 15 minutes per address (unchanged) |

**Why this priority**: The planned mobile app puts many users behind shared addresses, so per-user keys are required, and the missing-address pool is a known bypass and a known cross-user collision.

**Independent Test**: Two signed-in users on the same address each stay under their own per-user limit and are both served. An anonymous caller is limited by address. An anonymous request with no determinable address is refused; a signed-in one is served.

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** they send requests to a limited route, **Then** the count is kept against their account, and only the per-user limit applies (the per-address limit does not).
2. **Given** an anonymous caller, **When** they send requests, **Then** the count is kept against their address, and only the per-address limit applies.
3. **Given** two signed-in users on one address, **When** each stays under the per-user limit, **Then** neither is refused, even if their combined traffic exceeds the per-address limit.
4. **Given** an anonymous request whose client address cannot be determined, **When** it reaches a limited route, **Then** it is refused.
5. **Given** a signed-in request whose client address cannot be determined, **When** it reaches a limited route, **Then** it is served under the per-user limit.

---

### User Story 3 - Refused callers get one predictable response (Priority: P1)

A client that is rate limited always receives the same kind of answer: a "too many requests" status, a header saying how long to wait, and a machine-readable body naming the reason and the wait in seconds. The iOS app and the web app can then back off correctly without parsing route-specific wording.

**Why this priority**: Responses today differ per route (plain text on one, different messages on others), and a client cannot reliably honor the wait time. A single contract is needed before more routes are covered and before the mobile app depends on it.

**Independent Test**: Trigger the limit on any covered route and check status, wait-time header and body fields. The response is identical in shape on every route, and the documented contract matches it.

**Acceptance Scenarios**:

1. **Given** a covered route is over its limit, **When** the request is refused, **Then** the response is "too many requests" with a wait-time header and a body containing the error code `rate_limited` and the wait in whole seconds.
2. **Given** a refused response, **When** a client waits the stated time and retries, **Then** the retry is served (assuming no new traffic).
3. **Given** the API contract document, **When** it is compared with real responses, **Then** the limited-response contract matches.

---

### User Story 4 - Existing limited routes move to the shared limiter, with their limits and without copied code (Priority: P1)

The two AI backfill routes, the feedback route, venue search, and the billing checkout and subscription-sync routes all move to the shared limiter. They keep the limits they have today. The separate copied limiter code in the individual routes is removed. The venue search limiter, which currently lets requests through when its memory is full, no longer does.

**Why this priority**: Without migrating these routes the shared limiter has no users and the duplicate, weaker limiters stay in place.

**Independent Test**: For each migrated route, send one request more than its documented limit and confirm refusal with the shared response. Search the codebase and confirm no per-route limiter implementation remains.

**Acceptance Scenarios**:

1. **Given** each migrated route, **When** a caller sends one request more than that route's existing limit, **Then** it is refused, and requests within the limit are served as before.
2. **Given** venue search under heavy unique-caller load, **When** the limiter is under pressure, **Then** requests are never let through unchecked.
3. **Given** the codebase after migration, **When** it is searched for per-route limiter implementations, **Then** none remain; every limited route uses the shared helper.

---

### User Story 5 - A counter-store outage degrades safely (Priority: P2)

If the shared counter cannot be reached or is too slow, the service keeps working. Ordinary routes fall back to a per-instance limit for that request, and the failure is recorded for the operator. The two cost-bearing AI routes refuse the request instead, because an unchecked flood there spends money.

**Why this priority**: The shared store is a new dependency. Its failures must not take the API down, and must not open a free path to paid services.

**Independent Test**: Simulate the store being unreachable, then slow beyond the time budget. Ordinary routes still serve requests under the per-instance limit and log the failure; the two AI routes refuse every request.

**Acceptance Scenarios**:

1. **Given** the store errors or times out, **When** a request arrives at an ordinary limited route, **Then** it is checked against the per-instance limit and the failure is logged.
2. **Given** the store errors or times out, **When** a request arrives at the AI search or from-setlist route, **Then** it is refused with a 503 "unavailable" response and a wait-time header (not a 429).
3. **Given** the store recovers, **When** the next request arrives, **Then** the shared count is used again.

---

### Edge Cases

- Two different callers must never share a counter: the counter name combines the group with the user id or a hashed address, so one group's counts do not affect another.
- On routes that use the default rule, a signed-in caller is never refused because of address-level traffic from others. On the migrated routes that keep both limits, a signed-in caller can be refused when their address exceeds its own limit.
- A signed-in user switching networks keeps one count (by account); the same user signed out is counted by address.
- Raw addresses must not be stored readable in the counter store (the user id is an opaque internal id and is stored as is); entries expire no later than twice their window plus one second after the last request.
- A burst at a window boundary must not allow double the limit (a sliding window, not a fixed one).
- The AI-feature flag off: gated routes still return their existing "unavailable" response before any counting, so disabled features consume no counter.
- Retry-after values are whole seconds and at least 1.
- The edge flood guard from #452 still applies in front of this layer; this feature does not change it.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST provide one shared helper that any API route calls to check and count a request against a named rate-limit group, returning either "allowed" or a ready-to-send limited response.
- **FR-002**: The system MUST define the five groups (external-cost, public-read, mutation, auth, feedback) with the limits in the table above, in one typed configuration.
- **FR-003**: Counts MUST be shared across all server instances and survive instance restarts.
- **FR-004**: The helper MUST count by user account when a session exists and by client address otherwise; by default a signed-in caller is subject only to the per-user limit and an anonymous caller only to the per-address limit. A route MAY opt in to applying both limits to signed-in callers; the migrated routes that apply both today (AI search, from-setlist, and any other migrated route that does) keep that behavior.
- **FR-005**: An anonymous request with no determinable client address MUST be refused, and MUST NOT be counted in a shared "anonymous" bucket. A signed-in request with no determinable address MUST be counted by account and served normally.
- **FR-006**: Counter keys MUST combine the group with a hashed address or the user id; raw addresses MUST NOT be stored. Counters MUST expire no later than twice their window plus one second after the last request (a sliding window needs the previous window as well).
- **FR-007**: A limited request MUST receive status 429, a `Retry-After` header with whole seconds, and the body `{ "error": "rate_limited", "retryAfterSeconds": n }`. The wait is the full window length of the limit that refused the request, so a retry after that wait is always inside a fresh allowance.
- **FR-008**: When the shared store errors or exceeds its time budget, the helper MUST fall back to a per-instance limit for that request and log the failure without exposing user data.
- **FR-009**: The AI search and from-setlist routes MUST refuse the request when the shared store errors or times out (fail closed), with status 503, a `Retry-After` header and the route's "unavailable" message (AI search keeps its existing body), never a 429 `rate_limited`.
- **FR-010**: The AI search, from-setlist, feedback, venue search, billing checkout and subscription-sync routes MUST use the helper and MUST keep their current limits, including any per-address limit they apply to signed-in callers today.
- **FR-011**: The per-instance limiter MUST NOT let requests through when it is full of entries (no fail-open), including venue search.
- **FR-012**: The copied per-route limiter code MUST be removed; only the shared helper and the fallback limiter it uses remain.
- **FR-013**: The 429 contract MUST be documented in `API_CONTRACT.md`, and the per-route entries MUST reflect the unified response.
- **FR-014**: Existing feature flags (AI search, paywall) MUST keep gating their routes before any counting occurs.
- **FR-015**: Rolling the helper out to additional routes and to the authentication endpoints is out of scope; the design MUST allow a new route to adopt it by naming a group.
- **FR-016**: Screens that show a refusal to the user MUST turn the limited response into a plain-language message that includes the wait time, and MUST NOT show the raw error code.
- **FR-017**: The shared store MUST be gated by an environment feature flag, `ENABLE_SHARED_RATE_LIMIT`, that is off by default. With the flag off, every route uses the per-instance limiter with its current limits and the AI routes do not fail closed. With the flag on and the store settings missing or invalid, the helper treats it as a store failure (FR-008, FR-009).

### Key Entities

- **Rate-limit group**: A named class of endpoints with a limit, a window and a key policy (per user, per address, or both).
- **Counter**: A count of requests for one group and one caller within a window. Keyed by group plus hashed address or user id. Expires with its window. Holds no other data.
- **Limited response**: The uniform refusal sent to callers over their limit (status, wait header, error code, wait in seconds).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a route limited to N requests per window, no client gets more than N requests served per window, regardless of how many server instances are running.
- **SC-002**: 100% of the six named routes return the same limited-response shape, and 0 per-route limiter implementations remain in the codebase.
- **SC-003**: Two signed-in users sharing one address are never refused because of each other's traffic, as long as each stays under their own limit.
- **SC-004**: With the shared store enabled and a simulated store outage, ordinary routes keep serving valid traffic, and 100% of requests to the two AI routes are refused until recovery.
- **SC-005**: The limited response gives callers a wait time that, when honored, results in the retry being served in 100% of cases without new traffic.
- **SC-006**: Automated tests cover allow, deny, per-user versus per-address keys, missing address, store failure fallback and AI fail-closed.

## Assumptions

- The shared counter service (an EU-region Redis from the Vercel Marketplace) is provisioned by the operator. The privacy policy and sub-processor list update is in pull request #456 and MUST be live before `ENABLE_SHARED_RATE_LIMIT` is turned on in production. Until then the feature ships dark: merged and tested, with the flag off. This is recorded in ADR 0004 and in the issue's blocking note.
- "Keep existing limits" takes precedence over the group table and over the default signed-in rule for the migrated routes. Where a route's current limit differs from its group default (for example AI search at 10 per minute per user and 20 per minute per address), the route's current limit stays, via a per-route override within its group.
- The endpoint grouping and key policy follow ADR 0004; no new architecture decision is needed.
- The edge flood guard (#452) stays in front of this layer. Firewall rules are out of scope.
- The per-instance limiter stays as the degradation path only.
- Limit values, window lengths and fail-closed route list are configuration, changeable without redesign.
- Better Auth endpoint limiting and rolling out to new routes belong to the sibling rollout issue.
