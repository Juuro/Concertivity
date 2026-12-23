---

description: "Task list for edge rate-limit baseline"
---

# Tasks: Edge rate-limit baseline for API traffic

**Input**: Design documents from `/specs/007-edge-rate-limit-baseline/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/firewall-rule.json, quickstart.md

**Revised 2026-12-21 (Clarification Q4)**: the Hobby project already has an enabled enforcing rule `API baseline` (`rule_api_baseline_7dcx9i`, Deny 403, 300/60 s per IP, no exemptions). The plan is to keep it enforcing and update it in place (exemptions, platform 429). The log-only phase and 7-day reminder are dropped; their tasks are listed under "Superseded" and kept for ID stability.

**Tests**: No application code changes, so no test-first tasks. One small Vitest guard (T006, T026) keeps the rule contract, the runbook copy and the real routes in sync. Everything else is verified manually per `quickstart.md`.

**Organization**: By user story. Tasks marked **(HUMAN)** need Vercel dashboard/CLI access with Firewall permission (issue #452 is `ready-for-human`); an agent prepares the inputs and the human runs them.

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [ ] T001 (HUMAN) Use the current Vercel CLI without installing it through npm (repo rule: Yarn only): run `yarn dlx vercel@latest login`, select the team scope, run `yarn dlx vercel@latest link` in the repo root, and confirm `yarn dlx vercel@latest firewall rules list` works. In all later tasks and the quickstart, read `vercel ...` as `yarn dlx vercel@latest ...` (or an already-installed up-to-date global `vercel`).
- [X] T002 Check `contracts/firewall-rule.json` field names against `vercel firewall rules add --help` and `vercel firewall rules add --data` schema on the upgraded CLI; fix `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json` if they differ (it stays the source of truth).

## Phase 2: Foundational (blocks all stories)

**Gate: the existing rule can be inspected and updated (FR-008, Clarification Q3 and Q4).** If this phase fails, STOP; the existing rule stays as it is.

- [X] T012 Create `docs/runbooks/edge-rate-limit.md` skeleton with sections: Purpose, Rule definition, Exempt paths, Record, Verify, Adjust, Rollback (filled in Phase 6).
- [X] T003 (HUMAN) (the inspect output was captured on 2026-12-21 and is in the runbook Record) Run `vercel firewall rules inspect "API baseline" --json` and paste the full output into the "Definition before the update" row of the runbook Record (this is the rollback copy). Then, best effort, look for legitimate IPs blocked with 403 in the dashboard Firewall Overview or Logs and record the result in the "Pre-update traffic review" row. Per-rule traffic is not available on Hobby: the CLI `traffic list` fails with "Observability Plus is required" and the dashboard rule Traffic page shows "Error loading data" (2026-12-21). If nothing usable is available, write "unavailable on Hobby" in that row and go on: it is not a precondition, because the update only removes blocks. Do not run `rules add`: the Hobby plan's single rate-limit slot is already used.
- [ ] T004 If the existing rule cannot be inspected or updated (plan restriction, or both the `--data` and the flag form in the runbook are rejected): write the finding to `docs/runbooks/edge-rate-limit.md` (Status), comment it on issue #452, leave the existing rule unchanged and end the feature. No in-app fallback, no upgrade proposal.
- [X] T005 [P] Confirm exempt paths keep in-app protection (read-only): `app/api/cron/*/route.ts` check `CRON_SECRET`; `app/api/paddle/webhook/route.ts` verifies `paddle-signature`. Note result in `docs/runbooks/edge-rate-limit.md` "Exempt paths" section.
- [X] T006 [P] Add Vitest guard `app/api/edge-rate-limit-rule.test.ts`: read `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json`; assert the `neg` path conditions are the exact cron paths and `/api/paddle/webhook`, that every cron `path` in `vercel.json` is exempt and has a `route.ts`, that `app/api/paddle/webhook/route.ts` exists, and that threshold is 300, window 60, keys `["ip"]`.

**Checkpoint**: live rule recorded; traffic review done or marked unavailable.

## Phase 3: User Story 3 - Update the existing rule in place (Priority: P1) 🎯 first live step

**Goal**: The enforcing rule gets the exemptions and the 429 response without any moment where `/api/` is unprotected.

**Independent Test**: After publishing, `rules inspect` shows the contract definition and the rule still enabled; exempt paths and a normal API route behave as in quickstart steps 3 and 4.

- [X] T007 [US3] (HUMAN) (done 2026-12-21 through the dashboard editor, not the CLI command below; `rules inspect` afterwards matched the contract and the bursts confirmed it is live; the CLI `--data` path stays untested) Update in place: `yarn dlx vercel@latest firewall rules update "API baseline" --data "$(cat specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json)" --enable --yes`, then `vercel firewall publish` (quickstart step 2). Run `rules inspect "API baseline" --json` and confirm it is still enabled and matches the contract (cron paths and webhook excluded, over-limit action `rate_limit`). If `--data` rejects the `rateLimit` object, use the flag form from the runbook and record that.
- [X] T008 [US3] After T007, fill the "Updated on", "`--data` accepted" rows of the runbook Record in `docs/runbooks/edge-rate-limit.md`.

## Phase 4: User Story 2 - Legitimate system callers not blocked (Priority: P1)

**Goal**: Exempt cron and webhook paths proven; auth flows proven under the rule.

**Independent Test**: Burst above 300/min against exempt paths never yields a platform 429 or 403; auth flows succeed.

- [ ] T013 [US2] (HUMAN) (done 2026-12-22 except a real Vercel Cron run: POST webhook 398 x 503 from the app, github-sync 381 x 401, retention 350 x 401, no platform 429 or 403, request log `wafAction` allow; results in the runbook Record; the per-rule "no events" part is unobservable on Hobby; the requests with no HTTP code are unexplained; a real Cron run falls outside Hobby log retention, check it at T024) Exemption check (quickstart step 3): burst 400 requests at `/api/cron/paddle-reconcile` and `/api/paddle/webhook`; expect app responses (401/400/405), never a platform 429 or 403; no events for the rule on those paths.
- [ ] T014 [US2] (HUMAN) Auth check: sign in, sign out, and complete one OAuth/session callback on production with the rule active; all succeed. Record results in the runbook.

## Phase 5: User Story 1 - Abusive volume blocked at the edge (Priority: P1)

**Goal**: Rule enforcing at 300/min per IP with the platform's 429 response.

**Independent Test**: Quickstart step 4.

- [ ] T016 [US1] (HUMAN) (partly done: 301 x 200 then 95 x 429 on 2026-12-21 and 370 x 200 then 123 x 429 on 2026-12-22, no 403, request log shows `wafAction` rate_limit for the 429s; page route from the limited IP served 200 on a preview; still open: a second IP, and a per-invocation function-log count, which Hobby retention does not allow) Verify enforcement (quickstart step 4): about 300 normal responses then HTTP 429s (not 403; if the status differs, correct FR-002 and the docs) from one IP; function logs show no invocations for the 429s; a second IP is unaffected (FR-003); a page route such as `/` from the blocked IP is still served (FR-007); allowed requests unchanged (FR-010).

## Phase 6: User Story 4 - Documented for the operator (Priority: P2)

**Goal**: Anyone can verify, adjust and roll back the rule from the docs.

**Independent Test**: A second person follows the runbook and confirms rule status and restores or disables it in under 10 minutes (SC-004).

- [X] T018 [US4] Fill `docs/runbooks/edge-rate-limit.md`: exact rule JSON (copy of `contracts/firewall-rule.json`), match scope, threshold/window/key, exempt paths and why (in-app secret/signature checks), preview coverage, plan and eligibility outcome (FR-008, SC-005), verify commands, adjust and rollback, CLI note (FR-009). Revised for Q4: adopt-and-update lifecycle, Record table.
- [X] T019 [P] [US4] State in the runbook that this is the baseline layer from ADR 0004 and that per-user and per-endpoint limits and the in-app `rate_limited` 429 body belong to sibling issues; link `docs/adr/0004-shared-rate-limit-store.md` (FR-011).
- [X] T020 [US4] Add a one-line pointer to the runbook from `docs/adr/0004-shared-rate-limit-store.md` under Consequences.

## Phase 7: Polish

- [X] T021 [P] Run `yarn lint` and `yarn test` (covers T006); fix any issue.
- [ ] T022 Tick the acceptance criteria on issue #452 (plan confirmed, rule active at 300/min per IP on `/api/*`, exempt paths verified, docs) and close it once T007 to T016 are done.

## Dependencies & Execution Order

- Phase 1 → Phase 2 (gate) → Phase 3 → Phases 4 and 5 (verification, in either order) → T022.
- Real-world order: T001 → T003 → T007 → T008 → T013, T014, T016, T025 → T022. T023 and T024 follow later.
- The rule is never disabled and never recreated: protection on `/api/` stays on throughout (SC-006).
- Docs tasks (T012, T018 to T021, T026, T027) are agent work and are done.

## Parallel Opportunities

- T013, T014, T016 and T025 are independent checks once T007 is published.
- T023 can happen any time after the runbook is final.

## Implementation Strategy

- **MVP**: T001, T003, T007: inspect, record, update in place. This adds the exemptions and the 429.
- **Increment 2**: T013, T014, T016 verification, then T022.
- **Increment 3**: T023 to T025 follow-ups.
- Stop at T004 if the existing rule cannot be updated.

## Phase 8: Convergence

- [ ] T023 (HUMAN) Have a second person who did not configure the rule follow `docs/runbooks/edge-rate-limit.md` to find the rule, confirm it is active and verify the exempt paths, then follow the Rollback steps on a throwaway copy or read them through; time it and record the result in the runbook Record, fixing any unclear step, per SC-004 and US4 independent test (partial)
- [ ] T024 (HUMAN) Fourteen days after T007, check for legitimate-user blocks (user reports, and the dashboard Firewall Overview if it shows data; per-rule traffic is unavailable on Hobby), and record the outcome in the runbook Record, per SC-003 (partial)
- [X] T025 (HUMAN) (done 2026-12-21, in the runbook Record) Burst-test a preview deployment URL for `/api/bands/search?q=a` after T007 and record in `docs/runbooks/edge-rate-limit.md` whether the rule applies to preview deployments, correcting the "Environments" row if it does not, per spec edge case "preview environments" and plan: research R7 (partial)
- [X] T026 Extend `app/api/edge-rate-limit-rule.test.ts` to parse the first json block in `docs/runbooks/edge-rate-limit.md` and assert it deep-equals `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json`, so the runbook copy cannot drift, per FR-009 (partial)
- [X] T027 Revise spec, plan, research, data-model, quickstart, runbook, contract and tasks for Clarification Q4 (existing enforcing rule kept, exemptions added, log-only phase dropped), and require the over-limit action `rate_limit` in the guard test.

## Superseded by Clarification Q4

- ~~T009~~ 7-day enforce reminder issue: no log-only phase, nothing to remind.
- ~~T010~~ Log-only burst check: replaced by T013 and T016.
- ~~T011~~ Day-7 log review: replaced by the best-effort pre-update check in T003.
- ~~T015~~ Switch to enforcing: the rule already enforces; the update is T007.
- ~~T017~~ Re-run exemption and auth checks after enforcing: T013 and T014 already run after T007.
