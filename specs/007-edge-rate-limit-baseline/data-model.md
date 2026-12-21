# Data Model: Edge rate-limit baseline

No database, Prisma or application data changes. The only "entity" is configuration held in Vercel Firewall.

## Edge rate-limit rule (Vercel Firewall custom rule)

| Field | Value |
|-------|-------|
| name | `API per-IP flood guard` |
| description | `ADR 0004 edge baseline: 300 req/min per IP on /api/*` |
| conditions (AND) | path starts with `/api/`; NOT path equals each exact cron path from `vercel.json` (`/api/cron/feedback-github-sync`, `/api/cron/feedback-retention`, `/api/cron/paddle-reconcile`); NOT path equals `/api/paddle/webhook` |
| action | `rate_limit` |
| rate_limit.algo | `fixed_window` |
| rate_limit.window | 60 s |
| rate_limit.limit | 300 |
| rate_limit.keys | `ip` |
| rate_limit.action | `log` (days 0 to 7), then `rate_limit` (platform 429 response; `deny` would return a different status) |
| enabled | off at creation (`--no-enable`); on at go-live (T007). Not part of the contract JSON. |

### State transitions

`not configured` → `log-only (go-live, day 0)` → `enforcing (day 7+, after review)` → optional `disabled` (rollback).
Pre-condition for the first transition: plan eligibility confirmed (FR-008). If not eligible: stays `not configured`, finding recorded.

## Go-live record (in docs)

- go-live date, enforce-by date (go-live + 7 days), reviewer, rule ID, outcome of log review.
