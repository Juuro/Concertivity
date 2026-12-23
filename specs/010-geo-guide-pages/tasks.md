# Tasks: GEO Guide Pages, Metadata Fixes and Crawler Policy Record

**Input**: `specs/010-geo-guide-pages/` (plan, spec, research, data-model, contracts, quickstart)

**Tests**: Included. Constitution VII requires Vitest tests for new behaviour. Write each test first and see it fail.

**Rules for every task**: absolute `@/*` imports for `src/`; SCSS modules only, no inline styles or `!important`; `yarn` only; read the matching page in `node_modules/next/dist/docs/` before using a Next.js API; coverage threshold is 80% per file.

## Phase 1: Setup

- [X] T001 Add to `src/styles/variables.scss` the light-theme design tokens the guides use and that are missing: `$color-bg` #fcfaf7, `$color-surface` #ffffff, `$color-border` #dfdedb, `$color-text` #1f1e1c, `$color-text-secondary` #656361, `$color-accent` #de0054, `$color-accent-hover` #bb0042, `$color-accent-text` #de0054, `$color-focus-ring` #de0054, `$space-1` 4px, `$space-2` 8px, `$space-3` 12px, `$space-4` 16px, `$space-6` 24px, `$space-8` 32px, `$space-12` 48px, `$radius-md` 12px, `$radius-lg` 20px, `$layout-content-max` 880px. Reuse existing variables where the value matches; do not change existing values. Write sizes in rem.

## Phase 2: Foundational

- [X] T002 Create `src/content/guides.ts` exporting a `Guide` type, a `GUIDES` array (empty for now) and `getGuide(slug)` returning `Guide | undefined`. Fields: `slug` ("Unique; lowercase with hyphens"), `title` ("Unique"), `description` ("Search and preview text. Unique; about 160 characters at most"), `answer` ("Non-empty; useful without Concertivity"), `steps` (headings and paragraphs; "At least one; works without Concertivity"), `product` ("Only features live in production").

**Checkpoint**: the content shape exists.

## Phase 3: User Story 1 - Track attended concerts (P1, MVP)

**Goal**: One public guide, reachable from the landing page and known to crawlers.

**Independent test**: Signed out, open `/`, follow the link, read the answer, choose the register button; the guide is in `/sitemap.xml` and `/llms.txt`.

### Tests

- [X] T003 [P] [US1] Create `src/content/__tests__/guides.test.ts`: unique slugs, titles and descriptions; slug matches `^[a-z0-9]+(-[a-z0-9]+)*$`; description at most 160 characters; `answer`, `steps`, `product` non-empty; `getGuide` returns the guide for `track-concerts` and `undefined` for `nope`.
- [X] T004 [P] [US1] Create `app/guides/[slug]/page.test.tsx` per `contracts/public-pages.md`: known slug renders one `h1`, the answer before the product section, and a link to `/register`; unknown slug calls `notFound()`; `generateMetadata` returns title, description, canonical `{siteUrl}/guides/{slug}` and Open Graph with `baseOpenGraph` fields.
- [X] T005 [P] [US1] Extend `app/sitemap.test.ts` (every `GUIDES` slug is listed) and `app/robots.test.ts` (no `disallow` entry in either rule group is a prefix of `/guides/{slug}`); create `app/llms.test.ts` that reads `public/llms.txt` and expects a link for every `GUIDES` slug. Because `GUIDES` is still empty, the sitemap and `llms.txt` tests also assert the literal `/guides/track-concerts`, so they fail first. The robots test is a regression guard and passes from the start.
- [X] T006 [P] [US1] Create `src/components/landing/LandingGuides.test.tsx`: the section has an `h2` "Guides" and one link to `/guides/{slug}` for each entry of `GUIDES`, including `/guides/track-concerts`.

### Implementation

- [X] T007 [US1] Add the guide `track-concerts` ("How to track concerts you have attended") to `src/content/guides.ts`. Direct answer first, then steps that work with a notebook or spreadsheet, then how Concertivity helps. Verify each product claim in the code (`research.md` §7). Second person, sentence case, no emoji.
- [X] T008 [US1] Create `app/guides/[slug]/page.tsx`: server component inside `@/components/layout-client`; `generateMetadata` as in T004; `notFound()` for unknown slug. Order: `h1`, answer, step sections (`h2`), product section (`h2`), register link "Start free" to `/register`, cards linking to the other guides (hidden when there are none). No session read, no data query, no `'use client'`.
- [X] T009 [US1] Create `app/guides/[slug]/guide.module.scss` using T001 tokens: max width `$layout-content-max`; `title-1` 32px/700 (one `h1`), `title-2` 24px/700, body 16px/1.5 in `$font-family-heading`; use only weights 400 and the existing bold (the repo has no Rubik 600, and its bold face is declared as 800; the variable font waits for the app-wide design system migration); register link min height 44px with `$color-accent` fill, white text, `$color-accent-hover` on hover; cards with 1px `$color-border`, `$radius-lg`, no shadow; 2px `$color-focus-ring` outline with 2px offset on links; legible from 360px width. Read the Button and Card notes of the design system first.
- [X] T010 [US1] Create `src/components/landing/LandingGuides.tsx` and `LandingGuides.module.scss` (T001 tokens): `h2` "Guides" and a link for each entry of `GUIDES`. Render it in `LandingPage` in `app/page.tsx`, which only signed-out visitors see.
- [X] T011 [P] [US1] Add one entry per `GUIDES` slug to `app/sitemap.ts` (`changeFrequency: "monthly"`, `priority: 0.7`).
- [X] T012 [P] [US1] Add a "Guides" section to `public/llms.txt` with title and `https://concertivity.app/guides/{slug}` link for each guide.

