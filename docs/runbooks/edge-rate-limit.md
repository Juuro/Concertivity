# Runbook: edge rate-limit baseline for `/api/*`

Feature spec: `specs/007-edge-rate-limit-baseline/` · Issue: #452 · Decision: [ADR 0004](../adr/0004-shared-rate-limit-store.md) (Accepted)

**Status**: The rule already exists and is enforcing. It is the Vercel firewall rule `API baseline` (`rule_api_baseline_7dcx9i`) on the Hobby plan, which is the plan's only rate-limit slot. As seen in the dashboard on 2026-12-21 it was: path starts with `/api`, fixed window, 60 s, 300 requests, key IP address, action Deny (403), no exemptions in the visible part. Decision (spec Clarification Q4): keep it enforcing, update it in place to the definition below (exemptions for cron and webhook, platform 429 instead of 403), and skip a log-only phase. The update was made on 2026-12-21 (in the dashboard editor) and checked with `rules inspect` and burst tests; the rule matches the definition below and enforces. The auth-flow check, a second-IP check and the function-log check are still open. See the Record. The 14-day watch ends on 2027-01-04.

## Purpose

A coarse per-IP flood guard that stops abusive API volume at the Vercel edge, before any function runs. It is the **baseline layer** from ADR 0004. Per-user limits, per-endpoint policies, the shared counter store and the app's `rate_limited` 429 body are separate work (sibling issues); this rule does not replace them and does not change responses for allowed requests.

## Rule definition

Source of truth: `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json` (copy below must match).

| Setting | Value |
|---|---|
| Name | `API baseline` (existing rule, updated in place) |
| Scope (all must match) | path starts with `/api/`; path is **not** one of the three exact cron paths (`/api/cron/feedback-github-sync`, `/api/cron/feedback-retention`, `/api/cron/paddle-reconcile`); path is **not** `/api/paddle/webhook` |
| Limit | 300 requests per 60 s window, fixed window |
| Key | client IP |
| Over-limit action | `rate_limit` (platform HTTP 429; the old rule used Deny, HTTP 403) |
| Environments | Project-level rule: applies to production and preview deployments (verified 2026-12-21, task T025) |

```json
{
  "name": "API baseline",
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
      "rateLimit": { "algo": "fixed_window", "window": 60, "limit": 300, "keys": ["ip"], "action": "rate_limit" }
    }
  }
}
```

Plan eligibility (FR-008): confirmed. The project is on Hobby, which allows one rate-limit rule; `API baseline` already holds that slot, so no second rule can be added and the existing one is updated in place. Do not add a rule with `rules add`. Before the update, inspect the live rule (`vercel firewall rules inspect "API baseline" --json`) and keep a copy of the definition in the Record below, so it can be restored. If the plan or CLI refuses to update the rule (for example `--data` rejects the `rateLimit` object), use the flag form in Commands; if that also fails, stop, record the finding here and on #452, and leave the existing rule as it is. Do not add an in-app substitute.

## Exempt paths

| Path | Why exempt | Own protection (verified in code) |
|---|---|---|
| `/api/cron/feedback-github-sync`, `/api/cron/feedback-retention`, `/api/cron/paddle-reconcile` (exact, as in `vercel.json`) | Vercel Cron calls, system to system | Each route requires `Authorization: Bearer $CRON_SECRET` (`app/api/cron/*/route.ts`) |
| `/api/paddle/webhook` | Paddle retry bursts after an outage can exceed 300/min from few IPs | `paddle-signature` header verified before processing (`app/api/paddle/webhook/route.ts`) |

Auth paths (`/api/auth/*`) are **not** exempt. At normal use they should stay far below 300/min per IP, but many users behind one shared address (office, university, mobile carrier NAT) share one bucket, so sign-in and OAuth callbacks could be throttled. The auth-flow check (T014) is still pending; if blocks show up in the 14-day watch, exempt `/api/auth/callback/` and record it. A Vitest guard (`app/api/edge-rate-limit-rule.test.ts`) fails if the exempt paths or the 300/60 s values drift from the contract file, if a cron in `vercel.json` is not exempt or its route disappears, or if this runbook's JSON differs from the contract. A new cron must be added to the rule and the contract. The webhook reads its whole body before verifying the signature, so floods there are not limited at the edge; this residual risk is accepted (spec: exempt).

## Commands

