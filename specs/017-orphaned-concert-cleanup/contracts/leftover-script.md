# Contract: `scripts/delete-leftover-concerts.ts`

```bash
DATABASE_URL="postgres://..." yarn cleanup:leftover-concerts            # report only
DATABASE_URL="postgres://..." yarn cleanup:leftover-concerts --delete   # delete
```

Without `DATABASE_URL` in the shell, the value from `.env` is used, as with the other scripts.

| Case | Exit code | Effect |
|---|---|---|
| No argument | 0 | Prints the counts, changes nothing |
| `--delete` | 0 | Deletes, prints the number of deleted concerts |
| Any other argument | 1 | Prints the usage, does not connect |
| `DATABASE_URL` missing, or an Accelerate address (`prisma://`, `prisma+postgres://`) | 1 | Prints what is needed, does not connect |
| Database error | 1 | Prints only the error's code and message, not the whole error object; nothing is partly deleted |

Output:

- the database host, never the whole address, because it contains the password
- the mode: report only, or delete
- the number of leftover concerts that would be deleted or were deleted
- the number of concerts that are kept because they still name a deprecated owner

It prints no names, email addresses, venues or prices. Which concerts count as leftover is defined in [data-model.md](../data-model.md).
