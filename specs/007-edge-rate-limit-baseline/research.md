# Research: Edge rate-limit baseline

Sources: Vercel docs (WAF custom rules, Firewall CLI `vercel firewall rules`, Firewall REST API, Terraform provider), checked 2026-12-21.

## R1. Rule mechanism

- **Decision**: One custom WAF rule with action `rate_limit`: fixed window 60 s, 300 requests, key `ip`.
- **Rationale**: The `rate_limit` action supports a configurable follow-up action on exceed: `log`, `deny`, `challenge`, or `rate_limit` itself (the CLI default; returns the platform's 429 response, while `deny` is a block response with a different status). That lets the live rule switch from `deny` (403) to `rate_limit` (429) with a one-field change and no rule recreation (FR-001, FR-002, FR-012). A log-only phase is not used (Clarification Q4, R4).
- **Alternatives**: `@vercel/firewall` `checkRateLimit()` in app code (runs after the function starts, so it does not stop invocations; contradicts FR-002). `vercel.json` `routes` with `mitigate` (only `deny` and `challenge` are supported there, no `log`, no rate-limit window; cannot do log-only).

## R2. Algorithm

- **Decision**: `fixed_window` (default).
- **Rationale**: Coarse flood guard; simplest to reason about; spec asks for "300 per minute".
- **Alternatives**: `token_bucket` (smoother, harder to verify with a simple 301-requests test).

## R3. Path scope and exemptions (Clarification Q1)

- **Decision**: Single rule; conditions AND-ed: path prefix `/api/`; NOT path equals each of the three exact cron paths (`/api/cron/feedback-github-sync`, `/api/cron/feedback-retention`, `/api/cron/paddle-reconcile`, matching `vercel.json`; exact paths so unknown `/api/cron/*` paths stay limited); NOT path equals `/api/paddle/webhook`. Auth paths (`/api/auth/*`) remain covered.
- **Rationale**: Negated conditions (`neg: true`) inside the same rule need no second `bypass` rule, so the plan's rule quota is only 1. Prefix `/api/` (trailing slash) avoids matching `/apixyz`.
- **Alternatives**: separate `bypass` rule (extra quota use; bypass-rule support per plan unverified; ordering/priority risk); no exemption (rejected in Clarification Q1).

## R4. Rollout (Clarification Q4, supersedes the log-only plan)

- **Decision**: The existing enabled rule `API baseline` (`rule_api_baseline_7dcx9i`) is updated in place with `rules update "API baseline" --data ...` and published. Its over-limit action becomes `rate_limit` (platform 429) instead of Deny (403). No log-only phase.
- **Rationale**: The rule already enforces on the Hobby plan, which has a single rate-limit slot. A log-only phase would remove protection that exists today and may not be allowed on the plan. The update only removes blocks (exemptions added, path match narrowed, 403 becomes 429), so it cannot create new false positives and a pre-update traffic review is not a precondition. Per-rule traffic is not available on Hobby: the CLI `traffic list` fails with "Observability Plus is required" and the dashboard rule Traffic page shows "Error loading data" (2026-12-21).
- **Alternatives**: log-only trial (rejected: loses protection, unverified on Hobby); delete and recreate (rejected: gap in protection); add a second rule (impossible on Hobby, one slot).

## R5. Plan eligibility (Clarification Q3, FR-008)

- **Decision**: Confirmed from the dashboard on 2026-12-21: Hobby plan, one rate-limit rule allowed, held by the existing enabled rule `API baseline`. The rule is updated in place (R4). If it cannot be updated, stop per Q3 and leave it unchanged.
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
