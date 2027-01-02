# Tasks: Remove Concerts Without Attendees After Account Deletion

**Input**: Design documents from `specs/017-orphaned-concert-cleanup/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/account-deletion.md, contracts/leftover-script.md, quickstart.md

**Tests**: Included, because SC-006 and constitution principle VII require them. Write each test first and see it fail, unless the task says otherwise.

**Organization**: Grouped by user story. Stories 3 and 4 do not depend on the others in code.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no open dependencies)
- **[Story]**: The user story from spec.md

## Phase 1: Setup

- [X] T001 Run `yarn test` from the repo root and note the result as the baseline. No new dependency, migration or environment variable is needed

## Phase 2: Foundational

None. The tables, their cascade rules and `revalidateConcertCaches()` exist.

---

## Phase 3: User Story 1 - Deleting an account removes the concerts only that user attended (Priority: P1)

**Goal**: Account deletion also deletes the concerts that nobody else attends and clears the user's old ticket prices.

**Independent Test**: Delete an account with one own and one shared concert. The first is gone, the second is unchanged for the other user.

- [X] T002 [P] [US1] Create `src/lib/__tests__/concerts/delete-account.test.ts` with a mocked `@/lib/prisma`, in the style of `delete.test.ts` in the same folder. Check for `deleteUserAndConcerts("user-1")`:
  - `concert.deleteMany` gets exactly these conditions: no attendee with a different `userId` (`attendees: { none: { userId: { not: userId } } }`), and either an attendee with this `userId` or `Concert.userId` equal to it
  - `concert.updateMany` sets only `cost: null`, where `Concert.userId` is this user
  - `user.delete` gets `{ where: { id: userId } }`
  - `$transaction` is called once, with these three operations in this order
- [X] T003 [US1] Create `src/lib/concerts/mutations/delete-account.ts` with `deleteUserAndConcerts(userId: string): Promise<void>`: one `prisma.$transaction([...])` with the three statements from T002. Add a short comment on why the order matters (research.md, decisions 1 and 2) and why the deprecated fields are used
- [X] T004 [US1] In `app/api/user/account/route.test.ts`, mock `@/lib/concerts/mutations/delete-account` and `@/lib/concerts/revalidate` in place of `prisma.user.delete`. Check for a successful deletion:
  - Order: Paddle erasure, `deleteUserAndConcerts("user_1")`, `revalidateConcertCaches("user_1")`, sign-out
  - The answer is 200 with the unchanged message from contracts/account-deletion.md, also when the sign-out fails
- [X] T005 [US1] In `app/api/user/account/route.ts`, replace `prisma.user.delete` with `deleteUserAndConcerts(userId)`, call `revalidateConcertCaches(userId)` directly after it, and remove the unused `prisma` import. Update the comment that says shared data is preserved: concerts without other attendees are deleted
- [X] T006 [US1] In `app/api/banned-callers.test.ts` and `app/api/rate-limit-rollout.test.ts`, mock `@/lib/concerts/mutations/delete-account` with `deleteUserAndConcerts: work`, next to the mock for `mutations/delete`, so that the tests still prove that refused callers cause no work

**Checkpoint**: New account deletions leave no concerts without attendees behind.

---

## Phase 4: User Story 2 - A failed deletion leaves nothing half done (Priority: P1)

**Goal**: If any step fails, the account and all concerts stay, and no cache is refreshed.

**Independent Test**: Make the cleanup fail, then the Paddle cancellation. Nothing is deleted in either case.

**Note**: The code from Phase 3 should already meet these tests. They protect the behavior. If one fails, fix the route or the service.

- [X] T007 [US2] In `src/lib/__tests__/concerts/delete-account.test.ts`, check that `deleteUserAndConcerts` rejects when `$transaction` rejects
- [X] T008 [US2] In `app/api/user/account/route.test.ts`, check these cases. In each, neither `revalidateConcertCaches` nor the sign-out is called:
  - `deleteUserAndConcerts` rejects: 500 with `{ "error": "Failed to delete account. Please try again." }`
  - Paddle erasure throws `PaddleCancelFailedError`: 502 with the message from contracts/account-deletion.md, and `deleteUserAndConcerts` is not called
  - Paddle erasure fails in another way: 500, and `deleteUserAndConcerts` is not called
  - Signed out: 401, and nothing is called

**Checkpoint**: Stories 1 and 2 are complete. The real rollback is checked in T016.

---

## Phase 5: User Story 4 - Users are told correctly what is deleted (Priority: P2)

**Goal**: The settings page matches the new behavior.

**Independent Test**: Read the account deletion section and its dialog.

**Note**: Comes before story 3, because it must be released together with story 1.

- [X] T009 [P] [US4] In `app/(protected)/settings/page.test.tsx`, add a test that the section shows "Concerts that only you have added" and "Concerts that other people have added too will stay. So will bands and festivals.", that "will remain in the database" is gone, and that the opened dialog also lists "Concerts that only you have added"
- [X] T010 [US4] In `app/(protected)/settings/page.tsx`, add the list entry "Concerts that only you have added" after the attendance entry in both lists, and replace the sentence starting with "Shared data such as concerts" with "Concerts that other people have added too will stay. So will bands and festivals." Keep the markup, the classes and all other texts

**Checkpoint**: Stories 1, 2 and 4 can be released together.

---

## Phase 6: User Story 3 - The maintainer can remove leftovers from past deletions (Priority: P2)

**Goal**: A script reports leftover concerts and deletes them only with `--delete`.

**Independent Test**: On a local database, run the script without the flag, with it, and with it again.

- [X] T011 [P] [US3] Create `src/lib/__tests__/concerts/leftovers.test.ts` with a mocked client passed as an argument. Check that:
  - counting returns two numbers: concerts without attendees and with `userId: null`, and concerts without attendees and with `userId` set. It deletes nothing
  - deleting calls `concert.deleteMany` once, with both conditions (no attendees, `userId: null`) in the statement, and returns the number of deleted concerts
- [X] T012 [US3] Create `src/lib/concerts/leftovers.ts` with `countLeftoverConcerts(client)` and `deleteLeftoverConcerts(client)`. Define the condition once and use it in both. Do not import `@/lib/prisma`, so that the script alone decides which database is used (research.md, decision 5)
- [X] T013 [US3] Create `scripts/delete-leftover-concerts.ts` as described in contracts/leftover-script.md. Take over the connection setup of `scripts/migrate-supporting-acts.ts`, but also reject `prisma+postgres://`. Check the arguments and the address before connecting. Print the host, never the whole address. On a database error, print only its message. Exit with 1 on errors and always close the connection
- [X] T014 [US3] In `package.json`, add `"cleanup:leftover-concerts": "tsx --env-file=.env scripts/delete-leftover-concerts.ts"` next to the other script entries

