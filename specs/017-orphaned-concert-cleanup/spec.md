# Feature Specification: Remove Concerts Without Attendees After Account Deletion

**Feature Branch**: `017-orphaned-concert-cleanup`

**Created**: 2027-01-02

**Status**: Draft

**Input**: User description: "#391" (GitHub issue #391, including its triage brief, which defines the scope)

## Background

Concerts are shared: several users can attend the same one. When a user removes a single concert and nobody else attends it, the concert is deleted. When a user deletes their whole account, this does not happen. Their attendance is removed, but concerts that only they attended stay behind with date, venue, location and lineup. Older ones may also still hold the ticket price the user paid.

Nobody can open these leftover concerts any more, but they still have effects:

- A new user who logs the same concert is linked to the leftover one and sees its venue text.
- They count towards the totals on the landing page and in the admin area, and can appear in the admin list of concerts with a missing city.
- The privacy policy says that concert data is kept only as long as it is associated with an account or until deletion.

## Clarifications

### Session 2027-01-02

- Q: When a user deletes their account, should the system also delete old concerts that have no attendees and name that user only in the deprecated owner field? → A: Yes, delete them together with the account.
- Q: When a deleted user is named as deprecated owner of a concert that other people still attend, should account deletion also clear the old ticket price stored on that concert? → A: Yes, clear it.
- Q: When the last two attendees of a concert delete their accounts at the same moment, must the system guarantee that the concert is deleted too? → A: No, accept it; the script removes such a concert when it is run again.
- Q: Should account deletion keep a concert that only the deleted user attends, but that names a different user as deprecated owner? (Raised by the code review.) → A: Yes, keep it, because it may be that user's unmigrated data.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Deleting an account removes the concerts only that user attended (Priority: P1)

A user deletes their account. Concerts that nobody else attends are deleted with it. Concerts that others attend stay as they are.

**Why this priority**: This is the privacy gap itself. Every account deletion adds more leftover data until it is closed.

**Independent Test**: Delete an account that has one concert of its own and one shared with another user. Confirm that the first is gone and that the other user still sees the second unchanged.

**Acceptance Scenarios**:

1. **Given** a user who is the only attendee of a concert, **When** they delete their account, **Then** the concert and its lineup entries no longer exist.
2. **Given** a concert attended by the user and by someone else, **When** the user deletes their account, **Then** the concert still exists, and the other person's attendance, cost, notes and support acts are unchanged.
3. **Given** a concert without attendees that names the user in the deprecated owner field, **When** they delete their account, **Then** the concert and its lineup entries no longer exist.
4. **Given** a leftover concert that the user never attended and that does not name them as deprecated owner, **When** the user deletes their account, **Then** that concert is not touched.
5. **Given** a concert that others attend and that names the user as deprecated owner, **When** the user deletes their account, **Then** the concert stays without the deprecated owner and the old ticket price, and the others' own costs are unchanged.
6. **Given** a user without any concerts, **When** they delete their account, **Then** the deletion succeeds as before.
7. **Given** a successful deletion, **When** totals and statistics are next refreshed, **Then** they no longer include the deleted concerts.

---

### User Story 2 - A failed deletion leaves nothing half done (Priority: P1)

Something goes wrong while an account is being deleted. The user still has their account and all their concerts, is told that the deletion failed, and can try again.

**Why this priority**: The new step must not create a state in which the account is gone but its data stays, or the other way round.

**Independent Test**: Make the concert cleanup fail and confirm that the account, attendance and concerts are all still there. Repeat with a subscription that cannot be cancelled.

**Acceptance Scenarios**:

1. **Given** the concert cleanup fails, **When** a user deletes their account, **Then** neither the account nor any attendance or concert is deleted, and the request fails with a server error (500).
2. **Given** the payment provider refuses to cancel the subscription, **When** a user deletes their account, **Then** they get the existing message about the subscription (502), and neither the account nor any concert is deleted.
3. **Given** a deletion that failed, **When** the user tries again and nothing fails, **Then** the account and the concerts only they attended are deleted.

---

### User Story 3 - The maintainer can remove leftovers from past deletions (Priority: P2)

The maintainer runs a one-off script. By default it only reports how many leftover concerts it would delete. After checking the numbers, the maintainer runs it again with an explicit flag to delete them.

**Why this priority**: It clears existing data, but it only makes sense once no new leftovers are created.

**Independent Test**: On a test database with leftover, attended and possibly unmigrated concerts, run the script without the flag, with it, and with it again. Compare the data after each run.

**Acceptance Scenarios**:

1. **Given** leftover concerts, **When** the script runs without the flag, **Then** nothing changes and it prints how many concerts it would delete.
2. **Given** leftover concerts, **When** the script runs with the flag, **Then** only concerts without attendees are deleted and it prints how many.
3. **Given** the script has run with the flag, **When** it runs again, **Then** it finds no concerts to delete.
4. **Given** a concert without attendees that still names an owner in the old, deprecated owner field, **When** the script runs with or without the flag, **Then** the concert is kept and reported separately, because it may be unmigrated data of an existing user.

---

### User Story 4 - Users are told correctly what is deleted (Priority: P2)

Before deleting their account, a user reads on the settings page what happens to their concerts. The text matches what the system does.

**Why this priority**: The settings page currently says that concerts the user created "will remain in the database". That becomes wrong with this change.

**Independent Test**: Read the account deletion section and its confirmation dialog and compare them with the result of User Story 1.

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** they read the account deletion section, **Then** it says that concerts only they attended are deleted, and that concerts others attend, bands and festivals remain.
2. **Given** a signed-in user, **When** they open the confirmation dialog, **Then** its list of removed data includes concerts only they attended.

### Edge Cases

- Another user's attendance is saved before the cleanup decides about a concert: the concert stays.
- Another user logs the same concert in the instant it is being deleted: their new attendance can be deleted with it, or saving it can fail. This is accepted, because it is very rare. Removing a single concert has the same gap.
- The last two attendees delete their accounts at the same moment: the concert may be left over, because each deletion still sees the other attendee. This is accepted, because it is very rare and the concert has no link to a person any more. The script removes it when it is run again.
- A concert the user attended names a different user in the deprecated owner field and has no attendees left: it is kept with its old ticket price, because it may be unmigrated data of that user. The script reports it, but does not delete it.
- A concert that the user attended and others still attend names a different user as deprecated owner: its old ticket price stays, because it is not the deleted user's.
- A concert gains an attendee between the script's report and its deletion run: it is kept.
- The payment data was erased, but the following deletion fails: the account stays and the user can retry, as before. The payment step is not undone.
- The sign-out after a successful deletion fails: the deletion still counts as successful, as before.

## Requirements *(mandatory)*

### Functional Requirements

**Account deletion**

- **FR-001**: When an account is deleted, the system MUST also delete every concert that has no attendees afterwards and that the user attended or that names the user as deprecated owner, including its lineup entries. A concert that names a different user as deprecated owner MUST be kept.
- **FR-002**: Concerts with at least one other attendee MUST remain, apart from an attendance added in the instant of deletion as described under Edge Cases. The references to the deleted user as creator, last editor or deprecated owner are cleared, as before. If the concert names the deleted user as deprecated owner, its old ticket price MUST be cleared as well. Nothing else about the concert changes.
- **FR-003**: The cleanup during account deletion MUST NOT touch concerts that the deleted user neither attended nor is named in as deprecated owner.
- **FR-004**: Whether a concert has no attendees MUST be decided as part of deleting it, not by a separate check beforehand.
- **FR-005**: Deleting the account, cleaning up its concerts and clearing old ticket prices MUST succeed or fail together. On failure, nothing is deleted or cleared, and the request MUST answer with the existing server error (500).
- **FR-006**: The erasure of payment data MUST still run first and separately. If the subscription cannot be cancelled, the request MUST answer with the existing message (502), and neither the account nor any concert is deleted.
- **FR-007**: After a successful deletion, the system MUST refresh the stored concert totals and statistics in the same way as after any other concert change. It MUST NOT do so after a failed one.
- **FR-008**: Who may delete an account, the request limit, the success answer and the sign-out MUST stay the same.

**Cleanup of past leftovers**

- **FR-009**: The project MUST provide a script that finds all concerts that have no attendees and no deprecated owner.
- **FR-010**: Without an explicit flag, the script MUST NOT change any data and MUST print how many concerts it would delete.
- **FR-011**: With the flag, the script MUST delete only the concerts described in FR-009, MUST apply these conditions again at the moment of deletion, and MUST print how many it deleted.
- **FR-012**: The script MUST NOT delete concerts without attendees whose deprecated owner is still set. It MUST report their number separately in both modes.
- **FR-013**: The script MUST be safe to run repeatedly, and after an interrupted run.
- **FR-014**: The script's output MUST NOT contain personal data such as names, email addresses or ticket prices.

**Texts**

- **FR-015**: The account deletion section and its confirmation dialog MUST state that concerts only the user attended are deleted. The section MUST state that concerts others attend, bands and festivals remain. The wording MUST fit past and upcoming concerts.

### Key Entities

- **Concert**: Shared by all its attendees. Has a date, venue, location and lineup. Old records may also name a deprecated owner and ticket price.
- **Attendance**: Connects one user to one concert and holds that user's cost, notes and support acts. Removed with the account.
- **Leftover concert**: A concert without any attendance.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After an account deletion, 0 concerts without attendees remain that this user attended or is named in as deprecated owner, apart from concerts that name a different deprecated owner and the simultaneous deletion described under Edge Cases. 0 remaining concerts keep an old ticket price of the deleted user.
- **SC-002**: Account deletions change or remove 0 attendances of other users, apart from one added in the instant of deletion as described under Edge Cases.
- **SC-003**: 100% of failed account deletions leave the account, its attendances and its concerts in place.
- **SC-004**: A run of the script without the flag changes 0 records. After a run with the flag, the next run reports 0 concerts to delete.
- **SC-005**: The script deletes 0 concerts that have an attendee or a deprecated owner.
- **SC-006**: Automated tests cover the sole attendee, the shared concert, the cleared old ticket price, a concert without attendees that names the user as deprecated owner, a concert that names a different deprecated owner, a leftover concert unrelated to the user, the failed cleanup, the refused cancellation, the refresh of totals, and both modes of the script.

## Assumptions

- **The triage brief replaces one point of the issue text**: Leftover concerts can no longer be read through the concert requests (fixed in #451 and #472).
- **Deprecated owners widen the brief**: The brief limits the cleanup to concerts the user attended. Unmigrated concerts of the deleted user are included as well, because they can hold the ticket price the user paid. For the same reason, that price is cleared on concerts that stay. The deprecated fields are used only to erase this old data and to keep other users' unmigrated concerts.
- **The settings text is an addition to the brief**: The brief does not mention it, but the current text would be wrong after this change. The privacy policy already matches the new behavior and stays as it is.
- **Order of release**: The account deletion change goes live before the maintainer runs the script with the flag. Otherwise new leftovers could follow.
- **Design system**: Only existing text and list entries on the settings page change. They keep their current look, follow the system's voice and copy rules, and need no new components or tokens.
- **Out of scope**:
  - deleting bands or festivals that no concert uses any more, because they are shared catalogue data
  - the admin endpoint for removing users (#488)
  - how a new concert is matched to an existing one
  - removing the deprecated owner and ticket price fields
  - migrating concerts that still have a deprecated owner
  - running the script against production
- No new stored information and no new third-party services.