The repo is Yarn-only, so run the CLI through Yarn: `yarn dlx vercel@latest <args>`. Below, `vercel` means that. Use the current CLI: an old one (64.3.1 was checked) has `rules edit` and `rules reorder` instead of `rules update` and `rules move`, and fails with "Please specify a valid subcommand" on `rules update`. Select the team scope and link the project first (`vercel login`, `vercel link`).

- List and inspect: `vercel firewall rules list --expand`, `vercel firewall rules inspect "API baseline" --json`
- Update in place (**untested**: the 2026-12-21 update was made in the dashboard editor, so whether `--data` and `--enable` are accepted for this rule is unverified; try it with `rules inspect` before and after, and use the dashboard editor if it fails. `--data` replaces the whole rule and the contract has no `active` field, so `--enable` keeps it on explicitly): `vercel firewall rules update "API baseline" --data "$(cat specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json)" --enable --yes`, then `vercel firewall publish`. Changes are staged as a draft until published; the rule keeps enforcing until the draft is published. Afterwards run `rules inspect` again and confirm the rule is still enabled and matches the contract; if it is off, `vercel firewall rules enable "API baseline"` and publish.
- Traffic and blocks: Per-rule traffic is not available on Hobby: the CLI `traffic list` fails with "Observability Plus is required" and the dashboard rule Traffic page shows "Error loading data" (2026-12-21). Use the dashboard Firewall Overview and Logs where they show data, and user reports. Do not upgrade the plan for this feature.
- If `--data` rejects the `rateLimit` object, update with flags: `vercel firewall rules update "API baseline" --condition '{"type":"path","op":"pre","value":"/api/"}' --condition '{"type":"path","op":"eq","value":"/api/cron/feedback-github-sync","neg":true}' --condition '{"type":"path","op":"eq","value":"/api/cron/feedback-retention","neg":true}' --condition '{"type":"path","op":"eq","value":"/api/cron/paddle-reconcile","neg":true}' --condition '{"type":"path","op":"eq","value":"/api/paddle/webhook","neg":true}' --action rate_limit --rate-limit-window 60 --rate-limit-requests 300 --rate-limit-keys ip --rate-limit-action rate_limit --enable --yes`, then publish.

## Lifecycle

1. **Before the update** (done 2026-12-21; per-rule traffic was unavailable on Hobby): look for blocked legitimate IPs where the plan allows it (best effort, see Commands) and record the result below, or "unavailable on Hobby". This is not a precondition: the update only removes blocks (exemptions added, path narrowed, 403 becomes 429), so it cannot block anyone the old rule let through.
2. **Update in place and publish**: protection stays on throughout, so there is no gap on `/api/`.
3. **Verify** (below), including cron, webhook and auth checks.
4. **Watch for 14 days** (from 2026-12-21 to 2027-01-04): expect zero legitimate-user blocks; review the rule's traffic and any user reports (task T024).

## Verify

Run the burst tests in `specs/007-edge-rate-limit-baseline/quickstart.md`: exempt paths never get a platform 429; a page route such as `/` is never limited; a burst on a normal API route gets about 300 normal responses, then 429s with no function invocations; a second IP is unaffected.

## Adjust

Edit the contract file first, then apply it with the update command above (untested, see Commands) or the dashboard editor, and publish. Keep this runbook's rule table in sync, and re-check that the rule is still enabled.

## Rollback

Restoring the pre-update definition brings back the 403 deny and drops the cron and webhook exemptions, so Paddle retry bursts could be denied again; do it only if the new rule itself is the problem, and re-add the exemptions as soon as possible. Restore the pre-update definition recorded below, in the dashboard editor (tested path) or with `vercel firewall rules update "API baseline" --data ...` (untested; drop the read-only `id`, `valid` and `validationErrors` fields and keep the rule enabled), and publish. To switch the guard off entirely (this removes edge protection): `vercel firewall rules disable "API baseline"` and publish, or in the dashboard Project, Firewall, Custom rules, turn the rule off and publish.

## Record

