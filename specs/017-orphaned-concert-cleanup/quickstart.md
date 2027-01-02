# Quickstart: check the feature

## Automated

```bash
yarn lint && yarn test && yarn build
```

`yarn build` includes the type check, but not for `scripts/`, which `tsconfig.json` excludes. Check the script separately:

```bash
yarn tsc --noEmit --strict --skipLibCheck --module esnext --moduleResolution bundler --target es2022 --types node scripts/delete-leftover-concerts.ts
```

It prints nothing if the types are correct. Expected coverage:

- Service: the conditions and the order in [data-model.md](./data-model.md), one transaction, errors passed on.
- Route: every row in [contracts/account-deletion.md](./contracts/account-deletion.md).
- Leftovers: both modes; concerts with an old owner are counted but never deleted.
- Settings: the new list entry in the section and the dialog; the old sentence is gone.

## Manual

Use only a local database; these steps delete data. The automated tests mock the database, so this is the only check of cascades and rollback. Check whether a dev server already runs before `yarn dev`.

Prepare two users, A and B, without Paddle data, and these concerts, each with a headliner (`yarn db:studio` helps):

| Concert | Attendees | Old owner (`userId`) | `cost` |
|---|---|---|---|
| 1 | A | – | – |
| 2 | A, B | – | – |
| 3 | none | A | 20 |
| 4 | B | A | 30 |
| 5 | none | – | – |
| 6 | none | B | 40 |
| 7 | A | B | 50 |

1. **A failure changes nothing.** Make the deletion of the user fail with a temporary database trigger that raises an error before a delete on `"user"`. Delete account A on the settings page. An error appears, and A, all attendances and all seven concerts are unchanged, including the prices. Remove the trigger.
2. **Deletion works.** Delete account A again. Concerts 1 and 3 and their `concert_band` rows are gone. Concert 2 still has B's attendance with the same values. Concert 4 has no old owner and no `cost`; B's own cost is unchanged. Concerts 5 and 6 are unchanged. Concert 7 stays with its old owner and `cost`, without A's attendance.
3. **Totals.** The landing page no longer counts the deleted concerts.
4. **Report only.** Run the script without an argument ([contract](./contracts/leftover-script.md)). It reports 1 leftover concert (5) and 2 kept (6 and 7). Nothing changes.
5. **Delete.** Run it with `--delete`. Only concert 5 is gone.
6. **Repeat.** Run it with `--delete` again. It deletes 0 and still reports 2 kept.
7. **Refusals.** Create concert 5 again. Run the script with `--delte`, then call it directly with `yarn tsx scripts/delete-leftover-concerts.ts --delete`, once without `DATABASE_URL` in the shell, once with `DATABASE_URL="prisma://x"` and once with `DATABASE_URL="prisma+postgres://x"`. Each run ends with exit code 1 and an explanation, and concert 5 still exists.
8. **Output.** Look through the output of steps 4 to 7. It contains the host and numbers, but no password, names, email addresses, venues or prices.
9. **Texts.** The account section and the dialog on the settings page show the texts from [plan.md](./plan.md).

## After the release

The maintainer runs the script against production, first without the flag. Run it only when the new account deletion is live. Concerts that are kept because of an old owner need a separate decision.
