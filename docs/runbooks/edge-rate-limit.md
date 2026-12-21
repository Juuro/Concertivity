# Runbook: edge rate-limit baseline for `/api/*`

Feature spec: `specs/007-edge-rate-limit-baseline/` · Issue: #452 · Decision: [ADR 0004](../adr/0004-shared-rate-limit-store.md)

**Status**: As of 2026-12-21 the project is on the Hobby plan and already has an enabled rate-limit rule, `API baseline` (`rule_api_baseline_7dcx9i`), seen in the Vercel dashboard: path starts with `/api`, fixed window, 60 s, 300 requests, key IP address, action Deny (403). The visible part of that rule has no exemptions, so cron and webhook paths are not excluded yet. It occupies the plan's rate-limit slot, so this runbook adopts it (see "Plan eligibility") instead of adding a second rule. The target definition below is not applied yet, and the log-only phase is open for decision. Fill in the Go-live record as steps happen.

## Purpose

A coarse per-IP flood guard that stops abusive API volume at the Vercel edge, before any function runs. It is the **baseline layer** from ADR 0004. Per-user limits, per-endpoint policies, the shared counter store and the app's `rate_limited` 429 body are separate work (sibling issues); this rule does not replace them and does not change responses for allowed requests.

## Rule definition

Source of truth: `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json` (copy below must match).

| Setting | Value |
|---|---|
| Name | `API per-IP flood guard` |
| Scope (all must match) | path starts with `/api/`; path is **not** one of the three exact cron paths (`/api/cron/feedback-github-sync`, `/api/cron/feedback-retention`, `/api/cron/paddle-reconcile`); path is **not** `/api/paddle/webhook` |
| Limit | 300 requests per 60 s window, fixed window |
| Key | client IP |
| Over-limit action | `log` for the first 7 days (log-only), then `rate_limit` (platform HTTP 429) |
| Environments | Project-level rule: applies to production and preview deployments (verify on activation) |

```json
{
  "name": "API per-IP flood guard",
  "description": "ADR 0004 edge baseline: 300 req/min per IP on /api/*",
  "conditionGroup": [
    {
      "conditions": [
        { "type": "path", "op": "pre", "value": "/api/" },
        { "type": "path", "op": "eq", "value": "/api/cron/feedback-github-sync", "neg": true },
        { "type": "path", "op": "eq", "value": "/api/cron/feedback-retention", "neg": true },
        { "type": "path", "op": "eq", "value": "/api/cron/paddle-reconcile", "neg": true },
        { "type": "path", "op": "eq", "value": "/api/paddle/webhook", "neg": true }
      ]
    }
  ],
  "action": {
    "mitigate": {
      "action": "rate_limit",
      "rateLimit": { "algo": "fixed_window", "window": 60, "limit": 300, "keys": ["ip"], "action": "log" }
    }
  }
}
```

Plan eligibility (FR-008): **pending**. Before creating anything, run `vercel firewall rules list --expand`. Some plans allow only one rate-limit rule, and an existing rule (even a disabled one) may already occupy that slot. If so, adopt it instead of running `add`: inspect its conditions and action first (an older rule may enforce immediately and have no exemptions), then `vercel firewall rules update "<existing name>" --name "API per-IP flood guard" --data "$(cat specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json)" --yes`, and keep it disabled until go-live. Also confirm that the plan accepts `log` as the over-limit action; if it does not, the log-only phase cannot run, so record that and decide with the repo owner before enforcing. Record the plan name, rule count and outcome of `firewall rules add` here. If the plan does not allow rate-limit rules or the quota is full: stop, record the finding here and on #452, and rely on the app-layer limits from ADR 0004. Do not add an in-app substitute.

## Exempt paths

| Path | Why exempt | Own protection (verified in code) |
|---|---|---|
| `/api/cron/feedback-github-sync`, `/api/cron/feedback-retention`, `/api/cron/paddle-reconcile` (exact, as in `vercel.json`) | Vercel Cron calls, system to system | Each route requires `Authorization: Bearer $CRON_SECRET` (`app/api/cron/*/route.ts`) |
| `/api/paddle/webhook` | Paddle retry bursts after an outage can exceed 300/min from few IPs | `paddle-signature` header verified before processing (`app/api/paddle/webhook/route.ts`) |

