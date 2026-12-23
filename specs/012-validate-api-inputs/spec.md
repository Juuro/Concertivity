# Feature Specification: Validate Input on the Remaining API Routes

**Feature Branch**: `012-validate-api-inputs`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "#389" (GitHub issue #389, including its triage brief, which defines the scope)

## Clarifications

### Session 2026-12-23

- Q: Should this feature also validate the inputs that the triage brief does not name? → A: Yes, all unchecked inputs. Concert create, update and delete stay in #473.
- Q: Should deleting orphaned festivals refuse an unreadable body or an empty or malformed list? → A: Yes. A non-empty list is always required; "delete all" is removed.
- Q: Should the admin ban screen send the expiry with the admin's time zone? → A: Yes. Values without a time zone stay accepted.
- Q: What is the longest username a user may save? → A: 50 characters; a longer name already saved stays valid while unchanged.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Bad band data is never saved (Priority: P1)

A signed-in user creates a band, or an admin edits one. Bands are shared by all users, so a value that is too long, of the wrong type, or an unsafe link must be refused with a clear message instead of being saved.

**Why this priority**: This is the only path in scope where any signed-in user can write bad values into data that everyone sees.

**Independent Test**: Send each invalid value to band creation and band editing and confirm a refusal and unchanged data; then create and edit a band through the app as before.

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** they create a band with a name that is missing, blank, not text, or longer than 200 characters, **Then** the request is refused as invalid and no band is created.
2. **Given** a signed-in user, **When** they create a band with a website or Last.fm link that is not an http(s) address, **Then** the request is refused and no band is created.
3. **Given** a signed-in user, **When** they create a band with more than 20 genres, a genre longer than 50 characters, a biography longer than 5000 characters, or a badly formed short name (slug), **Then** the request is refused and no band is created.
4. **Given** an admin, **When** they edit a band with an invalid name or link, **Then** the request is refused and the band is unchanged.
5. **Given** an admin, **When** they submit an empty link field, **Then** the stored link is cleared.

---

### User Story 2 - A ban cannot be applied by mistake (Priority: P2)

An admin bans a user, permanently or until a date. A request with an unreadable body or an unusable date must be refused instead of turning into a permanent ban or a failure.

**Why this priority**: A wrong ban locks a person out of their account, but only admins can trigger it.

**Independent Test**: Send invalid and past expiry dates and an unreadable body, and confirm the user stays unbanned; then ban with and without an expiry from the admin screen.

**Acceptance Scenarios**:

1. **Given** an admin, **When** they ban a user with an expiry that is not a valid date or is in the past, **Then** the request is refused, the user is not banned, and no admin activity is recorded.
2. **Given** an admin, **When** they send a body that cannot be read, **Then** the request is refused and the user is not banned.
3. **Given** an admin, **When** they ban a user with no expiry, **Then** the ban is permanent.
4. **Given** an admin, **When** they ban a user with a future expiry chosen in the admin screen, **Then** the ban ends at the date and time picked, in the admin's own time zone.

---

### User Story 3 - Lists and searches answer predictably (Priority: P3)

Anyone browsing concerts, searching festivals, or (as an admin) paging through maintenance lists gets a sensible answer for unusual paging and filter values, never a server error.

**Why this priority**: These requests only read data, so the harm is limited to server errors and confusing results.

**Independent Test**: Request each list with missing, unreadable, negative and very large paging values, and the concert list with bad filter values.

**Acceptance Scenarios**:

1. **Given** any list in scope, **When** the page size or start position is missing or unreadable, **Then** the default is used.
2. **Given** any list in scope, **When** the page size is very large, **Then** it is limited to that list's maximum; **When** a value is negative, **Then** the smallest allowed value is used.
3. **Given** the concert list, **When** the direction, year or page marker (cursor) is invalid, **Then** the request is refused as invalid.
4. **Given** the festival search, **When** the search text has surrounding spaces or is overly long, **Then** it is trimmed and shortened before searching.

---

### User Story 4 - Admin tools and profile settings refuse bad input (Priority: P2)

An admin merges, enriches, geocodes or deletes records, and a user saves their profile settings. A malformed request must be refused instead of failing, being half-applied, or doing more than asked.

**Why this priority**: Several of these actions delete or overwrite shared data and cannot be undone.

**Independent Test**: Send wrong types, unreadable bodies and badly formed identifiers to each action and confirm a refusal with data unchanged; then use each action from the app.

**Acceptance Scenarios**:

1. **Given** an admin, **When** a bulk or merge action receives identifiers that are not a list of texts, or a yes/no option that is neither, **Then** the request is refused and nothing changes.
2. **Given** a signed-in user, **When** they save a profile value of the wrong type, **Then** the request is refused and the profile is unchanged.
3. **Given** any signed-in user or admin, **When** an identifier in the address is badly formed, **Then** the answer is the same as for an unknown record.

### Edge Cases

- A festival deletion request without a body, or with an empty list, is refused. It no longer deletes every orphaned festival.
- A body that cannot be read, or is not an object, on band creation, band editing or ban: refused as invalid, not a server error.
- A ban request with no body at all stays a permanent ban without a reason, as today.
- An empty expiry text is invalid. Only an absent or empty-valued (null) expiry means permanent.
- A profile save with a username of more than 50 characters is refused, unless it is the name already saved.
- A band name of only spaces is blank and therefore refused.
- A band name with no Latin letters or digits yields an empty generated short name. Behaviour is unchanged by this feature, because the format rule applies to short names supplied by the caller.
- Creating a band that already exists keeps answering "already exists" and returning the existing band.
- A person who is not signed in, not an admin, or over the rate limit gets the same answer as before, whether or not their input is valid.

## Requirements *(mandatory)*

### Functional Requirements

**General**

- **FR-001**: Each route in scope MUST check its body and query values against one declared set of rules before using them.
- **FR-002**: Refused input MUST get an "invalid request" answer (400) in the form `{ "error": string }`, without exposing internal details.
- **FR-003**: A refused request MUST NOT write anything or start any follow-up work (such as band enrichment or an activity record).
- **FR-004**: Sign-in, role, ownership and rate-limit checks MUST run as before.

**Bands (create and edit)**

- **FR-005**: The name MUST be trimmed and 1 to 200 characters long. It is required on create and optional on edit.
- **FR-006**: Website and Last.fm links MUST be http or https addresses. An empty value means no link, and on edit clears it. The existing rule for the image link on edit MUST stay.
- **FR-007**: Genres MUST be a list of at most 20 texts of 1 to 50 characters each, trimmed.
- **FR-008**: The biography MUST be at most 5000 characters.
- **FR-009**: A caller-supplied short name MUST have the format the system itself generates from names.

**Lists and searches**

- **FR-010**: Page size and start position MUST never be non-numeric or negative when used. Missing or unreadable values use the default, out-of-range values are limited to the allowed range, and each list keeps its current default and maximum. This covers the festival search and the admin lists of users, activity, bands without concerts, festivals without concerts, concerts without a city, bands missing Last.fm data, bands missing images, bands with failed enrichment, and duplicate bands.
- **FR-011**: On the concert list, direction MUST be `forward` or `backward`, year MUST be a four-digit year, and cursor MUST be a non-empty text of at most 64 characters. Absent values keep their current defaults; invalid values are refused. An empty direction, year, band or city filter counts as absent; an empty cursor is refused.
- **FR-012**: Festival search text MUST be trimmed and length-limited in the same way as band search. Text that is too short returns an empty list, as today.

**Admin ban**

- **FR-013**: The expiry MUST be absent or null (permanent), or a valid date in the future. The admin screen MUST send the expiry with its time zone, so the ban ends at the time the admin picked. Dates without a time zone stay accepted and are read as they are today.
- **FR-014**: The reason stays optional text, stored as plain text and shortened to 500 characters as today.

**Profile settings**

- **FR-015**: Currency MUST be one of the supported currencies, username MUST contain only lowercase letters, numbers and hyphens (as today) and be at most 50 characters (a longer name already saved stays valid while unchanged), and each on/off setting MUST be true or false.

**Admin tools**

- **FR-016**: Record identifiers sent to band merge, bulk enrichment, bulk geocoding and festival deletion MUST be non-empty texts of at most 64 characters, in a list where a list is expected. A list holds at most 100. Existing per-request maximums stay.
- **FR-017**: Yes/no options (image only, forced deletion, trial run) MUST be true or false; other values are refused.
- **FR-018**: The duplicate-match threshold MUST be a number from 0 to 1; a missing or unreadable value uses the default, and a number outside 0 to 1 is refused.
- **FR-021**: Orphaned-festival deletion MUST require a non-empty list of festivals. A missing or unreadable body and an empty or malformed list are refused; no request deletes all of them.

**Other values**

- **FR-019**: Identifiers in the address MUST be non-empty texts of at most 64 characters, and short names in the address or in a filter at most 400; a badly formed one is answered like an unknown record, or refused in a filter.
- **FR-020**: Free-text filters and lookups (concert list city filter, admin activity filters, band and festival name checks) MUST be at most 200 characters; longer values are refused.
- **FR-022**: Text containing a null character MUST be refused (a badly formed path value is answered like an unknown record).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Every rule above is proven by at least one automated test with an invalid value.
- **SC-002**: 100% of tested invalid requests leave stored data unchanged.
- **SC-003**: No tested invalid input on a route in scope results in a server error.
- **SC-004**: Every request the app itself sends today still succeeds (create band, edit band, browse concerts, search festivals, save profile settings, ban a user, page through admin lists, use admin tools).

## Assumptions

- **Out of scope**: concert create, update and delete (tracked in #473); band versus festival create consistency (#205); cleaning up values already stored.
- Routes that already validate their input are left as they are, including venue search, band search, feedback, billing and AI search.
- Both prerequisites are met or separate: PR #472 is merged, and #473 is handled on its own.
- Festival search text uses the same length limit as band search (100 characters).
- No data model changes, no new third-party services, no visible screen changes. The only screen change is what the ban form sends.