**Checkpoint**: All stories are complete.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T015 [P] In `src/lib/__tests__/user-export.integration.test.ts`, correct the todo "preserves shared data (concerts, bands, festivals) when deleting user": concerts stay only if others attend them
- [X] T016 Do the manual checks 1 to 9 in `specs/017-orphaned-concert-cleanup/quickstart.md`. Before the first step, confirm that `DATABASE_URL` and `PRISMA_DATABASE_URL` do not point to a remote database, because the app prefers the second one. Never run them against production
- [X] T017 Run `yarn lint`, `yarn test:coverage`, `yarn build` and the separate type check for `scripts/delete-leftover-concerts.ts` from `specs/017-orphaned-concert-cleanup/quickstart.md`, because `yarn build` does not cover `scripts/`. Compare with the baseline from T001. Both new files in `src/lib/concerts` need at least 80% coverage

---

## Dependencies & Execution Order

- T001 comes first.
- **Story 1**: T002 → T003; T004 → T005, which also needs T003. T006 needs T003, because the mocked module must exist.
- **Story 2**: needs story 1. T007 follows T003, T008 follows T005.
- **Story 4**: T009 → T010. Independent in code; release it together with story 1.
- **Story 3**: T011 → T012 → T013 → T014. Independent in code; run it with `--delete` in production only after story 1 is live.
- **Polish**: T015 any time. T016 and T017 come last.

### Parallel Opportunities

- After T001, the first tests of three stories touch different files: T002, T009 and T011.
- Stories 1, 3 and 4 can be built side by side.
- T006 can run next to T004 and T005 once T003 is done. T015 can run next to anything.

### Parallel Example

```text
T002 src/lib/__tests__/concerts/delete-account.test.ts
T009 app/(protected)/settings/page.test.tsx
T011 src/lib/__tests__/concerts/leftovers.test.ts
```

## Implementation Strategy

1. **Smallest useful release**: stories 1, 2 and 4. Without story 4, the settings page would say something wrong.
2. **Then** story 3. It can be in the same pull request, because nothing runs by itself.
3. **After the release**, the maintainer runs the script against production, first without the flag. This is not a task here.

The pull request should mention that the spec goes further than issue #391 in two points: concerts that name the user only as deprecated owner, and the cleared old ticket price.
