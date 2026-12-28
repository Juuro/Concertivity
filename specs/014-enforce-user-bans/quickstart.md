# Quickstart: check the feature

## Automated

```bash
yarn lint && yarn test && yarn build
```

Expected coverage:
- Helper: every row of the table in [contracts/api-bans.md](./contracts/api-bans.md), plus a session that says `banned: false` while the database says banned.
- Guard test: fails when a changing route does not use the helper.
- Ban: sessions deleted in the transaction; none deleted for a refused ban; a failing transaction answers 500 and never calls Paddle.
- Subscription: every row of the table in [data-model.md](./data-model.md), and a Paddle error or timeout with the ban still applied.

## Manual

Check whether a dev server already runs before `yarn dev`. Use only a local database, with the Paddle sandbox. You need an admin and a test user in two different browsers.

1. **Sessions end.** Sign the test user in, then ban them as admin. In the local database, the `session` table has no row for that user; the admin's row is still there.
2. **Changes are refused.** Within 5 minutes of the ban, without reloading, run this in the test user's browser console:
   `fetch("/api/user/profile",{method:"PUT",headers:{"Content-Type":"application/json"},body:"{}"}).then(r=>console.log(r.status))`
   It prints 403.
3. **Banned page still works.** Still within these 5 minutes, open `/banned` as the test user. It shows the ban.
4. **Anonymous feedback works.** Send feedback from a private window. It is saved.
5. **Unban.** Lift the ban. The test user can sign in and save their profile.
6. **Subscription.** Give the test user a sandbox subscription. Ban them for one day: the subscription is unchanged in Paddle. Unban, then ban permanently: Paddle shows a scheduled cancellation.
7. **Paddle failure.** Restart with an invalid `PADDLE_API_KEY` and ban a user with a subscription. The ban applies, the error message stays until dismissed, and the activity log has an entry.
