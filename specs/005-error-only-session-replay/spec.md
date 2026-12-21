# Feature Specification: Error-Only Session Replay

**Feature Branch**: `005-error-only-session-replay`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "Session Replay Cookie Banner? #227" — GitHub issue #227, triaged decision: take "Option B – no banner". Stop recording random sessions; keep recording only when an error occurs; document this in the privacy policy.

## Clarifications

### Session 2026-12-21

- Q: Should error-triggered replay also be skipped for users who turned off "include my identifier in error reports" in Settings? → A: No. Error replay is independent of that toggle; the policy states this and existing masking defaults still apply.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Visitors are not recorded unless something breaks (Priority: P1)

A visitor (signed in or not) browses the site and never hits an error. Today, roughly one in ten such sessions is randomly selected and recorded by the error-monitoring provider, with no consent asked — the existing consent banner only governs product analytics. After this feature, a session with no error produces no recording at all.

**Why this priority**: This is the compliance gap. Recording healthy sessions without consent is the exposure the issue raises; closing it removes the need for a consent banner for this recording.

**Independent Test**: Browse several pages and perform normal actions without triggering any error; confirm no session recording is created or sent. Repeat enough times that the former 10% sampling would have selected at least one session.

**Acceptance Scenarios**:

1. **Given** a visitor who has not consented to anything, **When** they browse and interact with the site without any error occurring, **Then** no session recording is captured or transmitted.
2. **Given** a signed-in user with no errors in their session, **When** they navigate across many pages, **Then** no session recording is captured or transmitted for that session.

---

### User Story 2 - Errors still come with a replay for debugging (Priority: P1)

When a visitor's session hits an error, the maintainers still receive a recording around that error, so stability issues remain diagnosable.

**Why this priority**: Preserves the stability value that justifies the legitimate-interest basis. Without it, the change would be a regression in debuggability.

**Independent Test**: Trigger a client-side error in a test session; confirm a recording tied to that error is available to maintainers.

**Acceptance Scenarios**:

1. **Given** a visitor's session, **When** an error occurs, **Then** a recording of that session leading up to and including the error is sent to the monitoring provider.
2. **Given** an error occurs in one session, **When** other sessions have no error, **Then** only the errored session is recorded.

---

### User Story 3 - Privacy policy accurately describes error-only replay (Priority: P2)

A visitor reading the privacy policy learns that session replay is recorded only when an error occurs, why (service stability), on what legal basis (legitimate interest), and which provider processes it.

**Why this priority**: Transparency is the stated condition for relying on legitimate interest instead of consent; the policy must match actual behavior.

**Independent Test**: Read the privacy page; confirm the error-monitoring description states error-only replay, purpose, legal basis, and the provider as processor.

**Acceptance Scenarios**:

1. **Given** the privacy policy, **When** a visitor reads the error-monitoring section, **Then** it states that session replay is recorded only when an error occurs, for service stability, under legitimate interest (Art. 6(1)(f) GDPR).
2. **Given** the privacy policy's recipients/processors section, **When** a visitor reads the entry for the monitoring provider, **Then** it names the provider as the processor of error-triggered replay data.

---

### Edge Cases

- A session errors only after a long healthy stretch: the recording covers the period leading up to the error, but nothing is recorded or sent before an error actually occurs.
- Error shortly after a full page reload: the recording covers the current page load only, since no session state is persisted in the browser.
- Multiple errors in one session: recording behavior stays error-triggered; no change in consent handling is needed.
- Visitor declined or never answered the analytics consent banner: error-triggered replay still operates, since it is not governed by that consent (legitimate interest). Declining analytics must not be described in the policy as disabling error replay.
- User opted out of identifier inclusion in Settings: error-triggered replay still occurs (without the identifier); the opt-out controls only the identifier, not replay.
- The separate, flag-gated product-analytics replay (consent-based) is unaffected and continues to be consent-gated.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST NOT record or transmit a session replay for any session in which no error occurred.
- **FR-002**: System MUST continue to record and transmit a session replay for every session in which an error occurs.
- **FR-003**: The change MUST NOT introduce any new cookie, local-storage or session-storage entry, or other non-essential client-side identifier.
- **FR-004**: The privacy policy MUST state that session replay is recorded only when an error occurs, for service stability, on the basis of legitimate interest, and name the monitoring provider as the processor.
- **FR-005**: Privacy policy wording MUST remain consistent with the existing separate description of consent-based analytics replay (no contradiction between the two).
- **FR-006**: System MUST NOT add a consent banner or consent gate for error-triggered replay (explicitly out of scope per triage decision).
- **FR-007**: Error-triggered replay MUST be independent of the Settings option that controls inclusion of the user identifier in error reports; the privacy policy MUST NOT imply that option disables replay.
- **FR-008**: Existing consent behavior for product analytics (including its optional replay) MUST remain unchanged.

### Key Entities

- **Error-triggered replay**: A recording of a visitor's session around an error, sent to the monitoring provider for diagnosis. Exists only when an error occurred.
- **Privacy policy entry**: The user-facing disclosure of what is recorded, why, on what legal basis, and by whom.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0% of error-free sessions produce a session recording (down from ~10%), verified by a configuration test (session sampling at zero) plus a manual check that browsing without errors sends no recording.
- **SC-002**: 100% of sessions that hit an error still produce a recording available to maintainers.
- **SC-003**: The privacy policy contains an explicit error-only replay statement covering purpose, legal basis, and processor, verified by review before release.
- **SC-004**: Zero new cookies or non-essential client-side identifiers appear after the change, verified by comparing browser storage before and after.
- **SC-005**: Existing automated tests and lint checks continue to pass.

## Assumptions

- The triage decision on issue #227 (Option B, error-only replay, no banner) is final; consent-gating replay (Option A) is out of scope.
- Error-triggered replay rests on legitimate interest in service stability (Art. 6(1)(f) GDPR); this is a legal position taken by the project owner, not verified here.
- The existing data processing agreement with the monitoring provider already covers replay data.
- Replay content masking defaults (text/media masking) are unchanged by this feature.
- PostHog analytics and its flag-gated replay are out of scope.
- No data-model, API, or environment-flag changes are needed.
