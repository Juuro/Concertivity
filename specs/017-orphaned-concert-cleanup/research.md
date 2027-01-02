# Research: Remove Concerts Without Attendees After Account Deletion

No open unknowns. These are the decisions behind the plan.

## 1. Delete the concerts before the user

- **Decision**: The first statement deletes every concert that the user attended, or that names them in `Concert.userId`, and that no other user attends. It keeps concerts that name a different user in `Concert.userId`, because they may be that user's unmigrated data. The user is deleted last.
- **Rationale**: While the user still exists, the database itself knows which concerts are theirs. One statement covers any number of concerts, and the "no other attendee" condition is part of the delete (FR-004).
- **Alternatives considered**: The brief collects the concert ids, deletes the user and then deletes the concerts without attendees. This has the same result, but needs an extra query and a list of ids. The ids of concerts with a deprecated owner would have to be collected too, because deleting the user clears that field.

## 2. One transaction with a fixed list of statements

- **Decision**: `prisma.$transaction([...])` with three statements: delete concerts, clear old prices, delete the user.
- **Rationale**: No statement needs the result of an earlier one. The list form runs in order and rolls back as a whole, without keeping an interactive transaction open. `src/lib/github/sync-app-feedback-github.ts` already uses it.
- **Order**: Old prices must be cleared before the user is deleted, because the deletion clears `Concert.userId`.
- **Alternatives considered**: An interactive transaction as in `deleteConcert()`. That function needs it because it reads the attendance first.

## 3. No extra locking

- **Decision**: Use the default isolation level and no row locks.
- **Accepted risks**:
  - The last two attendees delete their accounts at the same moment: the concert can be left over. The script finds it.
  - Somebody logs the same concert in the instant it is deleted: their new attendance can be deleted with it, or their save can fail. An attendance saved before the delete statement starts is safe.
- **Rationale**: Both need two people to act on the same concert within the same instant. `deleteConcert()` has the same gaps.
- **Alternatives considered**: Locking the concert rows in a fixed order first. It closes both gaps, but adds raw SQL and waiting requests.

## 4. Cache refresh after the transaction

- **Decision**: The route calls `revalidateConcertCaches(userId)` after the service function, as the other concert routes do.
- **Rationale**: A failed deletion must not refresh anything (FR-007). It runs before the sign-out, so a failed sign-out cannot prevent it.

## 5. Script with its logic in the service layer

- **Decision**: `src/lib/concerts/leftovers.ts` holds the conditions and takes the database client as an argument. The script handles the flag, the connection and the output.
- **Rationale**: The logic can be tested with a mocked client. The shared client in `src/lib/prisma.ts` prefers the Accelerate address if one is set, so the script could reach a different database than the one named in `DATABASE_URL`.
- **Safety**: The script prints the database host before anything else. It rejects unknown arguments, so a mistyped flag never looks like a successful deletion. Deletion is a single statement that contains the conditions, so an interrupted run leaves nothing half done.
- **Alternatives considered**: An admin endpoint like `migrate-shared-concerts`. It would stay reachable after its only use.

## 6. Tests

- **Decision**: Unit tests with mocked Prisma check the conditions, the order and the error handling. Cascades and rollback are checked by hand on a local database.
- **Rationale**: The project has no tests against a real database. Adding them is a separate decision.
- **Coverage**: CI requires 80% per file, so both new service files need their own tests.
