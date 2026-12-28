# Implementation Plan: Remove Last.fm and Use Open Music Sources

**Branch**: `013-remove-lastfm` | **Date**: 2026-12-26 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/013-remove-lastfm/spec.md`

## Summary

Delete the Last.fm client, its settings and every use of it. MusicBrainz alone serves suggestions and the name check. Genres come from the band's Wikidata entry, which the image lookup already finds through MusicBrainz. Existing genres are protected by a conditional database update. The unused link and biography columns stay, but a global Prisma setting keeps them out of every query. Details are in [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node.js 22

**Primary Dependencies**: Next.js 16.4, Prisma 7.5, Zod 4. `lastfm-ts-api` is removed, nothing is added.

**Storage**: PostgreSQL through Prisma. No migration.

**Testing**: Vitest with mocked external services

**Target Platform**: Vercel functions

**Project Type**: Web application (Next.js App Router)

**Performance Goals**: At most 2 MusicBrainz requests per full enrichment (4 today), plus 2 further Wikidata requests

**Constraints**: One MusicBrainz request per second; image and website results unchanged, except that a 503 is retried once after 2 seconds and thumbnails from `thumb.wikimedia.org` are allowed (`next.config.mjs`, `proxy.ts`); lookups on the server only

**Scale/Scope**: About 45 files, most of them deletions or small edits; one admin tab, the band page and three texts on screen

## Constitution Check

| Principle | Status | Note |
|-----------|--------|------|
| I. Security and tenant isolation | Pass | New admin list has the same session and role checks. Wikidata responses are validated. The privacy policy is updated in the same change. |
| II. Data integrity | Pass | No schema change. Genre write is conditional, so it is safe when repeated or raced. List stays paged. |
| III. Type-safe, server-first | Pass | Response shape changes together with all its consumers. |
| IV. Accessible UI | Pass | Reuses existing tab, list and genre badges. |
| V. Stateless scaling | Pass | Remembered artists are an optimisation with expiry and size limit, never needed for correctness. |
| VI. External APIs | Pass | Timeout, retry and cooldown from the shared runner; a failure means no genres. Same switch as image and website. |
| VII. Tested change | Pass | Tests listed below. `ENABLE_LASTFM` is removed on purpose; other switches are untouched. |

**Impact**
- Security and privacy: one third party fewer, and two that are already in use are now named in the policy. Only band names and ids are sent.
- Data model: two columns deprecated, no migration.
- Concurrency and caching: conditional genre write, short-lived artist memory. `concert-statistics` refresh untouched.
- External APIs: Last.fm removed, two Wikidata reads added.

**ADR**: `docs/adr/0006-open-sources-for-music-metadata.md`, required by FR-016.

**Constitution amendment**: patch version 1.1.1. It removes Last.fm from the examples in principle VI and `ENABLE_LASTFM` from the list in principle VII. No rule changes.

Post-design re-check: unchanged, all pass.

## Design System

Source: Concertivity design system, `project/README.md`.

- **Admin tab**: existing admin tab pattern with the label "Missing genres" in sentence case. The neighbouring tabs use title case ("Missing Images"). They are legacy and stay as they are; the pull request mentions the mismatch.
- **Genre badges**: existing band page style, unchanged.
- **Name warning**: existing dialog, text change only.
- No new component, token, colour or icon.

## Project Structure

### Documentation (this feature)

```text
specs/013-remove-lastfm/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/api.md
├── checklists/requirements.md
└── tasks.md              # /speckit-tasks
```

### Source Code (repository root)

```text
src/utils/musicbrainz.ts                    # shared runner, remembered artist, getArtistGenres
src/types/musicbrainz.ts                    # Wikidata genre and label shapes
src/lib/bands.ts                            # genres on bands, one enrichment path, "without genres" filter
src/lib/prisma.ts                           # global omit for the deprecated columns
src/lib/bandSearchMerge.ts                  # MusicBrainz only
src/lib/concerts/{transform,types,read}.ts  # drop lastfm
src/lib/concerts/aiSearch.ts                # enrichment through after()
src/lib/validations/bands.ts                # drop two inputs
src/types/{bandSearch,concert,env.d,index}.ts
src/utils/featureFlags.ts                   # drop ENABLE_LASTFM
src/components/{BandAutocomplete,ConcertForm}/   # texts
app/api/bands/{route,validate/route,[slug]/enrich/route}.ts
app/api/admin/bands/missing-genres/route.ts # replaces missing-lastfm
app/api/admin/bands/merge/route.ts          # stop copying link and biography
app/api/admin/stats/route.ts
app/(protected)/admin/components/BandManagement.tsx
app/band/[slug]/{page.tsx,page.module.scss}
app/privacy/page.tsx
prisma/schema.prisma                        # comments only
docs/adr/0006-open-sources-for-music-metadata.md

# deleted
src/utils/lastfm.ts, src/types/lastfm.ts, src/utils/__tests__/lastfm.test.ts
scripts/prefetch-lastfm.ts
app/api/admin/bands/missing-lastfm/

# mentions removed
.env.example, package.json, yarn.lock, README.md, TESTING.md, DESIGN.md,
CLAUDE.md, .cursorrules, .specify/memory/constitution.md, admin-dashboard.pen
```

**Structure Decision**: Keep the existing layout. The genre lookup lives in `musicbrainz.ts`, because that module already owns the path from MusicBrainz to Wikidata.

## Work Order

Each step leaves lint, types and tests passing.

1. **Lookup**: extract the shared runner without changing behaviour (the existing image and website tests must pass, adjusted only where they count requests), add the remembered artist, then `getArtistGenres`.
2. **Enrichment**: one shared path, conditional genre write, route uses it.
3. **Band shape**: `genres` replaces `lastfm`; band page, search and concert types follow.
4. **Suggestions and name check**: MusicBrainz only, texts updated.
5. **Admin**: missing-genres list, count and tab; merge.
6. **Removal**: client, types, script, package, switch, settings; global omit and schema comments.
7. **Records**: privacy policy, ADR, constitution, `CLAUDE.md`, README and the other documents.

Steps 1 and 2 restore genres on their own. Everything ships as one pull request, since step 6 depends on all earlier steps.

## Test Focus

- **Genre reading**: rank order, deprecated claims, missing value, missing name, fallback label, duplicates, more than 5, malformed response, timeout.
- **Name match**: different name gives no genres but still an image and website; case differences count as equal.
- **Request count**: image, website and genres together cause 2 MusicBrainz requests.
- **No overwrite**: existing genres survive the route, the admin action and bulk enrichment; null and empty are both filled; image-only never fetches genres.
- **Admin list**: 401, 403 and allowed; paging; filter includes null.
- **Creating a band**: `lastfmUrl` and `bio` are ignored even when invalid.
- **Suggestions**: single source; unchanged results with the switch off; `externalUnavailable` on failure.

## Risks

| Risk | Handling |
|------|----------|
| Extracting the runner changes image or website behaviour | Separate first commit, guarded by the existing tests |
| Small acts have no Wikidata entry | Accepted; they stay in the missing-genres list |
| Two artists with the same name | Accepted in the spec; genres can then only be corrected in the database |
| Old settings remain on Vercel | Harmless. The owner deletes `ENABLE_LASTFM`, `LASTFM_API_KEY` and `LASTFM_SECRET` after the release |

## Complexity Tracking

No violations.
