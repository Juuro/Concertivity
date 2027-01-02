# Feature Specification: Partial Profile Updates Keep Omitted Fields

**Feature Branch**: `018-partial-profile-update`

**Created**: 2027-01-02

**Status**: Draft

**Input**: User description: "#384" (GitHub issue #384, including its triage brief, which defines the scope)

## Background

A user's profile settings are saved with one request, `PUT /api/user/profile`. Every field in it is optional, but leaving one out does not always leave it alone. A request that contains only a new currency also deletes the username, switches the public profile off, and hides location and cost again. The caller gets a success answer and no hint of the other changes.

The settings page always sends every field, so its users are not affected today. Any other client, such as a future iOS app or a script, is.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Changing one setting leaves the others alone (Priority: P1)

A user with a username and a public profile changes only their currency through a client that sends only what changed. The currency is saved, and everything else stays as it was.

**Why this priority**: This is the actual harm: the user loses their username, and their public profile disappears without notice.

**Independent Test**: For a user whose saved settings all differ from the defaults, send each field alone and confirm that only this field changes.

**Acceptance Scenarios**:

1. **Given** a user with a username, a public profile, and location and cost shown, **When** a request contains only a currency, **Then** the currency is saved and all other fields are unchanged.
2. **Given** any saved settings, **When** a request contains only one on/off setting, with `true` or `false`, **Then** that value is saved and all other fields are unchanged.
3. **Given** a user with a username, **When** a request does not contain the username, **Then** the username is kept.
4. **Given** any saved settings, **When** a request is an empty object, **Then** it succeeds, returns the current profile and changes no profile field.

---

### User Story 2 - A username can still be removed on purpose (Priority: P1)

A user removes their username. Because leaving it out now means "keep it", an explicit empty value must still remove it.

**Why this priority**: Without this, the fix would take away the only way to remove a username.

**Independent Test**: For a user with a username, send an empty username and confirm that it is removed and nothing else changes. Repeat with `null`.

**Acceptance Scenarios**:

1. **Given** a user with a username, **When** a request contains only the username as `null` or as empty text, **Then** the username is removed and all other fields are unchanged.

---

### User Story 3 - The settings page works as before (Priority: P1)

A user saves their settings on the settings page. All values on the page are saved, and errors appear as before.

**Why this priority**: It is the only known client today and must not break.

**Independent Test**: Change every setting on the page, save, reload and confirm that all values are kept.

**Acceptance Scenarios**:

1. **Given** a user on the settings page, **When** they save, **Then** every value on the page is saved as shown, including settings that are switched off.
2. **Given** a user who enters a username that someone else uses, **When** they save, **Then** it is refused as taken and nothing is changed.

### Edge Cases

- The currency is `null` or empty text: it stays unchanged, as before. A user always has a currency.
- An on/off setting is `null`: the request is refused as invalid, as before. `null` does not count as left out.
- One field is valid and another is invalid: the whole request is refused and nothing is changed.
- The body is missing, unreadable or not an object: it is refused, as before. Only an actual empty object counts as "no changes".
- The user has a saved username longer than 50 characters: a request without a username succeeds and keeps it, and sending the same name again stays allowed.
- The username is removed while the profile is public: the public setting stays on, but the profile has no address and cannot be opened. This is already the case today.
- Two requests change different fields at the same time: both changes are kept.

## Requirements *(mandatory)*

### Functional Requirements

**Saving**

- **FR-001**: The system MUST change only the profile fields that the request contains. This applies to `username`, `isPublic`, `hideLocationPublic`, `hideCostPublic`, `includeUserIdInErrorReports` and `currency`.
- **FR-002**: A field that is left out MUST NOT be written at all, neither with a default nor with a previously read value.
- **FR-003**: `username` MUST be saved when it has a value, and removed when it is `null` or empty text.
- **FR-004**: Each on/off setting MUST be saved as sent, for both `true` and `false`.
- **FR-005**: `currency` MUST be saved when it has a value, and stay unchanged when it is `null` or empty text.
- **FR-006**: An empty object MUST be accepted with 200 and return the current profile without changing any of these fields.

**Unchanged behavior**

- **FR-007**: The request's address, its method (`PUT`) and the form of its answer MUST stay the same.
- **FR-008**: Invalid input MUST still be refused with 400 and a username taken by someone else with 409, without changing anything.
- **FR-009**: The limit of 50 characters for usernames, its exemption for a longer name that is already saved, and the allowed characters MUST stay the same.
- **FR-010**: The sign-in check, the ban check and the request limit MUST stay the same, and a request MUST only ever change the caller's own profile.
- **FR-011**: The profile of a new user MUST stay private by default.

**Documentation and existing tests**

- **FR-012**: The API input contract of spec 012 says that an absent profile field "keeps today's behavior". It MUST describe the new behavior instead.
- **FR-013**: The existing test "updates the caller only, private by default" expects the faulty resets. It MUST be corrected to expect that omitted fields are not written.

### Key Entities

- **User profile**: One per user. Holds the username (optional, unique), the currency, whether the profile is public, whether location and cost are hidden on it, and whether error reports include the user's ID.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A request with exactly one field changes 0 other profile fields, for each of the 6 fields.
- **SC-002**: 0 users lose their username or the visibility of their profile through a request that does not mention it.
- **SC-003**: 100% of saves from the settings page give the same result as before.
- **SC-004**: Automated tests cover each field sent alone, both values of every on/off setting, both ways to remove a username, an empty currency, the empty object, the full set of fields from the settings page, and the existing refusals (400, 409, and the 50-character limit with its exemption).

## Assumptions

- **The triage brief replaces parts of the issue text**: Input validation and the maximum username length already exist since spec 012.
- **This replaces a decision of spec 012**: That spec deliberately kept the old handling of absent fields.
- **No client relies on the resets**: The settings page is the only known client and always sends every field.
- **No repair of past data**: The settings page never caused the resets, and an intended change cannot be told apart from an unintended one.
- **Out of scope**:
  - a minimum username length, which the issue text suggests
  - changes to the 50-character limit or the allowed characters
  - a change of the method from `PUT` to `PATCH`
  - changes to the settings page
  - changes to the defaults for new users
- No new or changed stored information, no new third-party services, no new screens and no new texts. No design system components or tokens are affected.
