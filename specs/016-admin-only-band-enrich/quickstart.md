# Quickstart: check the feature

## Automated

```bash
yarn lint && yarn test && yarn build
```

`yarn build` includes the type check. Expected coverage:

- Route: every row of the table in [contracts/band-enrich.md](./contracts/band-enrich.md) except the 405 answer itself. Instead, a test checks that the route exports no `GET`.
- Entry: exactly one, with the values in [data-model.md](./data-model.md), written before the enrichment starts.
- Guard test: lists `POST bands/[slug]/enrich/route.ts` and has no `CHANGING_GETS`.
- Button: sends `POST` to the right address.

## Manual

Check whether a dev server already runs before `yarn dev`. Use only a local database. You need an admin and a user without the admin role, and a band without an image, because the button only appears then. The console commands use the band address `tool`; replace it with your band's.

1. **Retry works.** As admin, open the band page and press the retry button. If data is found, it appears without a manual reload.
2. **Entry exists.** The activity log in the admin area shows one new "Enriched band" entry with the band's name.
3. **A link does nothing.** As admin, open `/api/bands/tool/enrich` in the address bar. The browser shows a 405 error, and there is no new entry.
4. **Non-admins are refused.** As the other user, run this in the browser console:
   `fetch("/api/bands/tool/enrich",{method:"POST"}).then(r=>console.log(r.status))`
   It prints 403, and there is no new entry.
5. **Signed out.** Run the same command in a private window. It prints 401.
6. **Unknown band.** As admin, run it with an address that does not exist. It prints 404, and there is no new entry.