Auth paths (`/api/auth/*`) are **not** exempt. At normal use they stay far below 300/min per IP; they are checked during rollout. A Vitest guard (`app/api/edge-rate-limit-rule.test.ts`) fails if the exempt paths or the 300/60 s values drift from the contract file, if a cron in `vercel.json` is not exempt or its route disappears, or if this runbook's JSON differs from the contract. A new cron must be added to the rule and the contract. The webhook reads its whole body before verifying the signature, so floods there are not limited at the edge; this residual risk is accepted (spec: exempt).

## Commands

The repo is Yarn-only, so run the CLI through Yarn: `yarn dlx vercel@latest <args>`. Below, `vercel` means that. Select the team scope and link the project first (`vercel login`, `vercel link`).

- List rules: `vercel firewall rules list --expand`
- Create (disabled draft; the contract has no `active` field, so `--no-enable` keeps it off): `vercel firewall rules add --data "$(cat specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json)" --no-enable --yes`, then `vercel firewall publish`. Changes are staged as a draft until published.
- Enable (this is go-live: record the date and create the reminder first, see T008/T009): `vercel firewall rules enable "API per-IP flood guard"`, then `vercel firewall publish`.
- Traffic and log-only events: `vercel firewall traffic list --rule <rule-id> --since 7d`
- If `--data` rejects the `rateLimit` object, create the same rule with flags: `--condition '{"type":"path","op":"pre","value":"/api/"}' --condition '{"type":"path","op":"eq","value":"/api/cron/feedback-github-sync","neg":true}' --condition '{"type":"path","op":"eq","value":"/api/cron/feedback-retention","neg":true}' --condition '{"type":"path","op":"eq","value":"/api/cron/paddle-reconcile","neg":true}' --condition '{"type":"path","op":"eq","value":"/api/paddle/webhook","neg":true}' --action rate_limit --rate-limit-window 60 --rate-limit-requests 300 --rate-limit-keys ip --rate-limit-action log --yes`.

## Lifecycle

1. **Log-only (days 0 to 7)**: over-limit requests are served and logged.
2. **Day-7 review**: log-only mode records only requests over the 300/min limit, so only those are visible per IP. Enforce only if no legitimate IP (your own, partners, normal users, known shared-NAT, office or campus ranges) has over-limit events; also scan the top-IP list for heavy IPs on shared networks. Otherwise adjust threshold or exemptions (update the contract file, this runbook and the rule) and restart the 7-day window.
3. **Enforce**: `vercel firewall rules update "API per-IP flood guard" --rate-limit-action rate_limit --yes`, then `vercel firewall publish`. Update `rateLimit.action` to `rate_limit` in the contract file and this runbook.
4. **Post-enforce watch**: expect zero legitimate-user blocks in the following 14 days.

## Verify

Run the burst tests in `specs/007-edge-rate-limit-baseline/quickstart.md`: log-only burst served and logged; exempt paths never get a platform 429; a page route such as `/` is never limited; enforced burst gets about 300 normal responses, then 429s with no function invocations; a second IP is unaffected.

## Adjust

Edit the contract file first, then `vercel firewall rules update "API per-IP flood guard" --data "$(cat ...)" --yes` and `vercel firewall publish`. Keep this runbook's rule table in sync. The contract has no `active` field, so `update --data` should leave the on/off state alone, but run `vercel firewall rules inspect "API per-IP flood guard"` afterwards and confirm the rule is still enabled; if it is off, `vercel firewall rules enable "API per-IP flood guard"` and publish.

## Rollback

`vercel firewall rules disable "API per-IP flood guard"`, then `vercel firewall publish`. Or in the dashboard: Project, Firewall, Custom rules, switch the rule off and publish.

## Go-live record

| Item | Value |
|---|---|
| Plan name and eligibility outcome | _pending_ |
| Rule ID | _pending_ |
| Go-live date (log-only) | _pending_ |
| Enforce-by date (go-live + 7 days) | _pending_ |
| Reminder issue / schedule | _pending_ |
| Day-7 review outcome | _pending_ |
| Enforced on | _pending_ |
| Exempt-path and auth checks (after enforce) | _pending_ |
