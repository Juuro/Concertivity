# Data Model: Remove Concerts Without Attendees After Account Deletion

No schema change and no migration.

## Effect of an account deletion

"User" is the account being deleted. "Old owner" is the deprecated `Concert.userId`.

| Concert | Other attendees | Result |
|---|---|---|
| User attended it, no old owner | none | deleted |
| User attended it | at least one | stays |
| User is old owner, did not attend | none | deleted |
| User is old owner | at least one | stays, `cost` becomes null |
| Somebody else is old owner, user attended it | none | stays, `cost` unchanged |
| Somebody else is old owner, user attended it | at least one | stays, `cost` unchanged |
| User neither attended it nor is old owner | any | not touched |

On concerts that stay, `userId`, `createdById` and `updatedById` become null where they name the user (existing `SetNull` rules).

## Statements, in one transaction

1. `Concert`: delete where no attendee is a different user, and the user is the old owner, or is an attendee and no old owner is set.
2. `Concert`: set `cost` to null where the user is the old owner.
3. `User`: delete by id.

`UserConcert` and `ConcertBand` rows of a deleted concert are removed by the existing cascades. Bands and festivals are not touched.

## Leftover concerts (script)

| Attendees | Old owner | Script |
|---|---|---|
| none | not set | counted; deleted with `--delete` |
| none | set | counted separately, never deleted |
| at least one | any | ignored |
