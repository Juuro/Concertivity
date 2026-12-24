# Quickstart: check the feature

## Automated

```bash
yarn lint && yarn test && yarn build
```

Every rule in [contracts/api-input.md](./contracts/api-input.md) has a test with an invalid value that also asserts no write happened.

## Manual

Check whether a dev server already runs before `yarn dev`. Sign in locally through the dev login, as an admin user. Use only a local database.

1. Create a band from the concert form, then edit it on its page. Both succeed.
2. Save profile settings. Succeeds.
3. In admin, ban a test user with an expiry one hour ahead. The list shows the time you picked. Unban.
4. In admin, delete a selected orphaned festival. Only that one goes.
5. Open each admin list and page through it. Scroll the concert list in both directions.
6. From the browser console:
   - `fetch("/api/admin/festivals/orphans",{method:"DELETE"})` answers 400, nothing is deleted.
   - `fetch("/api/concerts?userOnly=true&direction=sideways")` answers 400.
   - `fetch("/api/admin/users?limit=abc&offset=-5")` answers 200 with the default page.
