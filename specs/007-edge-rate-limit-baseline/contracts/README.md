# Contracts

`firewall-rule.json` is the intended rule definition (log-only stage). Field names follow the Vercel Firewall REST/CLI `--data` payload; confirm the exact schema with `vercel firewall rules add --help` on the upgraded CLI before use. Enforcement stage changes only `rateLimit.action` from `log` to `rate_limit`.

There is no application API contract: allowed requests are unchanged (FR-010). Rejected requests get the platform's rate-limit response (HTTP 429), not the app's `rate_limited` body from ADR 0004.

## Open: `--data` schema (T003)

The `mitigate.rateLimit` object is unconfirmed against the CLI. At T003, run the documented create command with `--no-enable`, record in the runbook Go-live record whether `--data` accepted the `rateLimit` object (limit 300, window 60, action `log`) by inspecting `vercel firewall rules inspect "API per-IP flood guard" --json`; if not, recreate with the flag form from the runbook. The contract deliberately has no `active` field: `--no-enable`, `rules enable` and `rules disable` control that, so applying the contract with `rules update --data` on a live rule cannot carry an `active` value that switches it off. After any `rules update --data`, run `rules inspect` and confirm the rule is still enabled.

## CLI verification (T002)

Checked against `yarn dlx vercel@latest firewall rules add --help` (vercel 69.6.0, 2026-12-21): the `--data` example uses `name`, `conditionGroup[].conditions[]` (`type`, `op`, `value`, `neg`) and `action.mitigate.action`, which this file matches. The `mitigate.rateLimit` sub-object is not shown in the CLI help examples; its field names come from the REST/SDK docs. If `--data` rejects it, use the equivalent flag form in `docs/runbooks/edge-rate-limit.md` (`--rate-limit-window 60 --rate-limit-requests 300 --rate-limit-keys ip --rate-limit-action log`). Rule changes are staged as a draft; run `firewall publish` to make them live.
