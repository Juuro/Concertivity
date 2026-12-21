# Quickstart: Validate Complete User Data Export

## Automated

```bash
yarn vitest run app/api/user/export/route.test.ts
yarn tsc --noEmit
yarn lint
```

Expect: 401 without session; 400 on `format=xml`; JSON includes `feedback` without triage keys and the four profile fields; `recentBillingEvents` present, `paddleWebhookSample` absent; CSV header unchanged; user B's feedback absent from user A's export.

## Migration

```bash
yarn prisma migrate dev --name add_app_feedback_user_id_index
```

Expect a single `CREATE INDEX` on `app_feedback`.

## Manual (dev server already running; do not start a duplicate)

1. Log in via the dev login flow, submit two feedback entries.
2. In the DB, set `internalNotes` and `triageStatus` on one entry.
3. Settings → Download JSON. Check: both entries listed, no triage keys, new profile fields, renamed key.
4. Settings → Download CSV. Check: columns unchanged.
5. Open `/privacy`, confirm the Art. 15 wording matches.
