# Quickstart: validate the edge rate-limit baseline

Prerequisites: current Vercel CLI via `yarn dlx vercel@latest` (repo is Yarn-only; read every `vercel ...` below as `yarn dlx vercel@latest ...`), team scope selected, project linked, permission to edit Firewall.

The rule `API baseline` (`rule_api_baseline_7dcx9i`) already exists and enforces (Clarification Q4), so this guide updates it in place; it never adds a rule and never disables the guard.

1. **Inspect and review (FR-008, T003)**: `vercel firewall rules inspect "API baseline" --json`; paste the output in the runbook Record. Review the rule's traffic for the last 7 days in the dashboard (Firewall, Traffic or Overview, filtered to the rule) for blocked legitimate IPs and record the result. The CLI `vercel firewall traffic list` fails on Hobby ("Observability Plus is required"), so use the dashboard.
2. **Update in place (T007)**: `vercel firewall rules update "API baseline" --data "$(cat specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json)" --yes`, then `vercel firewall publish` (changes are staged as drafts). Run `rules inspect` again: still enabled, matches the contract. Record whether `--data` accepted the `rateLimit` object; if it did not, use the flag form from the runbook.
3. **Exemption check (SC-002, T013)**: burst 400 requests at `/api/cron/paddle-reconcile` and `/api/paddle/webhook`; expect 401/400/405 from the app (never a platform 429 or 403) and no firewall events for the rule. Walk through sign-in, sign-out and an OAuth callback; expect success.
4. **Enforcement check (SC-001, T016)**: from one IP run 400 requests in under a minute against a cheap route, e.g. `for i in $(seq 400); do curl -s -o /dev/null -w "%{http_code}\n" https://<prod-host>/api/bands/search?q=a; done | sort | uniq -c`. Expect about 300 normal responses, then 429s (not 403); function logs show no invocations for the 429s. A page route such as `/` from that IP is still served (FR-007). A second IP is unaffected (FR-003).
5. **Preview check (T025)**: repeat step 4 against a preview deployment URL and record whether the rule applies.
6. **Rollback**: restore the pre-update definition from the runbook Record with `vercel firewall rules update "API baseline" --data ...` and publish. Disabling the rule removes edge protection and is a last resort.
