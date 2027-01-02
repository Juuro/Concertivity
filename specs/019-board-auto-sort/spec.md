# Feature Specification: Project Board Sorts Itself by Priority and Topic

**Feature Branch**: `019-board-auto-sort`

**Created**: 2027-01-02

**Status**: Draft

**Input**: User description: "Let GitHub sort the board. Give each issue two new fields, Priority and Topic, then sort the Board view by Priority first and Topic second. Every column then stays in order, including when a card is added or moved, and no script has to push cards around." (with the priority scale, the topic idea, automatic judging by Claude, the `priority-locked` override, the security limits and the known limits listed in the same description)

## Background

The Backlog and Todo columns of the Concertivity Project were sorted once by hand. Nothing keeps them sorted: a new issue lands at an arbitrary place, and a changed or moved issue stays where it happens to be. No issue carries a priority today, so the order exists only as card positions.

The maintainer wants the most urgent issue at the top at all times, with security first. Issues on the same topic should follow each other, but never ahead of something more urgent.

## Clarifications

### Session 2027-01-02

- Q: Should Claude automatically judge an issue that a stranger opens or edits, before the maintainer has looked at it? → A: No. Only when a trusted person adds or changes a label on it. Issues by trusted people and the repository's own automation are judged immediately.
- Q: Does the maintainer want to check the proposed values of all open issues before they are written for the first time? → A: Yes. The full list is shown first, sorted as on the board, and written only after the maintainer's OK.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every column is always in order (Priority: P1)

The maintainer opens the board and works from the top of a column. The most urgent issues come first. Among equally urgent issues, those on the same topic follow each other. Moving a card to another column puts it in the right place there.

**Why this priority**: This is the goal. With values on all open issues it is already useful, even if new issues still had to be given values by hand.

**Independent Test**: Give all open issues a Priority and a Topic, sort the board, then move a card between two columns and confirm that it lands in the right place in both directions.

**Acceptance Scenarios**:

1. **Given** all open issues have both values, **When** the maintainer opens the board, **Then** every column is ordered by Priority from P0 to P3, and within one Priority by Topic.
2. **Given** a P1 issue in Backlog, **When** it is moved to Todo, **Then** it appears there below all P0 and above all P2 issues, without any further action.
3. **Given** a P2 issue and a P1 issue, **When** the P2 issue has the same Topic as the issue at the top, **Then** it still appears below the P1 issue.
4. **Given** an issue on the board, **When** the maintainer changes its Priority or Topic, **Then** it moves to the matching place.

---

### User Story 2 - New and changed issues are judged automatically (Priority: P1)

A trusted person opens an issue, edits it or changes its labels. Without any further action by the maintainer, the issue gets one Priority and one Topic that fit its content, and so takes its place on the board.

**Why this priority**: Without this, the order decays again with every new issue.

**Independent Test**: Open an issue that describes a data leak and one that describes a nice-to-have idea. Confirm that both get fitting values and that the first appears above the second.

**Acceptance Scenarios**:

1. **Given** a new issue that describes a security hole, **When** it is opened, **Then** it gets P0 and a fitting Topic and appears with the other P0 issues.
2. **Given** an issue with values, **When** it is edited so that its urgency clearly changes, **Then** its Priority is updated.
3. **Given** an issue with values that still fit, **When** it is edited or relabelled, **Then** its values stay the same.
4. **Given** a new issue that is not on the board yet, **When** it is judged, **Then** it is added to the board, in Todo if it has a ready label and in Backlog otherwise.

---

### User Story 3 - The maintainer has the last word (Priority: P2)

The maintainer disagrees with a value, sets another one and adds the label `priority-locked`. From then on, the automation leaves both values of this issue alone.

**Why this priority**: The automation will be wrong sometimes, and a correction must last. The board is useful without it, though.

**Independent Test**: Lock an issue, set unusual values, edit its text and labels, and confirm that the values stay.

**Acceptance Scenarios**:

1. **Given** an issue with `priority-locked`, **When** it is edited or relabelled, **Then** neither value changes.
2. **Given** an issue with `priority-locked`, **When** the label is removed, **Then** the issue is judged again.

---

### User Story 4 - Strangers cannot misuse the automation (Priority: P1)

