# Data Model: Project Board Sorts Itself by Priority and Topic

No database changes. All data lives in GitHub.

## Project fields

| Field | Type | Values, in this order |
|---|---|---|
| Priority | Single select | P0, P1, P2, P3 |
| Topic | Single select | Security, Legal and privacy, Billing, Account, Admin, Concerts, Bands, Maps and venues, Statistics, Sharing and social, Design system, iOS, Launch and marketing, Maintenance, Other |
| Status (exists) | Single select | Only set by this feature when it is empty: Todo with a ready label, otherwise Backlog |

The order of the values is the sort order. The lists in `scripts/board-priority/rules.ts` must match the fields.

## Label

`priority-locked`: the automation changes neither value.

## Whether an issue is judged

The first matching row decides.

| Situation | On the board | Judged |
|---|---|---|
| Closed, or a pull request | unchanged | no |
| Locked | added if missing | no |
| From app feedback | added if missing | no |
| Event caused by a stranger | added if missing | no |
| Stranger's issue, no label change by anyone else yet | added if missing | no |
| Everything else | added if missing | yes |

## Judgement

| Field | Rule |
|---|---|
| `priority` | Exactly one value of the Priority list |
| `topic` | Exactly one value of the Topic list |

Any other answer, including extra fields, is rejected as a whole. Before saving, the issue is read again; if it is closed, locked or recognised as app feedback by then, nothing is saved. Values that did not change are not written.
