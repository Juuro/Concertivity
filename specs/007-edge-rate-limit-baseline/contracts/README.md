# Contracts

`firewall-rule.json` is the target definition of the existing rule `API baseline`, applied by updating it in place (Clarification Q4). Field names follow the Vercel Firewall REST/CLI `--data` payload. The only differences from the rule as seen on 2026-12-21 are the four exemptions (three exact cron paths, `/api/paddle/webhook`) and the over-limit action `rate_limit` (platform 429) instead of Deny (403).

There is no application API contract: allowed requests are unchanged (FR-010). Rejected requests get the platform's rate-limit response (HTTP 429), not the app's `rate_limited` body from ADR 0004.

## Untested: CLI `--data` update (T007 was done in the dashboard)

The shape of this file matches what `rules inspect --json` printed for the live rule on 2026-12-21 (`action.mitigate.action: rate_limit`, with `rateLimit` holding `action`, `algo`, `keys`, `limit`, `window`; see the runbook Record). What is still unconfirmed is whether `rules update --data` accepts it: the 2026-12-21 update was made in the dashboard editor. If you use `rules update --data` later (adjust, rollback), after it run `vercel firewall rules inspect "API baseline" --json` and record in the runbook whether the limit (300), window (60 s), keys (`ip`) and over-limit action (`rate_limit`) were accepted; if not, update with the flag form from the runbook. The contract deliberately has no `active` field, so applying it with `rules update --data` cannot carry a value that switches the live rule off. After any `rules update --data`, run `rules inspect` and confirm the rule is still enabled.

## CLI verification (T002)

Checked against `yarn dlx vercel@latest firewall rules add --help` (vercel 69.6.0, 2026-12-21): the `--data` example uses `name`, `conditionGroup[].conditions[]` (`type`, `op`, `value`, `neg`) and `action.mitigate.action`, which this file matches. The `mitigate.rateLimit` sub-object is not shown in the CLI help examples; its field names come from the REST/SDK docs. If `--data` rejects it, use the equivalent flag form in `docs/runbooks/edge-rate-limit.md` (`--rate-limit-window 60 --rate-limit-requests 300 --rate-limit-keys ip --rate-limit-action rate_limit`). Rule changes are staged as a draft; run `firewall publish` to make them live.
