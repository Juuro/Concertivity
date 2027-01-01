# Feature Specification: Admin-Only Band Enrichment on the Band Page

**Feature Branch**: `016-admin-only-band-enrich`

**Created**: 2026-12-30

**Status**: Draft

**Input**: User description: "#382" (GitHub issue #382, including its triage brief, which defines the scope)

## Background

Band enrichment looks up a band's image, website and genres at external services and saves the result. Bands are shared by all users. The band page shows a retry button for this to admins only, but the request behind the button accepts every signed-in user. It is also a plain read request (`GET`), so following a link is enough to start it, and it leaves no trace in the admin activity log.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Only admins can start an enrichment (Priority: P1)

A signed-in user who is not an admin sends the enrichment request for a band directly. The request is refused, and the band stays as it was.

**Why this priority**: This is the actual harm today: any user can change data that all users share and cause calls to external services.

**Independent Test**: Send the request as a signed-in non-admin and confirm the refusal, an unchanged band, no external lookup and no activity record.

**Acceptance Scenarios**:

1. **Given** a signed-in user without the admin role, **When** they request an enrichment, **Then** it is refused as forbidden, nothing is looked up or changed, and no activity is recorded.
2. **Given** a signed-in user without the admin role, **When** they request an enrichment for a band that does not exist, **Then** they get the same refusal as for an existing band.
3. **Given** a person who is not signed in, **When** they request an enrichment, **Then** they are told to sign in, as before.
4. **Given** a banned caller, including a banned admin, **When** they request an enrichment, **Then** it is refused as forbidden, as before.

---

### User Story 2 - Following a link never changes a band (Priority: P1)

An admin opens a link, or their browser loads an address in advance. Neither starts an enrichment, even though the admin is signed in.

**Why this priority**: The admin check alone does not help here, because the request would carry the admin's own sign-in.

**Independent Test**: As a signed-in admin, open the enrichment address in the browser and confirm that the band is unchanged and no activity is recorded.

**Acceptance Scenarios**:

1. **Given** a signed-in admin, **When** they open the enrichment address as a link, **Then** the request is answered as "method not allowed" and nothing is looked up, changed or recorded.

---

### User Story 3 - Admins can still retry from the band page (Priority: P1)

An admin sees a band without an image and presses the retry button on the band page. When the lookup is done, the page shows the new data.

**Why this priority**: It is the only legitimate use of this request and must not break.

**Independent Test**: As an admin, press the retry button on a band without an image and confirm that the page shows the saved result without a manual reload.

**Acceptance Scenarios**:

1. **Given** an admin on the page of a band without an image, **When** they press retry and data is found, **Then** the data is saved and the page shows it once the button stops loading.
2. **Given** an admin, **When** they press retry and nothing is found, **Then** the page behaves as before.
3. **Given** an admin who has reached the request limit, **When** they press retry, **Then** they see the existing message about the limit, and nothing is looked up or recorded.

---

### User Story 4 - Retries appear in the activity log (Priority: P2)

An admin reviews the activity log and sees who started an enrichment from a band page, for which band and when.

**Why this priority**: It closes a gap in accountability, but causes no harm by itself.

**Independent Test**: Press retry once as an admin and confirm exactly one new "Enriched band" entry with the right admin and band.

**Acceptance Scenarios**:

1. **Given** an admin, **When** they start an enrichment from the band page, **Then** exactly one entry is recorded, in the same form as an enrichment started from the admin area.
2. **Given** an admin, **When** they request an enrichment for an unknown or invalid band address, **Then** they are told that the band was not found and no entry is recorded.

### Edge Cases

- The lookup finds nothing or fails after it was started: the activity entry stays, because it records that the admin started the enrichment.
- The band is deleted or its address changes while the lookup runs: the admin is told that the band was not found, as before. The activity entry stays.
- The activity entry cannot be saved: the request fails with a server error and no lookup starts.
- A user without the admin role has also reached the request limit: they are refused as forbidden.
- The admin role was removed while the user has the band page open: the request is refused as soon as the remembered sign-in is renewed, which takes up to 5 minutes. This is the same for every admin action.
- An admin still has the band page open from before the release: the old button no longer starts an enrichment. Reloading the page fixes it.

## Requirements *(mandatory)*

### Functional Requirements

**Access**

- **FR-001**: The band page's enrichment request MUST be accepted only from signed-in callers with the admin role and without an active ban.
- **FR-002**: Signed-in callers without the admin role MUST get "forbidden" (403) with `{ "error": "Forbidden" }`, before any band is looked up, enriched or recorded in the activity log.
- **FR-003**: Callers without a session MUST get 401 and banned callers 403, as before. Both checks come before the role check.
- **FR-004**: The request MUST be a `POST`. A `GET` to the same address MUST be answered with "method not allowed" (405) and have no effect.
- **FR-005**: The existing request limit MUST stay unchanged for admins. A request over the limit MUST NOT start an enrichment or record an entry.

**Activity log**

- **FR-006**: Once the band is found, the system MUST record one entry before the enrichment starts. The entry MUST have the same form as one from the admin area: the admin, the action `band_enrich`, the band as target, the band's name, and that the enrichment was not limited to the image.
- **FR-007**: Requests that are refused or name a band that is unknown or invalid when they arrive MUST NOT record an entry.
- **FR-008**: If the entry cannot be saved, the enrichment MUST NOT start.

**Unchanged behavior**

- **FR-009**: The request MUST keep its address and MUST be answered only after the enrichment has finished, so that the refreshed page shows the result.
- **FR-010**: For admins, the answers for success, "nothing found", an unknown or invalid band (404) and a failure (500) MUST stay the same.
- **FR-011**: The retry button MUST use the new request type. Its look, its visibility for admins only, its loading state, its message about the limit and the page refresh MUST stay the same.

**Protection against regressions**

- **FR-012**: The automated check that every changing request refuses banned users MUST still cover this request, without the special exception that it needs today.

### Key Entities

- **Band**: Shared by all users. Has a name, an address, and an image, a website and genres that an enrichment can fill.
- **Admin activity record**: States which admin did what to which target and when.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of enrichment requests from callers who are signed out, banned or not admins are refused, with 0 external lookups, 0 changed bands and 0 activity entries.
- **SC-002**: Opening the enrichment address as a link changes 0 bands, whoever is signed in.
- **SC-003**: Every enrichment that an admin starts from a band page has exactly 1 activity entry.
- **SC-004**: An admin can still update a band from its page with one press and sees the result without a manual reload.
- **SC-005**: Automated tests cover the allowed case and every refusal (signed out, banned, not an admin, over the limit, unknown band, invalid band address, `GET`), the failed activity entry, and the request type sent by the retry button.

## Assumptions

- **The triage brief replaces two points of the issue text**: The request already has a limit, and the Last.fm fields no longer exist.
- **The admin area's enrichment request is not a replacement**: It only queues the work and answers at once, so the band page would refresh before the result is saved.
- **The role is checked before the request limit**: The brief leaves the order open. This way, users without the admin role always get the same answer.
- **The retry button is the only known caller**: No transition period for the old request type is needed.
- **Out of scope**:
  - how lookups work, including when a band counts as looked up and the overwriting of the website (#479)
  - other gaps in the admin activity log (#390)
  - the enrichment requests of the admin area and the automatic image lookup on the band page
  - the look of the retry button, and new messages for refused or failed retries
- No new or changed stored information, no new third-party services, no new screens and no new texts. No design system components or tokens are affected.