| Item | Value |
|---|---|
| Plan and eligibility | Hobby; one rate-limit rule allowed; existing `API baseline` holds it (2026-12-21) |
| Rule ID | `rule_api_baseline_7dcx9i` |
| Definition before the update | Captured with `rules inspect --json` on 2026-12-21 (JSON below): one condition, path starts with `/api` (no trailing slash), no exemptions; `rate_limit` with fixed window, 60 s, 300 requests, key IP, over-limit action `deny` (403); enabled, valid. Rollback copy. |
| Pre-update traffic review (legitimate blocks) | Per-rule traffic unavailable on Hobby (CLI needs Observability Plus; dashboard rule Traffic page shows "Error loading data", 2026-12-21). Not a precondition. |
| Updated on | 2026-12-21. `rules inspect --json` afterwards showed the contract definition exactly: `active: true`, `valid: true`, path `pre /api/` plus four negated `eq` exemptions (the three cron paths and `/api/paddle/webhook`), fixed window 60 s, 300 requests, key `ip`, over-limit action `rate_limit`. Whether the change was already published (not just a draft) is confirmed by the burst check below. |
| Exempt-path and auth checks after the update | 2026-12-21, 400 requests each from one IP, production host. Enforcement (T016, `/api/bands/search?q=a`): 301 x 200, 95 x 429, no 403, so the over-limit response is the platform 429. Exemptions (T013): `/api/cron/paddle-reconcile` 394 x 401 (the app's own rejection, no secret sent); `/api/paddle/webhook` 359 x 405 (GET on a POST route), so neither path got a platform 429 or 403 past 300 requests. This shows the paths are not limited; it does not show that real POST deliveries are accepted, and a POST burst was not run. Some requests in each run returned no HTTP code (000: curl got no HTTP response, 6 on the cron path and 41 on the webhook; the cause was not investigated, most likely client-side connection limits from 20 parallel curls, but not proven). Re-run 2026-12-22 (400 requests each, 10 parallel, production host): `/api/paddle/webhook` POST 398 x 503 (the app's own "Paddle is not configured" response, so the exemption holds for POST), `/api/cron/feedback-github-sync` 381 x 401, `/api/cron/feedback-retention` 350 x 401; no platform 429 or 403, and the Vercel request log shows `wafAction` allow for the cron path. The 000 results stay unexplained (2, 19 and 50 per run). Enforcement again: 500 requests with 25 parallel gave 370 x 200, 123 x 429, 7 x 000, and the request log shows the 123 x 429 with `wafAction` rate_limit, a platform block before the app. A slower burst of 420 requests with 10 parallel stayed under the window and got 386 x 200 and no 429; the limit counts per 60 s, so bursts must finish within a minute. Hobby keeps runtime logs for well under an hour, so the function-log check is read from the request log only: the 429s are platform `rate_limit` actions; a per-invocation count was not obtained. Not yet checked: auth flows (T014), a second IP, a page route from the limited IP on production (done on a preview, see the next rows), and a real Vercel Cron run (its logs are outside the Hobby retention). |
| `--data` accepted the `rateLimit` object | Not confirmed: the rule was edited in the dashboard editor on 2026-12-21 (screenshot), so the CLI `--data` path is untested. The contract JSON matches the stored shape. |
| Preview deployments covered | Yes (2026-12-21). 400 requests at `/api/bands/search?q=a` on a preview deployment URL: 299 x 200 then 98 x 429 (3 x 000 client-side). Right after, from the limited IP, the same API route still returned 429 while the page route `/` returned 200 (FR-007). Function-log check for the 429s was inconclusive (the CLI returned only 14 records for 30 minutes, so it is sampled or filtered); not verified. Second IP not tested (no second network available). |
| 14-day watch outcome | _pending_ |
| Second-person runbook dry run (time) | _pending_ |

### Definition before the update (rollback copy, `rules inspect --json`, 2026-12-21)

```json
{
  "action": {
    "mitigate": {
      "action": "rate_limit",
      "actionDuration": null,
      "rateLimit": {
        "action": "deny",
        "algo": "fixed_window",
        "keys": ["ip"],
        "limit": 300,
        "window": 60
      },
      "redirect": null
    }
  },
  "active": true,
  "conditionGroup": [
    {
      "conditions": [{ "op": "pre", "type": "path", "value": "/api" }]
    }
  ],
  "id": "rule_api_baseline_7dcx9i",
  "name": "API baseline",
  "valid": true,
  "validationErrors": null
}
```

The update narrows the path match from `/api` to `/api/` (so a path such as `/apix` is no longer matched) and adds the four exemptions. To roll back, re-apply this definition with `rules update "API baseline" --data ...` (drop `id`, `valid` and `validationErrors`) and publish.
