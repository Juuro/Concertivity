# Feature Specification: GEO Guide Pages, Metadata Fixes and Crawler Policy Record

**Feature Branch**: `010-geo-guide-pages`

**Created**: 2026-12-23

**Status**: Draft

**Input**: User description: "#466" (GitHub issue "GEO: guide pages, metadata fixes and crawler policy ADR", sub-issue of #282)

## Clarifications

### Session 2026-12-23

- Q: Which flag-controlled features are on in production (map, AI concert search)? → A: Both
- Q: Is the statistics widget on in production? → A: Yes

## User Scenarios & Testing *(mandatory)*

The main goal is that AI tools recommend Concertivity as a concert tracker. The secondary goal is that they cite it for broader concert questions. "Training bot" and "answer bot" are used as defined in `GLOSSARY.md`.

### User Story 1 - A visitor finds out how to track attended concerts (Priority: P1)

Someone asks a search engine or AI tool how to keep track of the concerts they have been to. They, or the tool on their behalf, reach a public guide that answers the question directly and then shows how Concertivity helps.

**Why this priority**: This question carries the clearest intent to sign up and serves the main goal. One guide with its discovery wiring is a usable first release.

**Independent Test**: Signed out, open the guide from the landing page or footer, read the answer, follow the link to sign up. Confirm the guide is listed in the sitemap and `llms.txt`.

**Acceptance Scenarios**:

1. **Given** a signed-out visitor, **When** they open the guide, **Then** they see the full content without a sign-in prompt, with a direct answer before any product pitch.
2. **Given** a signed-out visitor on the landing page, **When** they follow the guide link, **Then** they reach the guide.
3. **Given** a reader at the end of the guide, **When** they choose to try the product, **Then** they reach registration.
4. **Given** a search engine, training bot or answer bot, **When** it reads the crawling rules, **Then** the guide is not blocked and is discoverable through the sitemap and `llms.txt`.

---

### User Story 2 - A visitor gets answers to related concert questions (Priority: P2)

Three more guides answer: how to rebuild a concert history from memory, tickets and photos; how to see concert statistics (top bands, cities, years); and how to share a concert history.

**Why this priority**: Broadens the questions Concertivity can be cited for. Depends on the pattern from Story 1.

**Independent Test**: Each guide can be opened signed out, answers its own question, and appears in the sitemap and `llms.txt`.

**Acceptance Scenarios**:

1. **Given** any of the four guides, **When** it is opened, **Then** it has its own title, description, canonical address and link preview.
2. **Given** the guide on sharing, **When** a visitor reads it, **Then** it states that profiles are private by default, shared by link only when the user opts in, and not listed in search.
3. **Given** a guide, **When** a reader finishes it, **Then** they can reach the other guides.

---

### User Story 3 - Existing public pages are described correctly (Priority: P3)

Pricing and legal pages declare one canonical address each, the pricing questions are machine-readable, and a shared link to a page without its own picture shows a default preview image.

**Why this priority**: Small corrections that help all public pages but do not create new reasons to be cited.

**Independent Test**: Inspect the pricing and legal pages for canonical address, inspect pricing for question-and-answer structured data, and preview a shared link.

**Acceptance Scenarios**:

1. **Given** the pricing page or any legal page, **When** it is read by a machine, **Then** it names its own canonical address.
2. **Given** the pricing page, **When** its structured data is read, **Then** questions and answers match the visible ones exactly.
3. **Given** a page without its own image, **When** its link is shared, **Then** the default Concertivity preview image appears.
4. **Given** a public profile with an avatar, **When** its link is shared, **Then** the avatar is still used.

---

### User Story 4 - A maintainer understands the crawler policy (Priority: P3)

A maintainer who wonders why crawling rules differ for AI bots finds the decision and the two bot terms recorded in the repository.

**Why this priority**: Protects the policy from being undone by accident. No visitor impact.

**Independent Test**: The decision record and both glossary terms are present in the repository.

**Acceptance Scenarios**:

1. **Given** the repository, **When** the maintainer reads decision record 0005, **Then** it states what training bots and answer bots may and may not read, and why.

### Edge Cases

- A feature described in a guide (map, AI concert search) is later switched off in production: the guide text is updated in the same change or release.
- An address under `/guides/` that does not match a guide returns not found.
- A signed-in user opens a guide: the content is readable and no account data is shown in it.
- Subscriptions are switched off: guides and structured data promise nothing that cannot be bought, and pricing structured data still matches what is visible.
- A canonical address is built from a misconfigured site address: it falls back to the public domain, as other public pages do.
- A visitor whose browser prefers German sees the English guides.

## Requirements *(mandatory)*

### Functional Requirements

**Guides**

- **FR-001**: The system MUST offer four public English guides under `/guides/`: tracking attended concerts; rebuilding concert history from memory, tickets and photos; seeing concert statistics; sharing concert history.
- **FR-002**: Each guide MUST be readable in full without signing in.
- **FR-003**: Each guide MUST answer its question directly and usefully, including for someone who does not use Concertivity, before explaining how Concertivity helps.
- **FR-004**: Each guide MUST have its own title, description, self-referencing canonical address and link preview text.
- **FR-005**: Guides MUST claim only features live in production. The concert map, the AI "help me remember" concert search and the statistics widget are live and MAY be mentioned. Any other flag-controlled feature MUST NOT be mentioned unless the maintainer confirms it is on in production.
- **FR-006**: Every product claim in the guides MUST be listed for the maintainer to approve before release.
- **FR-007**: The guides MUST be linked from the landing page or a footer visible to signed-out visitors, MUST link to each other, and MUST offer a way to register.
- **FR-008**: All four guides MUST be listed in the sitemap and in `llms.txt`.
- **FR-009**: Crawling rules MUST let search engines, training bots and answer bots read the guides, and MUST keep existing restrictions on profiles and private areas unchanged.
- **FR-010**: Guide text MUST be stored in the repository and changed through review.

**Existing public pages**

- **FR-011**: The pricing page and each legal page (imprint, privacy, terms, right of withdrawal) MUST declare their own canonical address.
- **FR-012**: The pricing page MUST expose its visible questions and answers as `FAQPage` structured data drawn from the same source as the visible text.
- **FR-013**: Pages without their own preview image MUST use one static default Concertivity image when shared.

**Records**

- **FR-014**: The repository MUST contain decision record `0005` on AI crawler access, with the text given in #466.
- **FR-015**: `GLOSSARY.md` MUST define "Training bot" and "Answer bot".

**UI** (Concertivity design system)

- **FR-016**: Guides MUST use existing system patterns: the existing `Header` (`AppHeader` waits for the app-wide migration), `Button` for the registration call to action, `Card` for links between guides.
- **FR-017**: Guides MUST use the system type scale (one `title-1` per page, `title-2` sections, `body` text), 4-point spacing, `layout-content-max` reading width, and semantic colour tokens (`bg`, `text`, `text-secondary`, `accent-text` for links, `accent` for the primary button). Light values only: the web app has no dark theme yet, so dark mode waits for the app-wide design system migration.
- **FR-018**: Guide copy MUST follow the system voice: second person, sentence case, verb-first buttons, no emoji.
- **FR-019**: Guides MUST meet WCAG 2.2 AA, be keyboard operable, and work from phone width upward.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All four guides are reachable by a signed-out visitor within two clicks of the landing page.
- **SC-002**: All four guides appear in the sitemap and `llms.txt` and none is blocked for any crawler group.
- **SC-003**: A reader finds the answer to a guide's question in its first screen or first section.
- **SC-004**: 100% of product claims in the guides are approved by the maintainer and true in production.
- **SC-005**: Pricing and all four legal pages each name exactly one canonical address.
- **SC-006**: Within three months of release, the monthly check from #467 shows Concertivity mentioned in more answers than at baseline. This is an outcome to observe, not a release gate.

## Assumptions

- #463 is merged, so the sitemap, crawling rules, `llms.txt`, page metadata and site address handling exist.
- Guides are hand-written by an agent and approved by the maintainer in the pull request.
- "Legal pages" means imprint, privacy, terms and right of withdrawal.
- Guides are linked to each other and from a signed-out page; no separate guide index page is required.
- Guides add no data collection, cookies, identifiers or third-party services, so no consent or privacy policy change is needed.
- Untouched legacy screens are not restyled; where legacy styles conflict with the design system, the system wins for new UI.

## Dependencies

- #467 (monitoring) should record its baseline before the guides ship, so SC-006 can be compared.

## Out of Scope

- Competitor comparison pages
- Pages generated from band, city, year or user data
- German versions or internationalisation
- New analytics, crawler logging, cookies or consent changes
- Any change to profile visibility or `noindex` rules