**Checkpoint**: US1 works on its own and can ship.

## Phase 4: User Story 2 - Related questions (P2)

**Goal**: Three more guides, cross-linked. Depends on US1.

**Independent test**: Each of the three opens signed out, answers its own question, links to the others, and is in sitemap and `llms.txt`.

- [X] T013 [US2] In `src/content/__tests__/guides.test.ts` expect exactly the slugs `track-concerts`, `rebuild-concert-history`, `concert-statistics`, `share-concert-history`; in `app/guides/[slug]/page.test.tsx` expect each page to link to the other three.
- [X] T014 [US2] Add `rebuild-concert-history` to `src/content/guides.ts` (memory, tickets, photos; may mention the AI "help me remember" search, open to any signed-in user; say that the typed description is processed by an external AI provider, matching `app/privacy/page.tsx`). Same writing rules as T007.
- [X] T015 [US2] Add `concert-statistics` to `src/content/guides.ts` (top bands, cities, years; may mention the concert map). Same writing rules as T007.
- [X] T016 [US2] Add `share-concert-history` to `src/content/guides.ts`: profiles are private by default, shared by link only when the user opts in, not listed in search, location and cost hidden by default. Same writing rules as T007.
- [X] T017 [US2] Add the three links to `public/llms.txt`.

**Checkpoint**: all four guides live.

## Phase 5: User Story 3 - Existing public pages (P3)

**Goal**: Canonicals, `FAQPage` markup, default preview image. Independent of US1 and US2.

**Independent test**: View source of pricing and legal pages for canonical, `FAQPage` and `og:image`.

### Tests

- [X] T018 [P] [US3] Create `app/metadata.test.ts`: metadata from `app/pricing/layout.tsx` and the `imprint`, `privacy`, `terms`, `revocation` pages has `alternates.canonical` equal to its own URL; `baseOpenGraph.images` points to `/og-default.png` and `public/og-default.png` exists.
- [X] T019 [P] [US3] Extend `app/pricing/page.test.tsx`: the `FAQPage` JSON-LD questions and answers equal `PRICING_FAQ` and contain no raw `<`.
- [X] T020 [P] [US3] Extend `app/u/[username]/page.test.tsx`: with avatar, Open Graph image is the avatar; without, it is the default.

### Implementation

- [X] T021 [P] [US3] Add `alternates: { canonical: \`${siteUrl}/<path>\` }` in `app/pricing/layout.tsx`, `app/imprint/page.tsx`, `app/privacy/page.tsx`, `app/terms/page.tsx`, `app/revocation/page.tsx`.
- [X] T022 [P] [US3] Emit `FAQPage` JSON-LD from `PRICING_FAQ` in `app/pricing/page.tsx`, escaping `<` as the profile page does; no nonce.
- [X] T023 [US3] Create `public/og-default.png` (1200×630) from the design system lockup (read it with the artifact tools; do not redraw it), rendered with the installed `puppeteer` from a script in the session scratchpad. Add `!public/og-default.png` to `.gitignore`. Show it to the maintainer for approval.
- [X] T024 [US3] In `src/utils/seo.ts` add `images` (`/og-default.png`, width, height, alt "Concertivity") to `baseOpenGraph`, keeping the type assignable to Next.js metadata; in `app/layout.tsx` set `twitter.card` to `summary_large_image`.
- [X] T025 [US3] In `app/u/[username]/page.tsx` set `openGraph.images` only when `user.image` exists, so the default applies otherwise.

**Checkpoint**: public pages described correctly.

## Phase 6: User Story 4 - Crawler policy record (P3)

**Goal**: The decision and terms are in the repository. Independent of all other stories.

**Independent test**: Both files are tracked and match #466.

- [X] T026 [P] [US4] Compare `docs/adr/0005-ai-crawler-access-policy.md` (exists, uncommitted) with the text in issue #466 and include it in the branch.
- [X] T027 [P] [US4] Compare the "Training bot" and "Answer bot" entries in `GLOSSARY.md` (exist, uncommitted) with issue #466 and include them in the branch.

## Phase 7: Polish

- [X] T028 Run `yarn lint`, `yarn test:coverage`, `yarn build`; fix failures.
- [X] T029 Run `specs/010-geo-guide-pages/quickstart.md`: signed-out screenshots of the landing page and each guide at phone and desktop width, keyboard focus, link preview tags.
- [X] T030 List every product claim from `src/content/guides.ts` with the code that backs it, for the pull request description; get the maintainer's approval (FR-006). In the same review, check each guide answers its question in the first screen and helps a reader who does not use Concertivity (FR-003, SC-003).

## Dependencies

- T001 before T009, T010. T002 before all of US1.
- US1 before US2. US3 and US4 need neither.
- Within US3: T023 before T024; T024 before T025.
- Polish after the stories being shipped.

## Parallel opportunities

- US1 tests T003–T006; then T011 and T012.
- US3 tests T018–T020; then T021 and T022.
- US4 T026 and T027; all of US3 and US4 alongside US1.
- T014–T017 share files, so run them in order.

## Implementation strategy

1. MVP: Phases 1–3. One guide, linked and discoverable.
2. Add US2, then US3 and US4, checking each at its checkpoint.
3. Issue #466 is done only when all four stories ship. Record the #467 baseline before release (SC-006).
