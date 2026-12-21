# Feature Specification: Enforce Public Profile Privacy in Concert List API

**Feature Branch**: `006-public-profile-privacy-api`

**Created**: 2026-12-21

**Status**: Draft

**Input**: User description: "Public profile privacy settings are bypassed in GET /api/concerts #379"

## Clarifications

### Session 2026-12-21

- Q: When a signed-in user requests their own concerts via user ID or username (not the "my concerts only" option), do they get full data? → A: Yes. Ownership is decided by identity (signed-in user's ID matches the requested user), not by request option. Applies even when their profile is not public.
- Q: For a user ID that doesn't exist or isn't public, return "not found" or an empty list? → A: "Not found", identical for missing and non-public users, on both the user-ID and username paths.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Hidden location stays hidden however the profile is queried (Priority: P1)

A user with a public profile has turned on "hide location". Anyone who requests that user's concerts through the concert list API must never receive venue, coordinates, city, or the dates of upcoming concerts. This holds whether the request identifies the user by username or by user ID.

**Why this priority**: This is a privacy leak. Upcoming concert dates plus venues reveal where a person will be and when. The user explicitly opted out of sharing it.

**Independent Test**: Enable "hide location" on a public user, request their concerts by user ID as an unauthenticated visitor, and confirm the response carries no venue, coordinates, city, or future dates.

**Acceptance Scenarios**:

1. **Given** a public user with "hide location" on, **When** a visitor requests that user's concerts by user ID, **Then** venue, coordinates, city and upcoming-concert dates are withheld.
2. **Given** the same user, **When** a visitor requests their concerts by username, **Then** the response is identical in what it withholds.
3. **Given** a public user with "hide location" off, **When** a visitor requests their concerts by either method, **Then** location data is returned as before.

---

### User Story 2 - Hidden cost and private notes never leave the owner's account (Priority: P1)

A user with a public profile has turned on "hide cost". Their ticket cost must not appear anywhere in the response to other people, including the per-attendance record. Personal notes are never shown to other people, regardless of any setting.

**Why this priority**: Today the top-level cost is hidden but the same cost is still present in the attendance record. The setting gives a false sense of privacy. Notes are private by nature and were never meant to be public.

**Independent Test**: Enable "hide cost" on a public user who has concerts with cost and notes. Request their concerts by username and by user ID. Confirm no cost value and no notes appear anywhere in either response.

**Acceptance Scenarios**:

1. **Given** a public user with "hide cost" on, **When** a visitor requests their concerts by any method, **Then** no cost appears in any field of any concert.
2. **Given** a public user with "hide cost" off, **When** a visitor requests their concerts, **Then** cost is shown but notes are still withheld.
3. **Given** a signed-in user viewing their own concerts, **When** they request their list, **Then** cost and notes are returned in full, unaffected by their own privacy settings.

---

### User Story 3 - Non-public users stay invisible (Priority: P2)

A visitor cannot retrieve concerts of a user whose profile is not public, by any request method.

**Why this priority**: The existing behavior already blocks this. It must remain true while the privacy handling is consolidated.

**Independent Test**: Request concerts for a non-public user by username and by user ID. Confirm neither returns that user's concerts.

**Acceptance Scenarios**:

1. **Given** a user whose profile is not public, **When** anyone other than that user requests their concerts by username, **Then** the request is answered as "not found".
2. **Given** the same user, **When** anyone other than that user requests their concerts by user ID, **Then** the same "not found" answer is returned, identical to the answer for a user ID that doesn't exist.

---

### Edge Cases

- A request supplies both a username and a user ID that point to different users. Privacy settings applied must be those of the user whose concerts are actually returned, never another user's.
- A request combines the "my concerts only" option with a user ID or username. The signed-in user's own concerts are returned with full data, and no other user's concerts are exposed.
- A signed-in user with a non-public profile requests their own concerts by user ID or username. They receive full data (owner by identity), while any other requester still gets "not found" / no data.
- A user turns "hide location" or "hide cost" on or off. The next request reflects the new setting immediately, with no stale data.
- A hidden-location concert is in the past versus the future: past concerts still show their date, upcoming concerts do not, and neither shows venue or coordinates (existing behavior, preserved).
- The user ID in a request does not exist or belongs to a non-public user. The response is the same "not found" answer in both cases, so it never reveals whether the user exists but is private.
- Concerts shared with other attendees: only the requested user's attendance data (cost, notes) is ever considered, and other attendees' data is never included.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The concert list API MUST apply the requested user's "hide location" setting to every response that contains another user's concerts, regardless of whether the user is identified by username or by user ID.
- **FR-002**: The concert list API MUST apply the requested user's "hide cost" setting to every response that contains another user's concerts, and MUST remove cost from all places it appears in a concert entry, including the per-attendance record and the legacy top-level cost field.
- **FR-003**: The concert list API MUST never return personal notes for another user's concerts, regardless of that user's settings.
- **FR-004**: When "hide location" is on, the response MUST withhold venue, coordinates, city/address details, and the date of upcoming concerts. Dates of past concerts remain visible.
- **FR-005**: The concert list API MUST return only concerts of users whose profile is public when the requester is not that user. Non-public users' concerts MUST NOT be retrievable by any request method. A missing user and a non-public user MUST produce the same "not found" answer on both the user-ID and username paths.
- **FR-006**: A signed-in user requesting their own concerts MUST receive full data, including cost, notes and location, regardless of their own privacy settings. Ownership is decided by identity: whenever the signed-in user is the requested user, by "my concerts only", user ID or username, they get full data, even if their profile is not public.
- **FR-007**: Privacy handling MUST use a single shared rule for every request method, so a new way of identifying a user cannot skip it.
- **FR-008**: Privacy settings applied MUST always belong to the user whose concerts are returned, including when a request carries conflicting identifiers.
- **FR-009**: Automated tests MUST cover both request methods (username and user ID) for hidden location, hidden cost, withheld notes, non-public users, and own-data access.
- **FR-010**: Existing consumers of the concert list API, including the public profile page and infinite-scroll lists, MUST continue to work, and their displayed output for users with no hidden settings MUST be unchanged.

### Key Entities

- **User privacy settings**: A user's public-profile opt-in, "hide location" and "hide cost" choices. They decide what other people may see.
- **Concert attendance**: A user's own record of attending a shared concert, including their cost and notes. This is the user's personal data, not shared with other attendees.
- **Concert entry (API response)**: One concert as shown to a requester. Its content depends on whether the requester owns the data or is another party.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a user with "hide location" on, 0 of the tested request methods return a venue, coordinates, city, or upcoming-concert date to another person.
- **SC-002**: For a user with "hide cost" on, 0 occurrences of a cost value appear anywhere in concert list API responses to another person, across every request method.
- **SC-003**: 0 occurrences of personal notes appear in any concert list API response about another user's concerts.
- **SC-004**: 100% of requests for a non-public user's concerts by another person return no concert data of that user.
- **SC-005**: A signed-in user sees 100% of their own cost, notes and location data in their own list.
- **SC-006**: Public profile pages and concert lists display the same content as before for users with no hidden settings, with no visible regressions.

## Assumptions

- "Another person" means any requester other than the owner of the concerts, including unauthenticated visitors.
- Notes are private by default and have no public-visibility setting, so they are withheld for all non-owner requests.
- Existing hide-location behavior (blank venue, zeroed coordinates, no address, future date blanked) stays as the definition of "hidden"; this feature only extends where it applies.
- Public profile visibility remains opt-in per user. No new settings are introduced.
- Other routes that expose user data (the public profile page, statistics) are out of scope unless investigation shows they share this gap. The broader audit of data exposure is tracked separately in #197.
- The legacy top-level cost field stays in the response for compatibility until it is removed in its own change.
- The public profile page's server-rendered initial list is a separate response path and is covered by a follow-up issue, not this feature.
