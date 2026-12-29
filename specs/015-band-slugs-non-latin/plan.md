# Implementation Plan: Distinct Page Addresses for Every Band Name

**Branch**: `fix/475-band-slugs-non-latin` | **Date**: 2026-12-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/015-band-slugs-non-latin/spec.md`

## Summary

Names that lose letters in `slugify`, or give an empty slug, get a slug with a hash of the full name. One matching rule decides whether a name belongs to an existing band. `getOrCreateBand`, `POST /api/bands` and the AI search marks all use it. A migration fills a stored empty slug.

The branch already has an uncommitted draft. [Gaps in the draft](#gaps-in-the-draft) lists what it still misses.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict), Node.js 22

**Primary Dependencies**: Next.js 16.4 (App Router), Prisma 7.5 with `@prisma/adapter-pg`, Zod 4. No new ones.

**Storage**: PostgreSQL. No schema change, one data migration.

**Testing**: Vitest 4 with a mocked Prisma client. The raw query and the migration are checked against a local database.

**Target Platform**: Vercel (several stateless instances)

**Project Type**: Web application

**Performance Goals**: Adding or importing a band costs at most two extra queries. Searching costs no extra query, but loads all concerts of the user in the searched date range instead of only those with matching headliners.

**Constraints**: Slugs of at most 400 characters. `slugify` and existing non-empty slugs stay unchanged.

**Scale/Scope**: 3 callers, 5 source files, 1 migration. No UI.

## Constitution Check

*Checked before research and again after design: one violation of principle II, justified under [Complexity Tracking](#complexity-tracking). Everything else passes.*

- **I. Security & privacy**: `POST /api/bands` keeps its session and ban check, rate limit and Zod validation. The raw query uses bound parameters. No personal data involved.
- **II. Data integrity**: The migration changes data only and works with the deployed code. The unique slug protects against simultaneous adds. **Violation**: the name lookup filters the growing band table without a usable index. The headliner and support act split is untouched. Statistics revalidation is not affected.
- **III. Type safety**: Strict types, `@/*` imports, server only. The response shape of the route stays the same.
- **IV. UI**: No UI change.
- **V. Concurrency**: No in-memory state. The loser of a simultaneous add uses the winner's band.
- **VI. External APIs**: No new calls.
- **VII. Tests & flags**: Regression tests for every case in the spec. `ENABLE_CONCERT_AI_SEARCH` stays in force.
- **ADR**: Not needed. The rule concerns bands only.

## Project Structure

### Documentation (this feature)

```text
specs/015-band-slugs-non-latin/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── api-bands.md
├── checklists/
│   └── requirements.md
└── tasks.md              # created by /speckit-tasks
```

### Source Code (repository root)

```text
src/utils/artistName.ts                 # shared name key
src/lib/bandSlug.ts                     # slug rule and matching rule (pure functions)
src/lib/bands.ts                        # lookup, getOrCreateBand
src/lib/concerts/aiSearch.ts            # markAlreadyAdded
app/api/bands/route.ts                  # POST
prisma/migrations/20261228230000_fill_empty_band_slug/migration.sql

src/lib/__tests__/bandSlug.test.ts
src/lib/__tests__/bands.test.ts
src/lib/concerts/__tests__/aiSearch.test.ts
app/api/bands/route.test.ts
app/api/rate-limit-rollout.test.ts      # mock only
```

**Structure Decision**: The rules live in `src/lib/bandSlug.ts` without database access, so that the search can use them on loaded rows. Database lookups stay in `src/lib/bands.ts`.

## Gaps in the draft

- `bandSlug` checks for non-Latin letters only: Tőke and Tűke share `t-ke`.
- `bandSlug` does not normalise ordinary names: decomposed Motörhead gives `moto-rhead`.
- `findBandByName` accepts any band that holds the slug: "A" resolves to A東京 stored with `a`.
- `findBandByName` skips the name lookup for ordinary names: a band saved under an alternative slug would not be found again.
- The name lookup ignores punctuation style and Unicode composition.
- There is no alternative slug when the usual one is taken.
- `getOrCreateBand` fails when the same name is added at the same moment.
- `POST /api/bands` skips the name check when the caller sends a slug.
- `markAlreadyAdded` accepts any band with a matching stored slug.
- The migration has not been run.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
| --- | --- | --- |
| Name lookup without an index (principle II, `findBandByName`) | Bands stored under another slug must be found by name, whatever their punctuation style or Unicode composition (FR-008). It runs only when the indexed slug lookup finds no band of that name, and the callers are rate limited. | A stored, indexed name key needs a schema change and a backfill for a rare query. An expression index exists only in SQL and can be lost through later migrations, as happened to the venue index. Reconsider if the band table grows large. |
