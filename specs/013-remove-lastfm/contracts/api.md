# API Contracts

Session, role and rate-limit checks stay as they are on every route.

## `GET /api/admin/bands/missing-genres` (new, replaces `missing-lastfm`)

Admin only: 401 without a session, 403 for other users. Paging as on the other band lists: `limit` 50 by default and 100 at most, `offset` 0.

```json
{
  "bands": [
    { "id": "…", "name": "…", "slug": "…", "imageUrl": null, "createdAt": "…", "concertCount": 3 }
  ],
  "total": 1,
  "limit": 50,
  "offset": 0
}
```

Sorted by name. `total` counts every band without genres. `GET /api/admin/bands/missing-lastfm` answers 405, since the path now falls to `/api/admin/bands/[id]`, which has no GET.

## `GET /api/admin/stats`

`bandsWithoutLastfm` is replaced by `bandsWithoutGenres`, equal to `total` above.

## `GET /api/bands/[slug]/enrich`

Status codes are unchanged. In the success body, `lastfm` is replaced by `genres`:

```json
{ "id": "…", "name": "…", "slug": "…", "url": "/band/…/", "imageUrl": null, "websiteUrl": null, "genres": ["indie rock"] }
```

When nothing is found at all: 200 with `{ "message": "No enrichment data available" }`, as today. Existing genres are never changed.

## `POST /api/bands`

`lastfmUrl` and `bio` are no longer part of the input. If sent, with any value, they are ignored and the band is created. The response has `genres` and no `lastfm`.

## `PUT /api/bands/[slug]`

Input unchanged. The response has `genres` and no `lastfm`.

## Band search

- Known bands (`kind: "db"`): `genres` in place of `lastfm`.
- Suggestions (`kind: "suggestion"`): `source` is always `"musicbrainz"`.
- `externalUnavailable` is true when MusicBrainz failed.

## `GET /api/bands/validate`

`source` is always `"musicbrainz"` when `found` is true. `correctedName` is absent for a match that ignores case and the style of punctuation marks; if only the marks differ, `name` has the ones a keyboard types. Not found: `{ "found": false }`. When the lookup failed, or `ENABLE_MUSICBRAINZ` is off: 503, and the form adds the band without a check.

## Bands inside concert responses

`lastfm` is removed without replacement.

## Internal: `getArtistGenres(artistName)` in `src/utils/musicbrainz.ts`

Returns 0 to 5 genre names and never throws. Empty when `ENABLE_MUSICBRAINZ` is off, the name is blank, the matched name differs, there is no Wikidata entry, or a lookup fails.
