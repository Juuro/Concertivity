# Research: GEO Guide Pages

## 1. Page structure
- **Decision**: One dynamic route `app/guides/[slug]`, content in a typed module `src/content/guides.ts`. Unknown slug calls `notFound()`.
- **Rationale**: One template, one source for page, metadata, sitemap and tests.
- **Alternatives**: Four hand-written pages (repeats layout and metadata); MDX (new dependency).

## 2. Theme
- **Decision**: Light values of the design tokens only.
- **Rationale**: No stylesheet in `app/` or `src/` has `prefers-color-scheme`. A dark guide between a light header and footer would look broken.
- **Alternatives**: Dark guides only (rejected); app-wide dark theme (far outside #466).

## 3. Call to action colour
- **Decision**: The register button uses `accent` (#de0054), set in the guide's own stylesheet.
- **Rationale**: The legacy button mixin puts white on #ff0666 (3.84:1), which fails FR-019. The design system wins over legacy styles.

## 4. Default preview image
- **Decision**: `public/og-default.png`, 1200×630, referenced by `baseOpenGraph.images`; `.gitignore` gets `!public/og-default.png`.
- **Rationale**: A page-level `openGraph` replaces the parent one (`node_modules/next/dist/docs/.../generate-metadata.md`, "Merging"), so the image travels with `baseOpenGraph`.
- **Alternatives**: `app/opengraph-image.png`: file metadata has higher priority than the metadata object, which risks overriding profile avatars.
- **Follow-on**: A profile without avatar currently sets `images: []`. It must omit its own list so the default applies. Root `twitter.card` becomes `summary_large_image`; profiles keep `summary`.

## 5. Crawling
- **Decision**: `robots.ts` unchanged; add a test.
- **Rationale**: `/guides/` is not under any disallowed prefix in either rule group.

## 6. Discovery links
- **Decision**: A "Guides" section on the signed-out landing page; guides link to each other. No footer link, no index page.
- **Rationale**: Meets SC-001 (within two clicks) without touching the legacy footer.

## 7. Product claims (verified in code, re-check while writing)
- AI concert search: any signed-in user, gated only by `ENABLE_CONCERT_AI_SEARCH`; limited by rate, not by plan. Sends the typed description to Groq and searches Setlist.fm.
- Public profile: off by default; location and cost hidden by default.
- Data export as JSON or CSV exists in settings.
- Statistics charts (years, bands, cities) are gated by `ENABLE_STATISTICS_WIDGET`, confirmed on in production; they appear once a user has past concerts.
- Map, statistics, unlimited logging and public profile are listed as free in `pricingContent.ts`.
