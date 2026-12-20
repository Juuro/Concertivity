# Feature Specification: Resilient Band Suggestions

**Feature Branch**: `004-band-suggest-resilience`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Don't cache failures. The external music-database lookup should signal an error on a temporary-unavailable (503) response, so a failed lookup is not stored as an empty result. A real zero-hit query would still be cached. Retry once: on a 503, wait about 1s (the response sends retry-after: 1) and try once more before giving up. Tell the user: return a flag so the dropdown can say 'Suggestions temporarily unavailable' instead of 'No bands found.'"

## Clarifications

### Session 2026-12-20

- Q: When only one external source fails (e.g. MusicBrainz down, Last.fm returns suggestions), should the dropdown still show the unavailability notice? → A: No. The notice appears only when every enabled external source failed and no external suggestions were returned. Failures are never remembered either way.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Failed lookups are not remembered as "no results" (Priority: P1)

A user types a band name while adding a concert. The external band-suggestion source is briefly unavailable (temporary-unavailable response). Today that failure is treated as "zero matches" and remembered for a couple of minutes, so the same query keeps showing nothing even after the source recovers. After this feature, a failed lookup is never remembered; the next identical query asks the source again.

**Why this priority**: This is the root bug. A transient outage silently poisons suggestions for every user typing the same query for the duration of the cache window.

**Independent Test**: Simulate one failed lookup for query "metallica", then a successful lookup for the same query immediately after. The second request must return real suggestions, not an empty list.

**Acceptance Scenarios**:

1. **Given** the external source answers "temporarily unavailable" for both attempts, **When** a user searches "metallica", **Then** no result for that query is remembered, and a later identical search queries the source again.
2. **Given** the external source answers successfully with zero matches for a nonsense query, **When** the same query is searched again within the cache window, **Then** the remembered empty result is reused without a new lookup.
3. **Given** a failed lookup earlier, **When** the source has recovered and the user searches the same query, **Then** suggestions appear normally.

---

### User Story 2 - One automatic retry on a temporary outage (Priority: P2)

