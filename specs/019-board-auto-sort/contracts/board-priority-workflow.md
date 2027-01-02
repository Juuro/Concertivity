# Contract: `board-priority.yml`

## Triggers

| Trigger | Input |
|---|---|
| `issues`: opened, reopened, edited, labeled, unlabeled | The issue of the event |
| `workflow_dispatch` | `issue`: a positive whole number |

## Jobs

| Job | Secret | GitHub permissions | Output |
|---|---|---|---|
| `prepare` | `PROJECT_TOKEN` | `contents: read` | `judge` (`true` or `false`), `issue`, `prompt` (only if `judge` is `true`) |
| `judge` | `CLAUDE_CODE_OAUTH_TOKEN` | none | `answer` |
| `save` | `PROJECT_TOKEN` | `contents: read` | none |

`judge` runs only if `prepare` returned `judge=true`. `save` runs only if `judge` succeeded.

## Prompt

Contains the value definitions and, as JSON, the title, the text (at most 8,000 characters), the labels and the current values. `<` is escaped in the JSON, so the text cannot close the block that marks it as untrusted.

## Answer

```json
{ "priority": "P1", "topic": "Billing" }
```

Both fields are required, and no others are allowed.

## Results

| Case | Run | Values |
|---|---|---|
| Judged | green | saved if changed |
| Not judged (see [data model](../data-model.md)) | green, reason in the log | unchanged |
| Claude fails or the answer is invalid | red | unchanged |
| GitHub refuses an access | red | unchanged, or only one field saved; the next run completes it |

# Contract: `board-priority-sweep.yml`

Runs daily and by hand. Starts `board-priority.yml` for each open issue that is missing from the board, or that has an empty value and is neither locked nor app feedback.
