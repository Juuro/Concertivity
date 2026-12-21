# Quickstart: validate the edge rate-limit baseline

Prerequisites: current Vercel CLI via `yarn dlx vercel@latest` (repo is Yarn-only; read every `vercel ...` below as `yarn dlx vercel@latest ...`), team scope selected, project linked, permission to edit Firewall.

1. **Eligibility (FR-008)**: `vercel firewall rules list --expand`; if an existing rule already holds the plan's rate-limit slot, adopt it as the runbook describes instead of `add`, and confirm the plan accepts the `log` over-limit action. Create the rule disabled: `vercel firewall rules add --data "$(cat specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json)" --no-enable --yes`. Failure or quota error → stop, record finding (Q3).
2. **Activate in log-only**: `vercel firewall rules enable "API per-IP flood guard"`; run `vercel firewall publish` (rule changes are staged as drafts). Record go-live date and enforce-by date in `docs/`; create the 7-day reminder (FR-013).
3. **Log-only check (SC-001, story 3)**: from one IP run 400 requests in under a minute against a cheap route, e.g. `for i in $(seq 400); do curl -s -o /dev/null -w "%{http_code}\n" https://<prod-host>/api/bands/search?q=a; done | sort | uniq -c`. Expect all non-429. `vercel firewall traffic list --rule <id> --since 15m` shows the log events.
4. **Exemption check (SC-002)**: repeat the burst against `/api/cron/paddle-reconcile` and `/api/paddle/webhook`; expect 401/400/405 from the app (never the platform 429) and no firewall events for the rule. Walk through sign-in, sign-out and an OAuth callback; expect success.
5. **Day 7 review**: `vercel firewall traffic list --rule <id> --since 7d`. If no legitimate IP (own, partners, shared-NAT or office ranges) has over-limit events and the top-IP list shows no suspicious heavy shared IP: `vercel firewall rules update "API per-IP flood guard" --rate-limit-action rate_limit --yes` (publish if needed).
6. **Enforce check (SC-001)**: repeat step 3 from a throwaway IP/network; expect about 300 normal responses then 429s; function logs show no invocations for the 429s. Verify a second IP is unaffected (FR-003).
7. **Rollback**: `vercel firewall rules disable "API per-IP flood guard"`.
