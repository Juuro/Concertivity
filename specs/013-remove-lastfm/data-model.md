# Data Model

No migration. Column types and stored values do not change.

## Band

| Field | Change | Rule |
|-------|--------|------|
| `genres` | Source changes | Filled only when null or empty, with 1 to 5 names. Never overwritten or cleared by enrichment. |
| `lastfmUrl` | Deprecated | Kept in the schema with a deprecation comment. No reads or writes. |
| `bio` | Deprecated | Same as `lastfmUrl`. |
| `imageUrl`, `websiteUrl`, `imageEnrichedAt` | None | As today. |

A user may still send up to 20 genres when creating a band; that limit is unchanged.

**"Without genres"** means null or an empty list. The list, the count and the conditional update share one filter.

## Genre states

| From | Event | To |
|------|-------|----|
| None | Full enrichment finds genres and the name matches | 1 to 5 genres |
| None | Nothing found, name differs, lookup fails, or image-only refresh | None |
| Present | Any enrichment | Unchanged |
| None on the remaining band | Merge with a band that has genres | Genres of the merged band |

## Types

- `TransformedBand` in `src/lib/bands.ts` and `BandSearchDbItem`: `lastfm` removed, `genres: string[]` added.
- `TransformedBand` in `src/lib/concerts/types.ts` and `Band` in `src/types/concert.ts`: `lastfm` removed.
- `BandSearchSuggestionItem.source`: `"musicbrainz"` only.
- `CreateBandInput`: `lastfmUrl` and `bio` removed.

## Remembered artist (in memory, not stored)

Key: trimmed lower-case band name. Value: matched name, Wikidata id, homepage, or "no such artist". Lives 10 minutes, at most 500 entries, one per instance.
