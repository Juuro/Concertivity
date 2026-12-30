# Quickstart: check the feature

## Automated

```bash
yarn lint && yarn test && yarn build
```

Expected coverage:
- Slugs: every row of the name table in [data-model.md](./data-model.md), capitals such as Ÿ, a 200-character name, and the format and length limit.
- Matching: every row of the matching table.
- `getOrCreateBand`: Tőke stored with `t-ke`; "A" while A東京 holds `a`, then "A" again; a renamed band; a simultaneous add.
- Route: every row in [contracts/api-bands.md](./contracts/api-bands.md).
- AI search: Ария and 日本語, and Tőke and Tűke, on the same date.

## Local database

First confirm that the connection is local. `prisma.config.ts` prefers `POSTGRES_PRISMA_URL` over `DATABASE_URL`, so check both without printing credentials. Stop if the host is not local.

1. **Migration with an empty slug.** Before applying it, insert a band Ария with an empty slug and note all other slugs. Apply the migration. Ария has a `band-…` slug, and nothing else changed.
2. **Migration without an empty slug.** Run its statement again. It changes 0 rows.
3. **Name lookup.** With bands stored under unrelated slugs, check that "АРИЯ" finds Ария, that ' finds a name stored with ’, that a decomposed name finds the composed one, that "İstanbul" finds a band stored under that name, and that "Ари_" finds nothing.

## Manual

Check whether a dev server already runs before `yarn dev`.

1. Add Ария, 日本語, !!!, A東京, A北京, Tőke and Tűke in the concert form. Each is saved, and each band page opens.
2. Add each one again. The form uses the existing band, and the number of bands stays the same.
3. Store A東京 with the slug `a`, then add "A". It gets its own page, and `/band/a` still shows A東京.
4. Add Guns N’ Roses while Guns N' Roses exists. The existing band is used.

Remove the test bands afterwards.

## After the release

Done by the maintainer on production, once the new version is live. Before the release, save the `id` and `slug` of all bands.

1. Count the bands with an empty slug. If there is one, run the statement of the migration again and count once more. The result is 0.
2. Compare the slugs with the saved list. Only an empty one has changed.
3. Run `SELECT lower('АРИЯ') = 'ария'`. If it is false, the database locale does not lowercase Cyrillic; see "Name lookup" in [research.md](./research.md).
