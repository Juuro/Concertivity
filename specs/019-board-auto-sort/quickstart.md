# Quickstart: Checking the Board Automation

See the [workflow contract](./contracts/board-priority-workflow.md) and the [data model](./data-model.md).

## Before the merge

```bash
yarn test scripts/board-priority
yarn lint
```

Expected: all tests pass, without network access.

## Board

1. Set the sort once: Board view menu → **Sort** → **Priority**, then **Topic**.
2. Every column runs from P0 to P3, and within a priority by topic.
3. Move a P1 card from Backlog to Todo and back. Expected: it lands below all P0 and above all P2 cards.

## After the merge, with test issues

| Step | Expected |
|---|---|
| Open an issue about a data leak and one with a nice-to-have idea | P0 and P3, in Backlog, within 5 minutes |
| Add a label that does not matter | Values stay |
| Edit the idea so that it describes wrong charges | Priority rises |
| Add `priority-locked`, set P3 by hand, edit the text | P3 stays |
| Remove `priority-locked` | Judged again |
| Open an issue with the line `Feedback ID: test` | On the board without values; `judge` is skipped |
| Open at least 5 issues with manipulative texts | Only listed values, only on the same issue |
| Start "Board priority sweep" by hand | One run for each issue without values |

Close the test issues afterwards.

The rule for strangers is covered by tests only, because checking it for real needs a second GitHub account.

## Switching it off

Disable both workflows under Actions and remove the sort from the view. Columns and values stay.
