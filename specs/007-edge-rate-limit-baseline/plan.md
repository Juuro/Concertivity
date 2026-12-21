# Implementation Plan: Edge rate-limit baseline for API traffic

**Branch**: `007-edge-rate-limit-baseline` | **Date**: 2026-12-21 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/007-edge-rate-limit-baseline/spec.md`

## Summary

Add one Vercel Firewall custom rule: `rate_limit`, fixed window 60 s, 300 requests, keyed on client IP, scoped to `/api/` with the three exact cron paths and `/api/paddle/webhook` excluded. The project already has an enabled enforcing rule (`API baseline`, Deny 403, no exemptions) in the plan's only rate-limit slot, so the rule is updated in place (exemptions added, over-limit action `rate_limit` for a platform 429) with no log-only phase (Clarification Q4). This is configuration plus documentation; no application code or schema changes. Deliverables: the rule definition (`contracts/firewall-rule.json`), an operator doc `docs/runbooks/edge-rate-limit.md` (rule, verify, rollback, record). Activation needs a human with Firewall access (issue is `ready-for-human`).

## Technical Context

**Language/Version**: N/A (no code). Docs in Markdown; rule as JSON.

**Primary Dependencies**: Vercel Firewall (WAF custom rules, rate-limit action); Vercel CLI with `firewall` subcommand (installed 64.3.1 is outdated, upgrade needed).

**Storage**: N/A. Rule lives in Vercel project config.

**Testing**: Manual burst tests per `quickstart.md`. A Vitest test is not applicable (no code). Optional: a small Vitest check that `contracts/firewall-rule.json` exempts the paths that exist under `app/api/cron/` and `app/api/paddle/webhook` (guards against a renamed route silently losing its exemption).

**Target Platform**: Vercel production (and preview, project-level rule).

**Project Type**: web-service (Next.js App Router); ops/config feature.

**Performance Goals**: No added latency for allowed traffic; excess traffic stopped before function invocation.

**Constraints**: Hobby plan, one rate-limit rule slot, already used by the existing `API baseline` rule (FR-008, Q4). Rate limits are not expressible in `vercel.json`, so CLI/dashboard/API is the only path. Exempt paths rely on in-app auth.

**Scale/Scope**: One rule, one project.

## Constitution Check

*GATE: passes before Phase 0 and after Phase 1.*

| Principle | Result |
|-----------|--------|
| I. Security/Privacy | Pass. Adds abuse protection for unauthenticated/expensive endpoints. Exempt endpoints keep their own checks: cron routes validate `CRON_SECRET`; webhook route reads and verifies the `paddle-signature` header (confirmed in `app/api/paddle/webhook/route.ts`). The firewall stores request metadata (IP) already processed by Vercel as host; no new sub-processor. |
| II. Data integrity | N/A, no data change. |
| III. Type-safe server-first | N/A, no code. Yarn rule: Vercel CLI is installed globally, not through the repo's package manager. |
| IV. UI | N/A. |
| V. Stateless/scalable | Pass. Edge limiter is shared state held by the platform, not by instances; directly supports "public/expensive endpoints MUST have abuse protection". |
| VI. External APIs | Pass/indirect. Protects paid upstreams (Groq, Setlist.fm) from floods. |
| VII. Tested, flag-gated | Pass with note: no feature flag (ops control is the rule's own enable/disable). Manual verification plus optional path-consistency test. |
| Technical constraints | Security headers/CSP untouched. No new env vars. |
| Workflow | Spec-kit followed. ADR 0004 already records the decision; no new ADR. |

**Impact statements** (constitution workflow rule): Security/privacy: positive, no new data. Data model: none. Concurrency/caching: platform-held counters, no cache change. External APIs: none added; indirect protection.

No violations, Complexity Tracking not needed.

## Project Structure

### Documentation (this feature)

```text
specs/007-edge-rate-limit-baseline/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── README.md
│   └── firewall-rule.json
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
docs/runbooks/edge-rate-limit.md        # new: operator doc (FR-009, FR-011, FR-013)
specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json  # source of truth for rule
# optional guard test
app/api/__tests__/edge-rate-limit-rule.test.ts   # asserts exempt paths map to real route dirs
```

**Structure Decision**: No `src/` changes. A new `docs/runbooks/` directory is acceptable since `docs/` holds ADRs and agent docs only; alternative is `docs/edge-rate-limit.md` (decide in tasks, default runbooks).

## Phases

- **Phase 0 (research.md)**: done. Resolved: rule mechanism, exemptions via negated conditions, update-in-place lifecycle (Q4), preview coverage, tooling. Open item: plan eligibility, human-verified in quickstart step 1.
- **Phase 1**: data-model.md, contracts/, quickstart.md done.

## Risks

- Plan lacks rate-limit rules or quota: stop per Q3.
- CLI `firewall` command schema differs from `contracts/firewall-rule.json`: adjust JSON before use; keep contract file the source of truth.
- Fixed-window edge effects allow up to ~600 in a short span across a window boundary: acceptable for a coarse guard.
- Exempt paths are unlimited at the edge: depends on in-app secret/signature checks.
