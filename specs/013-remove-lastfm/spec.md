# Feature Specification: Remove Last.fm and Use Open Music Sources

**Feature Branch**: `013-remove-lastfm`

**Created**: 2026-12-26

**Status**: Draft

**Input**: User description: "#439" (GitHub issue #439, including its triage brief, which defines the scope)

## Clarifications

### Session 2026-12-26

- Q: Which source should automatic genres come from, given that MusicBrainz licenses genres and tags for non-commercial use only? → A: Wikidata, whose data is free for any use (CC0). This replaces the MusicBrainz genres and tags named in the triage brief.
- Q: How sure must the match by band name be before genres are saved? → A: The matched artist's name must equal the band's name, ignoring upper and lower case. Matching for images and websites stays as it is.
- Q: Which genres are saved when Wikidata lists more than 5? → A: Genres marked as preferred first, then the rest in the order listed; the first 5 are saved.
- Q: Should the missing-genres list keep showing bands that were already checked without finding genres? → A: Yes. It lists every band without genres, checked or not.

## Background

Last.fm now answers lookups only for paying accounts, so everything Concertivity built on it has stopped working: some band suggestions, part of the "did you mean" check, and the automatic genres, biography and Last.fm link on bands. This feature removes Last.fm completely and moves what is still useful to open sources that Concertivity already uses (MusicBrainz and Wikidata). Biographies are dropped.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add a band without Last.fm (Priority: P1)

A signed-in user adds a concert and types a band name. Suggestions and the "did you mean" check work from MusicBrainz alone, and no text on screen mentions Last.fm.

**Why this priority**: Adding concerts is the core flow. It must not wait for, or refer to, a service that no longer answers.

**Independent Test**: Search for a band that Concertivity does not know yet, pick a suggestion, then type a near-miss name and confirm the correction, all without any contact to Last.fm.

**Acceptance Scenarios**:

1. **Given** external suggestions are switched on, **When** a user searches for a band not yet in Concertivity, **Then** external suggestions come only from MusicBrainz and are labelled that way.
2. **Given** external suggestions are switched off, **When** a user searches for a band, **Then** results are the same as before this change.
3. **Given** a near-miss band name that MusicBrainz can match, **When** the name is checked, **Then** the user is offered the corrected name.
4. **Given** a name that matches exactly apart from upper and lower case, **When** the name is checked, **Then** no correction is offered.
5. **Given** a name that MusicBrainz does not know, **When** the name is checked, **Then** the warning mentions only MusicBrainz and the user can still create the band.

---

### User Story 2 - See genres on bands (Priority: P2)

A user opens a band page and sees the band's genres. New bands get genres automatically, and genres that a band already has are kept.

**Why this priority**: Genres are the only Last.fm data worth keeping, and no new band has received any since Last.fm closed its lookups.

**Independent Test**: Create a band that the genre source knows and confirm that genres appear; enrich a band that already has genres and confirm that they are unchanged.

**Acceptance Scenarios**:

1. **Given** a band without genres that the genre source knows, **When** the band is enriched, **Then** it gets at most 5 genres.
2. **Given** a band that has genres, **When** it is enriched by any route, **Then** its genres are unchanged.
3. **Given** a band without genres for which nothing is found, or whose lookup fails, **When** it is enriched, **Then** its genres stay empty and any image or website that was found is still saved.
4. **Given** a band with genres but no stored Last.fm link, **When** a user opens its page, **Then** the genres are shown. (Today they are hidden in this case.)
5. **Given** a band with a stored Last.fm link and biography, **When** a user opens its page, **Then** neither is shown.

---

### User Story 3 - Admins find bands without genres (Priority: P3)

An admin opens band management and sees a "Missing genres" list and count in place of "Missing Last.fm", and can start enrichment from there.

**Why this priority**: The old list describes data that can no longer be filled. The new one lets admins close real gaps.

**Independent Test**: As an admin, compare the list and count with a known set of bands, enrich one band, and confirm that it leaves the list once it has genres.

**Acceptance Scenarios**:

1. **Given** bands with and without genres, **When** an admin opens "Missing genres", **Then** exactly the bands without genres are listed and the count in the statistics matches.
2. **Given** a band in that list, **When** the admin enriches it and genres are found, **Then** the genres are saved and the band is no longer listed.
3. **Given** a band in that list for which no genres are found, **When** the admin enriches it and reloads the list, **Then** the band is still listed.
4. **Given** the old missing-Last.fm address, **When** anyone requests it, **Then** it returns no band data and answers that the request is not allowed (405).
5. **Given** a signed-in user who is not an admin, or a visitor, **When** they request the new list, **Then** access is refused as on the other admin lists.
6. **Given** a band with an image but no Last.fm link, **When** an admin opens its page, **Then** no retry prompt appears; it appears only when the image is missing.

---

### User Story 4 - The privacy policy names the real services (Priority: P3)

A visitor reads the privacy policy and finds the music services that Concertivity really contacts.

**Why this priority**: The policy must be accurate, and today it names a service that is going away and omits two that are in use.

**Independent Test**: Read the published policy and compare the named music services with those the application contacts.

**Acceptance Scenarios**:

1. **Given** the privacy policy, **When** a visitor reads the list of services, **Then** Last.fm is absent.
2. **Given** the same list, **When** a visitor looks for band data sources, **Then** MusicBrainz, Wikidata and Wikimedia Commons are named, with the statement that Concertivity's server contacts them with band identifiers only and no user data.

### Edge Cases

- **MusicBrainz is slow or down**: adding a concert and creating a band still work. Existing handling of unavailable suggestions is unchanged.
- **A browser tab opened before the release** sends a Last.fm link or biography when creating a band: the band is created and those two values are ignored.
- **Merging two bands**: genres are still carried over when the remaining band has none. A Last.fm link or biography on the removed band is not carried over and is lost with it.
- **More than 5 stored genres**: all stay stored; the band page shows the first 5, as today.
- **Two enrichments of one band at the same time**: genres that were saved first are not overwritten.
- **The best match has a different name** (a band "Muze" matched to "Muse"): no genres are saved. An image or website is still handled as today.
- **Two artists share the same name**: genres may come from the wrong one. This is accepted, as it is for images today.
- **The background image refresh on a band page** does not fill genres.
- **Leftover Last.fm settings** in a deployed environment have no effect and do not stop the application from starting.

## Requirements *(mandatory)*

### Functional Requirements

**Suggestions and name check**

- **FR-001**: The system MUST NOT contact Last.fm in any situation.
- **FR-002**: External band suggestions MUST come from MusicBrainz only and be identified as such.
- **FR-003**: The band-name check MUST use MusicBrainz only, offer a corrected name for a near miss, and offer none for a match that ignores upper and lower case and the style of punctuation marks (typed ' and - for typographic ’ and ‐).
- **FR-004**: Texts shown to users and admins MUST NOT mention Last.fm.

**Band data**

- **FR-005**: Enrichment MUST fill a band's genres only when it has none, with at most 5, and MUST NOT change or clear existing genres.
- **FR-006**: Genres MUST come from the band's Wikidata entry, using English genre names without duplicates. MusicBrainz genres and tags MUST NOT be fetched or stored. A band without a Wikidata entry, or whose entry lists no genres, MUST stay without genres.
- **FR-006a**: Genres MUST be saved only if the matched artist's name equals the band's name, ignoring upper and lower case and the style of punctuation marks. Images and websites MUST still use the best hit when no name is equal.
- **FR-006b**: When Wikidata lists more than 5 genres, those it marks as preferred MUST come first, then the others in the order listed, and only the first 5 MUST be saved. Genres it marks as outdated or wrong MUST be left out.
- **FR-007**: Image and website enrichment MUST behave as before, with two exceptions approved after the live checks: thumbnails that Wikimedia now serves from `thumb.wikimedia.org` MUST be displayed, and a MusicBrainz "busy" answer (503) MUST be retried once after a short wait before lookups are paused. A failed or empty genre lookup MUST NOT prevent them from being saved.
- **FR-007a**: Enrichment of a new band MUST run to completion even though the user's request has already been answered.
- **FR-008**: Band pages MUST show genres whenever a band has any, independent of any stored Last.fm link.
- **FR-009**: The system MUST NOT fetch, accept, store, return or show biographies or Last.fm links. If a caller still sends them, they MUST be ignored without refusing the request.
- **FR-010**: Last.fm links and biographies already stored MUST be left untouched and marked as deprecated.

**Admin**

- **FR-011**: The missing-Last.fm list and count MUST be replaced by a missing-genres list and count, covering every band without genres, whether or not it was already checked, with the same access rules and paging as the other admin band lists.
- **FR-012**: Enrichment started from the missing-genres list MUST include genres.
- **FR-013**: The retry prompt for admins on the band page MUST appear only when the image is missing.

**Privacy, settings and records**

- **FR-014**: The privacy policy MUST drop Last.fm and name MusicBrainz, Wikidata and Wikimedia Commons as described in User Story 4.
- **FR-015**: Last.fm settings, credentials, the on/off switch, the preparation script and the third-party package MUST be removed, along with their mentions in current documentation, agent instructions and the project constitution. Other on/off switches MUST keep their behaviour.
- **FR-016**: An architecture decision record MUST state that external music metadata comes from open sources only, why Last.fm was removed, that biographies are dropped as a result, and the licence terms that apply to the chosen sources.
- **FR-017**: Lookups MUST stay on the server, so that visitors' browsers contact no additional third party.
- **FR-018**: Statistics MUST refresh after concert changes exactly as before.
- **FR-019**: Automated tests MUST cover how genres are read, the rule that existing genres are kept, the single suggestion source, and allowed and refused access to the missing-genres list.

### Key Entities

- **Band**: Shared by all users. Has a name, image, website and genres. Its Last.fm link and biography remain stored but are deprecated and unused.
- **External band suggestion**: A band name offered from outside Concertivity, always from MusicBrainz.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The application makes zero requests to Last.fm.
- **SC-002**: A search for Last.fm finds nothing in the application, its settings, tests or current documentation, apart from the deprecated stored fields, the code and tests that keep them unused, historical records and the new decision record.
- **SC-003**: Of 20 well-known bands created without genres, at least 16 have between 1 and 5 genres after enrichment.
- **SC-004**: No band that has genres before enrichment has different genres after it.
- **SC-005**: The missing-genres count equals the number of bands without genres in every check.
- **SC-006**: Users can add a concert with a new band while MusicBrainz is unavailable.
- **SC-007**: Every music service that the application contacts for band data is named in the privacy policy, and none is named that it does not contact.

## Assumptions

- Historical records keep their mentions of Last.fm: the changelog, past reports, research and archived documents, earlier specifications, accepted decision records and past database changes.
- The admin tab and changed texts follow the Concertivity design system, reusing the existing tab, list and genre badge patterns. No new component is needed and untouched screens are not restyled.
- MusicBrainz's limit of one request per second continues to apply. Genres should add no MusicBrainz requests, because enrichment already finds the band's Wikidata entry for the image.
- Not every band has a Wikidata entry with genres, small acts in particular. These bands stay in the missing-genres list.
- MusicBrainz offers its lookup service free of charge for non-commercial use only. Concertivity already uses it for suggestions, name checks, images and websites, so whether a commercial plan is needed is a separate question for the owner and does not depend on this feature. It should be settled before paid plans are switched on.

### Out of Scope

- Deleting the stored Last.fm links and biographies.
- Enriching all existing bands again or purging their stored data.
- Biographies from Wikipedia (#460).
- Caching of empty external suggestions (#461).
- MusicBrainz, ListenBrainz or Deezer as genre sources.
