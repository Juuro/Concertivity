# Feature Specification: Distinct Page Addresses for Every Band Name

**Feature Branch**: `fix/475-band-slugs-non-latin`

**Created**: 2026-12-29

**Status**: Draft

**Input**: User description: "Band names without Latin characters get an empty slug #475" (GitHub issue #475, including its triage brief, which defines the scope)

## Clarifications

### Session 2026-12-29

- Q: If an older band already holds the page address a new, different band would normally get, should the new band be saved under a different address? → A: Yes. The new band gets its own unique address, and the older band keeps the one it has.

## Terms

- **Page address**: The part of a band's page URL that identifies the band (its "slug"), such as `guns-n-roses`. No two bands can have the same one.
- **Unmapped letter**: A letter that is lost when a page address is made from a name. This covers all letters of non-Latin scripts and Latin letters without a replacement, such as ő and ű. Letters with a replacement, such as ö and é, are not unmapped.

Today, unmapped letters are dropped:

| Names | Page address today |
| --- | --- |
| Ария, 日本語, !!! | empty |
| A東京, A北京 | `a` |
| Tőke, Tűke | `t-ke` |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add a band whatever script its name uses (Priority: P1)

A user adds a band such as Ария or 日本語 to a concert. The band is saved with a working page of its own, no matter which other bands exist.

**Why this priority**: Today only one band with an empty page address can exist. Every further one is refused, and the one that exists has no usable page.

**Independent Test**: Add Ария, 日本語 and !!! one after the other and open each band's page.

**Acceptance Scenarios**:

1. **Given** none of the three bands exists, **When** a user adds Ария, 日本語 and !!!, **Then** all three are saved with different, non-empty page addresses, and each page opens and shows the right band.
2. **Given** A東京 exists, **When** a user adds A北京, **Then** it is saved as a separate band. The same holds for Tőke and Tűke.
3. **Given** Ария exists, **When** a user adds "АРИЯ", **Then** no second band is saved and the existing one is offered.
4. **Given** a request that names its own page address, **When** the band is saved, **Then** it has exactly that address.

---

### User Story 2 - An import links the right band (Priority: P1)

A user imports a concert from the AI concert search. The concert is linked to the band that was named, never to another band whose name happens to lose the same letters.

**Why this priority**: A wrong link silently corrupts a user's concert history, and shared band pages show concerts of other bands.

**Independent Test**: With Ария stored, import a concert of 日本語, then import a second one, and check which bands the concerts are linked to.

**Acceptance Scenarios**:

1. **Given** Ария exists, **When** a concert of 日本語 is imported, **Then** 日本語 is created and linked, and Ария is unchanged.
2. **Given** 日本語 was created by an import, **When** another concert of 日本語 is imported, **Then** the same band is linked and no new one is created.
3. **Given** Guns N' Roses exists, **When** a concert of Guns N’ Roses is imported, **Then** the existing band is linked.
4. **Given** A東京 exists with the older page address `a`, **When** a concert of the band A is imported, **Then** A is created as a separate band with a different page address and linked, and A東京 keeps `a`.
5. **Given** A was created that way, **When** A is added or imported again, **Then** the same band is used and no new one is created.

---

### User Story 3 - Existing bands stay where they are (Priority: P2)

Bands that already have a page keep their address, so links and bookmarks keep working, and they are not duplicated by later additions. A band stored with an empty address gets a working page.

**Why this priority**: It prevents the fix from causing broken links and duplicates. It affects fewer bands than the first two stories.

**Independent Test**: Store Tőke with `t-ke` and one band with an empty address, apply the release, compare all addresses, then import Tőke and Tűke.

**Acceptance Scenarios**:

1. **Given** a stored band with an empty page address, **When** the release is applied, **Then** it has a unique, working address, and its name, details and concerts are unchanged.
2. **Given** stored bands with non-empty page addresses, **When** the release is applied, **Then** none of them changes.
3. **Given** Tőke is stored with `t-ke`, **When** Tőke is added or imported, **Then** the existing band is used.
4. **Given** Tőke is stored with `t-ke`, **When** Tűke is added or imported, **Then** a separate band is created.

---

### User Story 4 - The search marks only shows the user already has (Priority: P3)

The AI concert search marks shows that are already in the user's list. The mark appears only for the matching headliner.

**Why this priority**: A wrong mark is confusing and can keep a user from adding a show, but it does not damage stored data.

**Independent Test**: With an Ария concert in the user's list, search for shows of Ария and 日本語 on the same date.

**Acceptance Scenarios**:

1. **Given** the user has an Ария concert, **When** the results contain Ария and 日本語 on that date, **Then** only Ария is marked, and the mark leads to the user's concert.
2. **Given** the user has a Tőke concert and the band is stored with `t-ke`, **When** the results contain Tőke and Tűke on that date, **Then** only Tőke is marked.

### Edge Cases

- **Name of symbols only** (!!!): treated like a name in another script. Two different symbol-only names are two bands.
- **Very long name with unmapped letters**: the page address stays within the maximum length and still differs from that of similar names.
- **Name containing characters that a search could read as placeholders** ("Ари_", "100%"): matches only a band with literally that name.
- **Same name in composed and decomposed Unicode form** (ö as one character, or as o plus a combining mark): one band, with the page address that the composed form has today.
- **The usual page address is held by another band**, for example `a` by A東京, or `aria` chosen by hand for Ария: the new band is saved with a different, unique address. An address that the caller chose is never replaced; that request is refused as a conflict.
- **Name that differs from an existing band only in punctuation or spacing** (+44 and 44, AC/DC and AC DC): as today. An import uses the existing band. Adding by hand is refused as a conflict without offering the other band.
- **The same new name is added twice at the same moment**: at most one band is stored.
- **A symbol-only band has an ordinary address**, for example !!! with the chosen address `chk-chk-chk`: adding or importing "Chk Chk Chk" does not use it.
- **The older band was renamed by an admin**: it keeps its address and is found under its new name.

## Requirements *(mandatory)*

### Functional Requirements

**Page addresses**

- **FR-001**: Every newly saved band MUST have a non-empty, unique page address that opens its page.
- **FR-002**: A name that contains an unmapped letter, or that would give an empty address, MUST get an address derived from the full name, so that different names get different addresses.
- **FR-003**: The same name MUST always produce the same address, except where FR-009 requires a different one. Spellings that differ only in upper and lower case, surrounding spaces, Unicode composition or punctuation style (such as ' and ’) MUST produce the same address as each other.
- **FR-004**: All other names MUST keep the address they get today, including Tool, Motörhead, Beyoncé, AC/DC and both spellings of Guns N' Roses. The only exception is FR-009.
- **FR-005**: Generated addresses MUST stay within the existing maximum length and use only lowercase Latin letters, digits and single hyphens between them.
- **FR-006**: An address chosen by the caller MUST be kept unchanged.

**Recognising existing bands**

- **FR-007**: Adding a band, importing a concert and marking shows in the AI search MUST use one shared rule to decide whether a name belongs to an existing band.
- **FR-008**: An existing band whose stored address differs from the one its name would get now MUST be found by its name, with the tolerance of FR-003.
- **FR-009**: A name MUST NOT be matched to an existing band only because of a shared address if the name of that band contains unmapped letters or consists only of symbols, and is not the same name under FR-003. If such a band holds the address that the new name would get, the new band MUST be saved with a different, unique address, the older band MUST keep its address, and the new band MUST be found again when its name is added or imported later.
- **FR-010**: Adding a band by hand whose name already exists MUST be answered as a conflict that includes the existing band. Otherwise a conflict MUST NOT include a band.
- **FR-011**: Importing a name repeatedly MUST return the same band each time.

**Existing data**

- **FR-012**: The release MUST replace a stored empty address with a unique, working one and MUST change nothing else in stored bands. Applying it when no such band exists MUST succeed and change nothing.

### Key Entities

- **Band**: Shared by all users. Has a name and one unique page address. The address does not change when the band is renamed.
- **Concert**: Linked to its headliners. The AI search compares date and headliner to recognise a show the user already has.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After the release, 0 bands have an empty page address.
- **SC-002**: 100% of the bands that had a non-empty page address before the release have the same one afterwards.
- **SC-003**: Ария, 日本語, !!!, A東京, A北京, Tőke and Tűke can all be added in any order and result in 7 bands with 7 working pages.
- **SC-004**: Adding or importing each of those names a second time creates 0 further bands.
- **SC-005**: In the AI search, 0 shows are marked as already added because of another band from that list.
- **SC-006**: Automated tests cover the names in the brief, the spellings of FR-003, an older band with a differing address, an address held by another band, and a caller-chosen address. The data change has been run against a local database with and without an empty address.

## Assumptions

- **At most one stored band has an empty address**, because addresses are unique. Whether production has one was not checked; FR-012 covers both cases. It is checked after the release, because the old version can still store an empty address until the new one is live.
- **Generated addresses need not be readable.** A stable code in the address is acceptable for names with unmapped letters.
- **The repaired band's new address need not equal the one its name would get now**, because FR-008 finds it by name.
- **FR-009 goes slightly beyond the brief.** The brief keeps the usual address for ordinary names but also forbids matching a name to another band. Both cannot hold when an older band occupies the address. The maintainer decided during clarification that correct matching wins.
- **Letters that exist only with a separate combining mark**, such as n̈, do not count as unmapped. Such names keep the address they get today.
- **Bands whose name gives an ordinary address and that were renamed** can still be matched through their old address, as today.
- **Out of scope**:
  - changing how city page addresses are made
  - changing non-empty addresses of existing bands
  - separating names that differ only in punctuation or spacing
  - repairing earlier imports that were linked to the wrong band
  - converting other scripts into readable Latin addresses
- No new screens, texts, third-party services or personal data.
