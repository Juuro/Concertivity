# Quickstart: check the feature

## Automated

```bash
yarn install
yarn prisma generate
yarn lint && yarn tsc --noEmit && yarn test && yarn build
```

Leftover references. Expect only the deprecated schema columns, code that omits them, and tests proving that they are ignored:

```bash
git grep -il 'last\.\?-\?_\?fm' -- . ':!CHANGELOG.md' ':!specs' ':!docs/jmat-reports' \
  ':!docs/archive' ':!docs/research' ':!docs/adr' ':!prisma/migrations'
```

## Manual

Check whether a dev server already runs before `yarn dev`. Use only a local database, sign in as an admin through the dev login, and set `ENABLE_MUSICBRAINZ=true` and `ENABLE_EXTERNAL_BAND_SUGGEST=true`.

1. Add a concert and search for a band that is not in the database. Suggestions are labelled "MusicBrainz". Pick one and save.
2. Wait a few seconds and open the band's page. It shows up to 5 genres and no Last.fm link.
3. Type a near-miss name ("Radio Head"). The dialog offers the corrected name. Single-letter typos ("Radiohed") find nothing, because the MusicBrainz query is not fuzzy. Type nonsense: the warning mentions only MusicBrainz, and "Create anyway" works.
4. Set a band's genres to one value in the local database and run "Enrich" on it. The value stays.
5. Remove the genres of "Die Ärzte" and enrich it from Admin → Bands → "Missing genres". After a reload it is gone from the list, and its page shows "punk rock".
6. Enrich a made-up band from that list. After a reload it is still there.
7. Compare the list total with `bandsWithoutGenres` from `/api/admin/stats`.
8. Open `/api/admin/bands/missing-lastfm`: 405. The path now falls to `/api/admin/bands/[id]`, which has no GET.
9. Open a band that has an image: no retry button. Remove the image: the button appears.
10. Read `/privacy`: no Last.fm; MusicBrainz, Wikidata and Wikimedia Commons are named.
11. Genre coverage (SC-003): create 20 well-known bands and enrich them with "Enrich Selected". At least 16 get 1 to 5 genres.
12. Check the admin tab bar and a band page with `node screenshot.mjs`, light and dark, phone and desktop width.
