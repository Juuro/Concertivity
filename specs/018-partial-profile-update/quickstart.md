# Quickstart: Partial Profile Updates Keep Omitted Fields

## Automated

```bash
yarn vitest run app/api/user/profile/route.test.ts app/api/rate-limited-handlers.test.ts
yarn lint
yarn test
yarn build
```

## By hand

Use a local database and a signed-in development user. Check first whether a dev server is already running.

1. In Settings, set a username, make the profile public, show location and cost, and save. Reload: all values are kept.
2. In the browser console on the same site, send only a currency:

   ```js
   await fetch("/api/user/profile", {
     method: "PUT",
     headers: { "Content-Type": "application/json" },
     body: JSON.stringify({ currency: "USD" }),
   }).then((r) => r.json())
   ```

   The answer shows `USD`. Username, public profile, location and cost are unchanged.
3. Send `{}`. The answer is 200 with the same profile.
4. Send `{ "username": "" }`. Only the username is removed.

See [contracts/profile-update.md](./contracts/profile-update.md) for all fields and answers.
