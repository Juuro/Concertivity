# Research: Edge rate-limit baseline

Sources: Vercel docs (WAF custom rules, Firewall CLI `vercel firewall rules`, Firewall REST API, Terraform provider), checked 2026-12-21.

## R1. Rule mechanism

- **Decision**: One custom WAF rule with action `rate_limit`: fixed window 60 s, 300 requests, key `ip`.
- **Rationale**: The `rate_limit` action supports a configurable follow-up action on exceed: `log`, `deny`, `challenge`, or `rate_limit` itself (the CLI default; returns the platform's 429 response, while `deny` is a block response with a different status). That maps directly to FR-012 (log-only first, then enforce) with a one-field change, no rule recreation.
- **Alternatives**: `@vercel/firewall` `checkRateLimit()` in app code (runs after the function starts, so it does not stop invocations; contradicts FR-002). `vercel.json` `routes` with `mitigate` (only `deny` and `challenge` are supported there, no `log`, no rate-limit window; cannot do log-only).

## R2. Algorithm

- **Decision**: `fixed_window` (default).
- **Rationale**: Coarse flood guard; simplest to reason about; spec asks for "300 per minute".
- **Alternatives**: `token_bucket` (smoother, harder to verify with a simple 301-requests test).

## R3. Path scope and exemptions (Clarification Q1)

- **Decision**: Single rule; conditions AND-ed: path prefix `/api/`; NOT path equals each of the three exact cron paths (`/api/cron/feedback-github-sync`, `/api/cron/feedback-retention`, `/api/cron/paddle-reconcile`, matching `vercel.json`; exact paths so unknown `/api/cron/*` paths stay limited); NOT path equals `/api/paddle/webhook`. Auth paths (`/api/auth/*`) remain covered.
- **Rationale**: Negated conditions (`neg: true`) inside the same rule need no second `bypass` rule, so the plan's rule quota is only 1. Prefix `/api/` (trailing slash) avoids matching `/apixyz`.
- **Alternatives**: separate `bypass` rule (extra quota use; bypass-rule support per plan unverified; ordering/priority risk); no exemption (rejected in Clarification Q1).

## R4. Log-only observation (Clarification Q2)

- **Decision**: Create with `--rate-limit-action log`, then `rules update ... --rate-limit-action rate_limit` after 7 days (not `deny`: FR-002 and all checks expect 429; confirm the status code in T016). Observe via `vercel firewall traffic list --rule <id>` and the dashboard Firewall > Traffic view.
- **Rationale**: One rule lifecycle, same ID, documented in `docs/`.
- **Open**: Whether log events include enough detail to see "would-be blocked" IPs on the target plan; verify during activation (see quickstart step 3). Observation review criterion: log-only mode records only requests over 300/min, so no legitimate IP (own IPs, known partners, normal users, known shared-NAT, office or campus ranges) may have over-limit events, and the top-IP list is scanned for heavy shared-network IPs; any over-limit IP is investigated before enforcing. This settles the deferred "near threshold" item.

## R5. Plan eligibility (Clarification Q3, FR-008)

- **Decision**: Unverified by docs search; must be confirmed by a human with dashboard/CLI access before activation. Check: `vercel firewall rules list` (rule count), try `rules add --no-enable`. If it fails or quota is full, stop per Q3.
- **Rationale**: Issue already notes the Vercel MCP returned 404 on firewall config; plan limits for rate-limit rules vary by plan and change over time, so docs memory is not authoritative.

## R6. Tooling

- **Decision**: Create the rule through the Vercel CLI (`vercel firewall rules add --data ...`), then `vercel firewall publish` if a draft step is needed; fall back to the dashboard. Store the exact rule JSON in `docs/`.
- **Note**: Installed CLI is 64.3.1 (session notice says 69.6.1 is current). The `firewall` subcommand may not exist in the old version; upgrading CLI is a prerequisite (human action).
- **Alternatives**: Terraform (`vercel_firewall_config`): adds a new tool the repo does not use; rejected. Rule-as-code in the repo: not supported for rate limits in `vercel.json`.

## R7. Preview environments (deferred item from clarify)

- **Decision**: Firewall rules are project-level and apply to production and preview deployments on the project's domains alike. Document that preview deployments are subject to the same rule; no environment-specific scoping.
- **Rationale**: Simplest; previews get the same guard. Confirm during activation.

## R8. Exempt-path risk acknowledgement

- **Decision**: The three cron paths and `/api/paddle/webhook` are unlimited at the edge. Their protection stays in-app (cron bearer secret, Paddle signature verification). Plan tasks include confirming those checks exist and are tested (read-only check, no code change expected).
