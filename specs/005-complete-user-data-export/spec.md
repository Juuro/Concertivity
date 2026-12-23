# Feature Specification: Complete User Data Export

**Feature Branch**: `005-complete-user-data-export`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "#444 — Export: include AppFeedback and remaining user fields" (follow-up to #214)

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Export includes my submitted feedback (Priority: P1)

A signed-in user downloads their JSON data export from settings. Today the export omits feedback they submitted to the app, so it is not a complete copy of their personal data. After this change the export also lists every feedback entry they submitted, with the fields they themselves provided or could see, and without any internal handling data the team attached to it.

**Why this priority**: Feedback messages are free text written by the user and are personal data. Omitting them leaves the GDPR Art. 15/20 export incomplete. This is the core gap.

**Independent Test**: Create a user with several feedback entries (one with internal triage data attached), request the JSON export, and verify all entries appear with user-visible fields only.

**Acceptance Scenarios**:

1. **Given** a signed-in user with three submitted feedback entries, **When** they download the JSON export, **Then** the export contains exactly those three entries, each with category, message, submission time, page path and browser identifier as submitted.
2. **Given** a feedback entry that staff triaged (status, priority, owner, internal notes, tags, linked issue), **When** the user exports, **Then** none of those internal fields appear.
3. **Given** a user with no feedback, **When** they export, **Then** the feedback section is present and empty.
4. **Given** two users who both submitted feedback, **When** one exports, **Then** the other's feedback never appears.

---

### User Story 2 - Export includes all my profile settings and status (Priority: P2)

The profile block of the export also contains the remaining account attributes tied to the user: whether their email is verified, their error-report identifier preference, their account role, and their lifetime-invitation status.

**Why this priority**: These are attributes about the person held by the service. Completeness matters, but the data is low-sensitivity compared to free-text feedback.

**Independent Test**: Export for a user with non-default values for each field and verify the values appear in the profile block.

**Acceptance Scenarios**:

1. **Given** a user with a verified email and the error-report identifier preference enabled, **When** they export, **Then** the profile block shows both values accurately.
2. **Given** a user whose role and lifetime-invitation status were set by an admin, **When** they export, **Then** those values appear in the profile block.

---

### User Story 3 - Clearer, tidier export structure (Priority: P3)

The section holding recent payment-provider webhook events is renamed to a key that says what it is, and redundant internal checks are removed, without changing the meaning of what the user receives.

**Why this priority**: Clarity for users reading their own export; no new data.

**Independent Test**: Export and verify the renamed section holds the same redacted events; a missing-user condition still yields a single "not found" response.

**Acceptance Scenarios**:

1. **Given** a user with a billing account and past webhook events, **When** they export, **Then** the redacted events appear under the new clearer key and no key with the old name remains.
2. **Given** a session whose user no longer exists, **When** export is requested, **Then** the response is "not found".

---

### Edge Cases

- Unauthenticated request: rejected with unauthorized, no data returned.
- Invalid format value: rejected with a bad-request error naming valid formats.
- CSV format: unchanged, concert attendance only; feedback and new profile fields are not in CSV.
- Feedback whose author link was cleared (author deleted) is not exported to anyone.
- Very long feedback messages or special characters are exported intact.
- Feedback entries are ordered newest first.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The JSON export MUST include all feedback entries submitted by the requesting user, and only theirs.
- **FR-002**: Each exported feedback entry MUST contain only user-visible fields: identifier, category, message, submission time, page path, and browser identifier.
- **FR-003**: Exported feedback MUST NOT contain triage or internal fields: triage status, priority, owner, internal notes, tags, linked issue data, or triage timestamps.
- **FR-004**: The JSON export profile block MUST additionally include email-verified status, the error-report identifier preference, role, and lifetime-invitation status.
- **FR-005**: The section currently named `paddleWebhookSample` MUST be renamed to `recentBillingEvents` with unchanged redacted content, and the old key MUST be removed.
- **FR-006**: The export MUST require an authenticated session and MUST only read data owned by that session's user.
- **FR-007**: The CSV export MUST remain concert-only and unchanged in columns and content.
- **FR-008**: Invalid format values MUST be rejected with a bad-request response.
- **FR-009**: The duplicated missing-user check MUST be removed; a missing user still yields a single not-found response.
- **FR-010**: Automated tests MUST cover: unauthorized without session, bad format, JSON shape including feedback and absence of internal fields, CSV output, and no leakage of another user's data.
- **FR-011**: The privacy policy wording about what data users can export MUST match the actual export contents.
- **FR-012**: Account and session records (credentials, tokens) MUST NOT be exported.

### Key Entities

- **User profile**: The requesting user's account attributes (identity, preferences, privacy settings, plus the newly added status fields).
- **Feedback entry**: A message a user sent to the team, with category and page context; has internal triage data that is never exported.
- **Concert attendance**: Existing exported records, unchanged.
- **Billing events**: Redacted recent payment-provider events, exported under the renamed key.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of a user's own feedback entries appear in their JSON export.
- **SC-002**: 0 internal triage fields appear in any export, verified by automated test.
- **SC-003**: 0 records belonging to another user appear in any export, verified by automated test with two users.
- **SC-004**: Every field in the export is accounted for in the privacy policy's description of exportable data (no undisclosed exported category, no claimed category missing).
- **SC-005**: Users can still download JSON and CSV exports from settings with no change in steps or time taken.

## Assumptions

- `role` and `lifetimeInvited` are included: although admin-set, they are information about the user held by the service and fall under the right of access. The PR records this per-field reasoning.
- "User-visible feedback fields" means what the user supplied or the system captured at submission (category, message, time, page path, browser identifier).
- Settings UI, export formats, async or emailed exports are out of scope; no new buttons.
- Account and session data stays excluded because it holds credentials and tokens.
- Existing data deletion path already covers feedback; not changed here.
- The privacy policy's Art. 15 bullet lists what the export contains and states that internal triage notes on feedback are not part of it. This is a deliberate disclosure of the exclusion in FR-003, not an extra feature; it must change together with FR-003.
- The export JSON is an API-visible shape; renaming the webhook key is a deliberate minor breaking change for any consumer of the old key (none known beyond the user's own download).