When the external source answers "temporarily unavailable", the system waits about one second (honoring the source's own retry hint) and tries exactly once more before giving up, so brief hiccups are invisible to the user.

**Why this priority**: Recovers most momentary failures without user action; secondary to not poisoning the cache.

**Independent Test**: Simulate "unavailable" on the first attempt and success on the second; suggestions appear with no error shown. Simulate "unavailable" on both; the failure path (User Story 3) is taken.

**Acceptance Scenarios**:

1. **Given** the first attempt is "temporarily unavailable" and the second succeeds, **When** a user searches, **Then** suggestions are returned and no unavailability notice is shown.
2. **Given** both attempts are "temporarily unavailable", **When** a user searches, **Then** the system makes no third attempt for that request and reports the outage.
3. **Given** the source supplies a retry-after hint, **When** retrying, **Then** the wait follows the hint (about 1 second by default, bounded to a small maximum so the dropdown stays responsive).

---

### User Story 3 - Users are told when suggestions are unavailable (Priority: P2)

When external suggestions cannot be fetched, the band dropdown says "Suggestions temporarily unavailable" instead of "No bands found", so users do not conclude the band does not exist. Bands already in the app's own database still appear as usual.

**Why this priority**: Prevents misleading users and unnecessary duplicate/manual band creation.

**Independent Test**: Force the external source to fail; type a query. The dropdown shows the unavailability message (plus any local matches). Force a genuine zero-hit; the dropdown shows "No bands found."

**Acceptance Scenarios**:

1. **Given** external suggestions failed and no local bands match, **When** the dropdown renders, **Then** it shows "Suggestions temporarily unavailable" and not "No bands found."
2. **Given** every enabled external source failed but local bands match, **When** the dropdown renders, **Then** local bands are listed and a non-blocking unavailability notice is also shown.
   2b. **Given** one external source failed but another returned suggestions, **When** the dropdown renders, **Then** the suggestions are listed and no unavailability notice is shown.
3. **Given** external lookup succeeded with zero hits and no local matches, **When** the dropdown renders, **Then** it shows "No bands found."
4. **Given** the unavailability message is shown, **When** the user presses Enter on an unmatched term, **Then** the existing create-band behavior still works.
5. **Given** the notice appears, **When** a screen reader user is in the dropdown, **Then** the notice is announced.

---

### Edge Cases

- Network timeout or connection error (not a 503): treated as a failure too: not remembered, flagged as unavailable; no retry required.
- Other non-success responses from the source (e.g. 5xx other than 503, 4xx): not remembered; flagged as unavailable.
- Global cooldown after repeated rate limiting is active: the request short-circuits and is flagged as unavailable, not as zero results, and is not remembered.
- One source fails while another succeeds with results (either direction): the successful results are shown, no unavailability notice is shown, and nothing from the failed source is remembered. A partially failed outcome must not be stored as a combined entry that hides the failure.
- One source fails while the other succeeds with zero hits and there are no local matches: the notice is shown (no external suggestions were obtained), since "No bands found" would be misleading.
- Last.fm answers "artist not found" or "invalid resource" (error codes 6/7): treated as a genuine zero-hit (remembered, no unavailability notice), not as an outage.
- External suggestions disabled by feature flag: no unavailability notice (nothing was attempted).
- User keeps typing: a retry wait must not delay or block a newer query's results; stale responses are ignored as today.
- Concurrent identical queries during an outage must not multiply retries beyond one per request.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: A failed external suggestion lookup (temporary-unavailable response, timeout, network error, other non-success response, or active cooldown) MUST NOT be stored as a remembered result.
- **FR-002**: A successful lookup that returns zero matches MUST still be remembered for the existing cache window, and MUST be distinguishable from a failure.
- **FR-003**: On a temporary-unavailable response, the system MUST wait about 1 second (following the source's retry hint when present: 1 second by default, never less than 1 second or more than 2 seconds) and retry exactly once.
- **FR-004**: If the retry also fails, the system MUST stop and report failure for that request; no further attempts within it.
- **FR-005**: The band search response MUST carry an explicit indicator that external suggestions were unavailable for that request, separate from the list of results. The indicator is set only when every enabled external source failed, or when at least one failed and no external suggestions were returned.
- **FR-006**: When the indicator is set and there are no results, the dropdown MUST show "Suggestions temporarily unavailable" instead of "No bands found."
- **FR-007**: When the indicator is set and local results exist, the dropdown MUST show local results plus a non-blocking unavailability notice. When one source fails but another returns suggestions, the indicator MUST NOT be set.
- **FR-008**: The unavailability notice MUST be announced to assistive technology and MUST NOT break existing keyboard behavior (Arrow/Enter/Escape, Enter-to-create).
- **FR-009**: When external suggestions are disabled by feature flag, no unavailability indicator MUST be set.
- **FR-010**: Existing feature flag behavior (`ENABLE_MUSICBRAINZ`, `ENABLE_LASTFM`, `ENABLE_EXTERNAL_BAND_SUGGEST`) MUST be unchanged by this feature; in particular suggestions remain gated by `ENABLE_EXTERNAL_BAND_SUGGEST` (and `ENABLE_LASTFM` for Last.fm) as today.
- **FR-011**: Local-database band matches MUST remain available regardless of external failure.
- **FR-012**: *(Not applicable: the app has no localization layer; the notice is plain English like the existing dropdown copy.)*
- **FR-013**: Failure details MUST NOT expose internal errors or sensitive data to the client; only the boolean-style indicator is exposed.
- **FR-014**: Each external lookup failure MUST be observable to operators (structured log with source and outcome, no query text or personal data; error tracker report per project convention), distinguishable from a genuine zero-hit result.

### Key Entities

- **Band search response**: the set of matched bands (local and external suggestions) plus an "external suggestions unavailable" indicator for the request.
- **Remembered suggestion result**: a stored external lookup outcome, only ever created for successful lookups (including genuine zero-hit).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After a transient outage ends, 100% of identical queries return real suggestions on the next request (no stale empty results persisting for the cache window).
- **SC-002**: In simulated single-failure outages, 100% of searches still show suggestions with no visible error.
- **SC-003**: In simulated sustained outages, 100% of searches with no local match show "Suggestions temporarily unavailable" and 0% show "No bands found."
- **SC-004**: Genuine zero-hit queries still show "No bands found." and are served from memory on repeat within the cache window.
- **SC-005**: When the source answers "temporarily unavailable", the retry adds at most about 2 seconds (one capped wait) before the user sees the outcome. Timeouts are not retried and are bounded by the existing request timeout.

## Assumptions

- "Cache window" is the existing short-lived suggestion memory (about 2 minutes); its length is unchanged.
- The retry applies to the MusicBrainz source, which is the one that signals a temporary-unavailable response; Last.fm failure handling follows the same "don't remember failures" rule and counts toward the unavailable indicator per FR-005, but needs no 1s retry.
- The retry wait is capped (assumed ≤ 2 seconds) so the dropdown stays responsive.
- The existing global rate-limit cooldown behavior is kept; it now surfaces as "unavailable" rather than empty.
- Other callers of the artist lookup that already throw on 503 (website/image enrichment) are out of scope.
- The unavailability indicator is returned only for the band-search dropdown; the festival and AI-search flows are out of scope.
- No new personal data, cookies, or third-party services are introduced.