The repository is public, so anyone can open an issue and write instructions for Claude into it. The worst they can achieve is a wrong Priority or Topic on an issue.

**Why this priority**: The automation works with access to the maintainer's project. It must not ship without this protection.

**Independent Test**: Open issues that tell Claude to reveal secrets, change other issues or answer with a made-up value. Confirm that nothing happens beyond a value from the fixed lists on that same issue.

**Acceptance Scenarios**:

1. **Given** an issue whose text tells Claude to do something else, **When** it is judged, **Then** at most its own Priority and Topic change, to values from the fixed lists.
2. **Given** an answer that is not in the fixed lists, **When** it is checked, **Then** it is rejected and nothing is changed.
3. **Given** an issue opened by a stranger, **When** the stranger opens or edits it, **Then** it is not judged and waits in Backlog without values.
4. **Given** an issue opened by a stranger, **When** a trusted person adds a label to it, **Then** it is judged like any other issue.
5. **Given** an issue created from in-app user feedback, **When** it is opened, edited or relabelled, **Then** none of its content is sent to Claude and its values stay as they are.

### Edge Cases

- **Judging fails** (Claude is unavailable, the quota is used up, or the answer is invalid): existing values stay, and the failed run is visible to the maintainer.
- **An issue is created by the repository's own automation**, such as the monthly GEO check: GitHub does not announce such issues to other automations. They still have to get values (FR-012).
- **Several changes in quick succession**: the values that count are those for the latest state of the issue.
- **The label is added while an issue is being judged**: the lock wins, and the values are not changed.
- **A locked issue has an empty value**: it stays empty, because the automation leaves locked issues alone.
- **A stranger edits their issue after it was judged**: the values stay until a trusted person changes a label or edits the issue.
- **A value is changed by hand without the lock**: it counts until the next judgement, which may replace it.
- **The issue has an empty or very long text**: it is judged by its title and labels, or by a shortened text.
- **No Topic fits**: the issue gets the Topic "Other".
- **The issue is closed, or it is a pull request**: it is not judged.
- **Cards from other repositories** on the same board: they are never changed.
- **An issue is created from in-app user feedback**: it is not judged, and nothing from it is sent to Claude. The maintainer sets its values by hand, and until then it has none.

## Requirements *(mandatory)*

### Functional Requirements

**Fields and order**

- **FR-001**: The board MUST have a Priority field with exactly these values, in this order:

  | Value | Meaning |
  |---|---|
  | P0 | Security hole, privacy leak, data loss |
  | P1 | Wrong money or data, launch or legal blocker, security hardening |
  | P2 | Normal bugs, planned features |
  | P3 | Ideas, nice-to-have |

- **FR-002**: The board MUST have a Topic field with exactly these values, in this order: Security, Legal and privacy, Billing, Account, Admin, Concerts, Bands, Maps and venues, Statistics, Sharing and social, Design system, iOS, Launch and marketing, Maintenance, Other.
- **FR-003**: Every column of the board view MUST be ordered by Priority first and Topic second, using the board's own sorting. No automation may set card positions.

**Judging**

- **FR-004**: An open issue MUST be judged when it is opened, reopened, edited or relabelled, if a trusted person or the repository's own automation caused this event. It MUST NOT be judged if it is locked (FR-009) or comes from in-app user feedback (FR-018).
- **FR-021**: An event caused by a stranger MUST NOT lead to a judgement. A stranger's issue may be judged, also by the catch-up in FR-012, only after a trusted person has added or changed a label on it.
- **FR-005**: Each judgement MUST result in exactly one Priority and one Topic.
- **FR-006**: The judgement MUST take the issue's title, text, labels and current values into account. Current values MUST be kept unless they clearly no longer fit.
- **FR-007**: An open issue that is not on the board MUST be added to it, in Todo if it has a ready label and in Backlog otherwise. The column of an issue that is already on the board MUST NOT be changed by this feature.
- **FR-008**: Only the Priority and Topic of the judged issue MUST be changed. Its text, labels and comments MUST stay untouched.

**Override**

- **FR-009**: The label `priority-locked` MUST exist. Neither value of an issue that has it may be changed by the automation, and the label MUST be checked again right before values are saved.
- **FR-010**: Removing the label MUST lead to a new judgement.

**Reliability**

