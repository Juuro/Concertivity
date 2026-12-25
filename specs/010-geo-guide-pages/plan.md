# Implementation Plan: GEO Guide Pages, Metadata Fixes and Crawler Policy Record

**Branch**: `010-geo-guide-pages` | **Date**: 2026-12-23 | **Spec**: [spec.md](./spec.md)

**Input**: `specs/010-geo-guide-pages/spec.md` (issue #466)

## Summary

Four static, public guide pages from one content module and one route; canonical URLs on pricing and legal pages; `FAQPage` markup on pricing; a default preview image; ADR 0005 and two glossary terms.

## Technical Context

**Language/Version**: TypeScript (strict), Node.js 22
**Primary Dependencies**: Next.js App Router, React, SCSS modules; nothing new
**Storage**: none
**Testing**: Vitest (80% per-file coverage)
**Target Platform**: Vercel
**Project Type**: web application
**Performance Goals**: Core Web Vitals "good"; guides make no data queries of their own
**Constraints**: design system tokens, light theme only, WCAG 2.2 AA
**Scale/Scope**: four pages, five metadata fixes, one image

## Constitution Check

Passed before research and again after design.

- **Security and privacy**: public static content; no input beyond the slug, matched against a fixed list; no account data, cookies, identifiers or new third party. The privacy page already names Groq and Setlist.fm.
- **Data model**: none.
- **Concurrency and caching**: none. Routes render dynamically because the root layout is `force-dynamic`.
- **External APIs**: none; CSP unchanged (JSON-LD is data, image is same origin).
- **UI**: SCSS module and shared tokens, semantic markup, visible focus. Loading, empty and error states do not apply to static content.
- **Flags**: map and AI search are confirmed live; guide text describes them and reads no flag.
- **Tests and ADR**: Vitest for new behaviour; ADR 0005 records the crawler policy.

## Design system

`Header` (existing), Button (register call to action), Card (links between guides). Type: `title-1`, `title-2`, `body`. Tokens: `bg`, `surface`, `border`, `text`, `text-secondary`, `accent`, `accent-hover`, `accent-text`, `focus-ring`, `radius-lg`, spacing scale, `layout-content-max`. Missing tokens are added to `src/styles/variables.scss`. Read the Button and Card component notes before styling.

## Project Structure

```text
specs/010-geo-guide-pages/   plan, research, data-model, quickstart, contracts/

app/guides/[slug]/           page.tsx, guide.module.scss, page.test.tsx   (new)
app/page.tsx                 renders LandingGuides for signed-out visitors
src/components/landing/LandingGuides.tsx, .module.scss, .test.tsx         (new)
app/sitemap.ts               add guide URLs
app/robots.test.ts           lock in guide access
app/layout.tsx               twitter card type
app/pricing/                 canonical (layout.tsx), FAQPage JSON-LD (page.tsx)
app/{imprint,privacy,terms,revocation}/page.tsx   canonical
app/u/[username]/page.tsx    default image when there is no avatar
src/content/guides.ts        guide content                                 (new)
src/utils/seo.ts             default image in baseOpenGraph
src/styles/variables.scss    design tokens
public/llms.txt, og-default.png; .gitignore
docs/adr/0005-ai-crawler-access-policy.md, GLOSSARY.md   (written, uncommitted)
```

**Structure Decision**: Existing Next.js app; no new layer.

## Release notes for review

- Every product claim is listed in the PR for approval (FR-006).
- The preview image is drafted from the design system lockup for approval.
- `app/imprint` and `app/terms` contain placeholders such as `[Business Name]`; outside this feature, to be handled separately before promoting the site.

## Complexity Tracking

No violations.
