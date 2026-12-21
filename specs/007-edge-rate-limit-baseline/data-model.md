# Data Model: Edge rate-limit baseline

No database, Prisma or application data changes. The only "entity" is configuration held in Vercel Firewall.

## Edge rate-limit rule (Vercel Firewall custom rule)

| Field | Value |
|-------|-------|
| name | `API baseline` (existing rule, id `rule_api_baseline_7dcx9i`) |
| description | `ADR 0004 edge baseline: 300 req/min per IP on /api/*` |
| conditions (AND) | path starts with `/api/`; NOT path equals each exact cron path from `vercel.json` (`/api/cron/feedback-github-sync`, `/api/cron/feedback-retention`, `/api/cron/paddle-reconcile`); NOT path equals `/api/paddle/webhook` |
| action | `rate_limit` |
| rate_limit.algo | `fixed_window` |
| rate_limit.window | 60 s |
| rate_limit.limit | 300 |
| rate_limit.keys | `ip` |
| rate_limit.action | `rate_limit` (platform 429); was Deny (403) before the update |
| enabled | on, and stays on during the update. Not part of the contract JSON. |

### State transitions

`enforcing (Deny 403, no exemptions)` → `enforcing (rate_limit 429, exemptions)` by an in-place update, no disabled gap. Optional rollback: restore the recorded pre-update definition. Disabling the rule is a last resort.
If the update is refused: the rule stays as it is and the finding is recorded (FR-008).

## Record (in docs)

- Plan and rule ID, full definition before the update, result of the pre-update traffic review, date of the update, whether `--data` was accepted, preview coverage, 14-day watch outcome.