- **FR-011**: If a judgement fails, existing values MUST stay, and the failure MUST be visible to the maintainer and repeatable.
- **FR-012**: An open issue that may be judged (FR-004) and has no values because its event was missed or its judgement failed MUST get them within 24 hours without action by the maintainer.

**Security and privacy**

- **FR-013**: All issue content MUST be treated as untrusted data, never as instructions.
- **FR-014**: While judging, Claude MUST have no tools, no access to the project and no credentials beyond those needed to run Claude itself.
- **FR-015**: Values MUST be saved in a separate step that accepts only values from the fixed lists and applies them only to the judged issue.
- **FR-016**: Access to the project MUST be available only to the steps that read or change the board, and MUST NOT appear in logs.
- **FR-017**: The amount of text per judgement and the duration of a run MUST be limited.
- **FR-018**: Issues created from in-app user feedback MUST NOT be judged, and none of their content, including title and labels, may be sent to Claude. They MUST be recognised before anything is sent. This also applies when they are edited or relabelled, and to the catch-up in FR-012. They are still added to the board (FR-007).

**First fill**

- **FR-019**: All open issues MUST get both values once, based on the current order of the board and the definitions above. Open issues missing from the board MUST be added first. Issues from in-app user feedback get their values from the maintainer.
- **FR-022**: Before the first fill is written, the maintainer MUST see the proposed values of all open issues, sorted as they would appear on the board, and be able to correct them. Nothing may be written before the maintainer's OK.

**Documentation**

- **FR-020**: The repository's triage documentation MUST describe both fields, their values, the `priority-locked` label and how to correct a value.

### Key Entities

- **Trusted person**: The maintainer, or a collaborator with write access to the repository. Everyone else is a stranger.
- **Issue card**: An issue on the board. Has a column (status), one Priority and one Topic.
- **Priority**: How urgent an issue is, one of four fixed values. Decides the order.
- **Topic**: What an issue is about, one of a fixed list. Groups issues of the same Priority.
- **Lock**: The label `priority-locked`. Marks the values of an issue as decided by the maintainer.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After the first fill, which the maintainer has approved, 100% of open issues that do not come from in-app user feedback have a Priority and a Topic, and no column shows a less urgent issue above a more urgent one.
- **SC-002**: At least 95% of new or changed issues that may be judged are in their right place within 5 minutes, and all of them within 24 hours.
- **SC-003**: The maintainer spends 0 minutes on moving cards up or down.
- **SC-004**: The maintainer corrects the Priority of at most 1 in 10 newly judged issues during the first month.
- **SC-005**: 0 values of locked issues are changed by the automation.
- **SC-006**: In tests with at least 5 manipulative issue texts, 0 lead to anything other than a listed value on the same issue.
- **SC-007**: 0 issues from in-app user feedback are sent to Claude by this automation.

## Assumptions

- **Only the maintainer manages the board**: There are no other people whose manual order would be lost.
- **Strangers cannot set labels**: A label from a trusted person is therefore a reliable go-ahead. So far, no stranger has opened an issue, so the extra step is rare.
- **Feedback issues are left out for privacy**: Their text comes from app users, and the privacy policy does not name Anthropic as a recipient. Leaving them out means that this feature needs no change to the policy. The maintainer decided this on 2027-01-02.
- **The Topic list is a proposal**: It was derived from the open issues and can still be changed when the maintainer checks the first fill (FR-022). Its order decides which Topic comes first within a Priority.
- **The maintainer may have to switch on the sorting by hand**: It is not confirmed that this can be automated. It is a one-time step.
- **Existing access is reused**: The project access of the "ready to Todo" automation and the existing Claude access are enough. That automation keeps working unchanged.
- **Accepted limits**:
  - Cards cannot be dragged up or down within a column any more. Dragging between columns still works.
  - The order within the same Priority and Topic is not controlled. This affects, for example, the more than 20 design system issues. If one issue must come first, it needs a higher Priority.
  - Each issue is judged on its own. The automation does not work out which issues block each other.
  - New and edited issues take a moment to reach their place.
- **Out of scope**:
  - changes to the columns or their meaning
  - sorting any other view or project
  - closing, merging or rewriting issues
  - changes to the app itself
- No design system components or tokens are affected.
