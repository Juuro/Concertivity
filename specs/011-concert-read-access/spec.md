# Feature Specification: Attendee-Only Read Access to a Single Concert

**Feature Branch**: `011-concert-read-access`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "#381" (GitHub issue #381: only signed-in attendees may read a concert through `GET /api/concerts/[id]`)

## Background

Anyone who knows a concert's id can currently read it (date, venue, coordinates, bands, festival, number of attendees) without signing in. That single-concert read also has no request limit. This is a privacy defect: access to a concert's details must be limited to the people who attended it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Concert details are hidden from everyone who did not attend (Priority: P1)

A person who is not signed in, or is signed in but has not recorded attending a concert, asks for that concert by its id and learns nothing about it.

**Why this priority**: This closes the data exposure. It is the reason for the change.

**Independent Test**: Request an existing concert without signing in, then as a signed-in non-attendee. Neither response contains any concert data.

**Acceptance Scenarios**:

1. **Given** no signed-in session, **When** a concert is requested by id, **Then** the request is refused as unauthorized and the concert is never looked up.
2. **Given** a signed-in user who did not attend the concert, **When** they request it, **Then** they are told it was not found.
3. **Given** a signed-in user, **When** they request an id that does not exist, **Then** the response is identical to scenario 2.

---

### User Story 2 - Attendees keep reading their concerts as before (Priority: P1)

A signed-in attendee requests a concert they attended and receives the same information as today, including their own attendance record.

**Why this priority**: The fix must not take away legitimate access.

**Independent Test**: As an attendee, request the concert and compare the response with today's.

**Acceptance Scenarios**:

1. **Given** a signed-in attendee, **When** they request the concert, **Then** they receive the same content as today, including their own cost and notes.
2. **Given** a concert shared with other attendees, **When** one attendee requests it, **Then** no other attendee's cost or notes appear.

---

### User Story 3 - Repeated reads are limited (Priority: P2)

A signed-in user who sends too many read requests is temporarily refused.

**Why this priority**: Limits abuse such as bulk guessing of ids. Exposure is already closed by stories 1 and 2.

**Independent Test**: As one user, request a concert more often than the limit allows and observe the refusal.

**Acceptance Scenarios**:

1. **Given** a signed-in attendee over the limit, **When** they request the concert, **Then** they receive the application's standard "too many requests" response.
2. **Given** a request without a session, **When** it is made any number of times, **Then** it is answered as unauthorized and counts against no user's limit.

### Edge Cases

- A user removes their attendance: later reads of that concert answer "not found", even if they originally created the concert.
- A user is recorded only as the concert's original creator (deprecated ownership) without attendance: "not found".
- An administrator who did not attend: "not found", same as anyone else.
- Another attendee has a public profile: this does not grant access.
- A signed-in user over the limit requests a concert they did not attend: "too many requests", revealing nothing about the concert.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Reading a single concert MUST require a signed-in session. Without one, the system MUST answer `401` with `{ "error": "Unauthorized" }` and MUST NOT read the concert.
- **FR-002**: The system MUST return a concert only to a user with a recorded attendance for it. The deprecated creator field MUST NOT grant access.
- **FR-003**: For a signed-in non-attendee and for an unknown id, the system MUST answer `404` with the same body, so ids cannot be probed.
- **FR-004**: An attendee MUST receive `200` with the same content as today, including their own attendance and no other user's cost or notes.
- **FR-005**: There MUST be no exception for administrators or for public profiles of other attendees.
- **FR-006**: Reads MUST be limited per user, using the same limit category as the personal data export. Over the limit, the system MUST give its standard `429` response. Unauthorized requests MUST be refused before anything is counted.
- **FR-007**: Updating and deleting a concert MUST behave as before.
- **FR-008**: The rate-limit documentation from feature 009, which lists only update and delete for this address, MUST also list the read.
- **FR-009**: Automated tests MUST cover each of: no session, non-attendee, unknown id, attendee, and over the limit.

### Key Entities

- **Concert**: An event shared by all of its attendees (date, venue, location, bands, festival).
- **Attendance**: One user's record of having attended a concert, with that user's own cost, notes and support acts. It alone decides who may read the concert.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 concert details are returned to requests from people who did not attend.
- **SC-002**: A caller cannot distinguish an existing concert they did not attend from one that does not exist, based on the response.
- **SC-003**: 100% of attendees can still read their concerts with the same content as before.
- **SC-004**: Reads by a single user are limited by the application's existing per-user limit. While the shared limit store is switched off (the default), each running instance counts separately.

## Assumptions

- The only rule is "attendee only". It will be widened only when a real consumer needs it.
- The existing sign-in and request-limiting mechanisms are reused, including the existing limit values.
- The application itself has one caller of the underlying concert lookup (this read), so no screen depends on anonymous access.
- Out of scope: the wider data-access review (#197), the concert list read and its own visibility rules, and sharing single concerts or public reads for mobile apps (#198).
