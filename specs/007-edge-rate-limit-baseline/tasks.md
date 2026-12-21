---

description: "Task list for edge rate-limit baseline"
---

# Tasks: Edge rate-limit baseline for API traffic

**Input**: Design documents from `/specs/007-edge-rate-limit-baseline/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/firewall-rule.json, quickstart.md

**Tests**: No application code changes, so no test-first tasks. One small Vitest guard (T006) keeps the rule's exempt paths in sync with real routes. Everything else is verified manually per `quickstart.md`.

**Organization**: By user story. Tasks marked **(HUMAN)** need Vercel dashboard/CLI access with Firewall permission (issue #452 is `ready-for-human`); an agent prepares the inputs and the human runs them.

## Format: `[ID] [P?] [Story] Description`

## Phase 1: Setup

- [ ] T001 (HUMAN) Use the current Vercel CLI without installing it through npm (repo rule: Yarn only): run `yarn dlx vercel@latest login`, select the team scope, run `yarn dlx vercel@latest link` in the repo root, and confirm `yarn dlx vercel@latest firewall rules list` works. In all later tasks and the quickstart, read `vercel ...` as `yarn dlx vercel@latest ...` (or an already-installed up-to-date global `vercel`).
- [X] T002 Check `contracts/firewall-rule.json` field names against `vercel firewall rules add --help` and `vercel firewall rules add --data` schema on the upgraded CLI; fix `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json` if they differ (it stays the source of truth).

## Phase 2: Foundational (blocks all stories)

**Gate: plan eligibility (FR-008, Clarification Q3).** If this phase fails, STOP; do not continue to Phase 3.

- [X] T012 Create `docs/runbooks/edge-rate-limit.md` skeleton with sections: Purpose, Rule definition, Exempt paths, Go-live record, Verify, Adjust, Rollback (filled in Phase 6). Needed by T004, T005, T008.
- [ ] T003 (HUMAN) Run `vercel firewall rules list --expand` first; if an existing rule already occupies the rate-limit slot, adopt it per the runbook (Plan eligibility paragraph) instead of adding. Otherwise run `vercel firewall rules add --data "$(cat specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json)" --no-enable --yes` (quickstart step 1). Confirm the rule is created disabled, record current rule count and the plan name, and run `vercel firewall rules inspect "API per-IP flood guard" --json` to confirm the 300 / 60 s / `log` rate-limit settings were accepted from `--data`; if not, recreate it with the flag form in the runbook and record that in the Go-live record.
- [ ] T004 If T003 fails (plan does not allow rate-limit rules, or quota full): write the finding to `docs/runbooks/edge-rate-limit.md` (status "Not configured: <reason>"), comment it on issue #452, and end the feature. No in-app fallback, no upgrade proposal.
- [X] T005 [P] Confirm exempt paths keep in-app protection (read-only): `app/api/cron/*/route.ts` check `CRON_SECRET`; `app/api/paddle/webhook/route.ts` verifies `paddle-signature`. Note result in `docs/runbooks/edge-rate-limit.md` "Exempt paths" section (created in T012).
- [X] T006 [P] Add Vitest guard `app/api/edge-rate-limit-rule.test.ts`: read `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json`; assert the `neg` path conditions are the exact cron paths and `/api/paddle/webhook`, that every cron `path` in `vercel.json` is exempt and has a `route.ts`, that `app/api/paddle/webhook/route.ts` exists, and that threshold is 300, window 60, keys `["ip"]`.

**Checkpoint**: rule exists disabled, eligibility recorded.

## Phase 3: User Story 3 - Observe, then enforce (Priority: P1) 🎯 first live step

**Goal**: Rule live in log-only mode; reminder set; later switched to enforce.

**Independent Test**: 400-request burst is fully served and logged (quickstart step 3); after day 7 review, burst is blocked (US1).

- [ ] T007 [US3] (HUMAN) Enable the rule in log-only mode: `vercel firewall rules enable "API per-IP flood guard"` and `vercel firewall publish` if a draft is pending (quickstart step 2). Confirm `rateLimit.action` is `log`.
- [ ] T008 [US3] Record go-live date and enforce-by date (go-live + 7 days) in the Go-live record table of `docs/runbooks/edge-rate-limit.md` (FR-013).
- [ ] T009 [US3] Create the 7-day reminder (FR-013, SC-006): open a GitHub issue "Enforce edge rate-limit rule (review log-only results)" on `Juuro/Concertivity` with label `ready-for-human`, due date = enforce-by date, linking `docs/runbooks/edge-rate-limit.md`; optionally also schedule an agent reminder via the `schedule` skill. Link both in the runbook.
- [ ] T010 [US3] (HUMAN) Verify log-only behavior (quickstart step 3): 400 requests from one IP to `/api/bands/search?q=a` all return non-429, and a page route such as `/` also returns non-429 with no events for the rule (FR-007); `vercel firewall traffic list --rule <id> --since 15m` shows logged events.
- [ ] T011 [US3] (HUMAN, on enforce-by date) Day-7 review (quickstart step 5): `vercel firewall traffic list --rule <id> --since 7d`. Enforce only if no legitimate IP (own, partners, shared-NAT or office ranges) has over-limit events and the top-IP list shows no suspicious heavy shared IP (log-only mode shows only requests over 300/min); otherwise adjust threshold or exemptions in `contracts/firewall-rule.json` and the rule, then restart the 7-day window. Note outcome in the runbook go-live record.

## Phase 4: User Story 2 - Legitimate system callers not blocked (Priority: P1)

**Goal**: Exempt cron and webhook paths proven; auth flows proven under the rule.

**Independent Test**: Burst above 300/min against exempt paths never yields a platform 429; auth flows succeed.

- [ ] T013 [US2] (HUMAN) Exemption check (quickstart step 4): burst 400 requests at `/api/cron/paddle-reconcile` and `/api/paddle/webhook`; expect app responses (401/400/405) never platform 429; no events for the rule on those paths.
- [ ] T014 [US2] (HUMAN) Auth check: sign in, sign out, and complete one OAuth/session callback on production with the rule active; all succeed. Record results in the runbook.

## Phase 5: User Story 1 - Abusive volume blocked at the edge (Priority: P1)

**Goal**: Rule enforcing at 300/min per IP.

**Independent Test**: Quickstart step 6.

- [ ] T015 [US1] (HUMAN, after T011 approves) Switch to enforcing: `vercel firewall rules update "API per-IP flood guard" --rate-limit-action rate_limit --yes`, publish if needed. Update `rateLimit.action` to `rate_limit` in `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json`.
- [ ] T016 [US1] (HUMAN) Verify enforcement (quickstart step 6): about 300 normal responses then HTTP 429s (not 403; if the status differs, correct FR-002 and the docs) from one IP; function logs show no invocations for the 429s; a second IP is unaffected (FR-003); a page route such as `/` from the blocked IP is still served (FR-007); allowed requests unchanged (FR-010).
- [ ] T017 [US1] Re-run T013 (exemptions) and T014 (auth) after enforcement; record results in the runbook.

## Phase 6: User Story 4 - Documented for the operator (Priority: P2)

**Goal**: Anyone can verify, adjust and roll back the rule from the docs.

**Independent Test**: A second person follows the runbook and confirms rule status and disables it in under 10 minutes (SC-004).

- [X] T018 [US4] Fill `docs/runbooks/edge-rate-limit.md`: exact rule JSON (copy of `contracts/firewall-rule.json`), match scope, threshold/window/key, log-then-enforce lifecycle, exempt paths and why (in-app secret/signature checks), preview coverage (project-level rule), plan name and eligibility outcome (FR-008, SC-005), verify commands (quickstart), adjust and rollback (`vercel firewall rules disable "API per-IP flood guard"`), CLI upgrade note (FR-009).
- [X] T019 [P] [US4] State in the runbook that this is the baseline layer from ADR 0004 and that per-user and per-endpoint limits and the in-app `rate_limited` 429 body belong to sibling issues; link `docs/adr/0004-shared-rate-limit-store.md` (FR-011).
- [X] T020 [US4] Add a one-line pointer to the runbook from `docs/adr/0004-shared-rate-limit-store.md` under Consequences (Status is Proposed, so edit is allowed; if ADR is Accepted by then, skip and link from the runbook only).

## Phase 7: Polish

- [X] T021 [P] Run `yarn lint` and `yarn test` (covers T006); fix any issue.
- [ ] T022 Tick the acceptance criteria on issue #452 (plan confirmed, rule active, exempt paths verified, docs) and close it once T015 to T018 are done.

## Dependencies & Execution Order

- Phase 1 → Phase 2 (gate) → Phase 3.
- Real-world order: T001-T002 → T012 → T003-T004 → T005, T006 → T007-T010 → T013, T014 (during log-only) → wait 7 days → T011 → T015-T017 → T018-T020 → T021, T022.
- Spec story priority is US1 > US2 > US3 > US4, but delivery order is US3 (log-only go-live) → US2 → US1 (enforce) because enforcement must follow observation (Clarification Q2). T018 can start early alongside T012; finalize after T017.
- T012 blocks T004, T005 note, T008, T018 (listed in Phase 2 for that reason).

## Parallel Opportunities

- T005 and T006 (different files, after T003).
- T019 alongside T018 once T012 exists.
- T021 alongside T022 prep.
- During the 7-day window the agent can complete all doc tasks (T012, T018, T019, T020) while the human waits.

## Implementation Strategy

- **MVP**: Phases 1-3 (log-only rule live with reminder). Gives visibility, risks no users.
- **Increment 2**: Phases 4-5 (exemption and auth proof, then enforce).
- **Increment 3**: Phases 6-7 (runbook finalized, issue closed).
- Stop at T004 if the plan blocks the rule.

## Phase 8: Convergence

- [ ] T023 (HUMAN) Have a second person who did not configure the rule follow `docs/runbooks/edge-rate-limit.md` to find the rule, confirm it is active and verify the exempt paths, then disable and re-enable it; time it and record the result in the runbook Go-live record, fixing any unclear step, per SC-004 and US4 independent test (partial)
- [ ] T024 (HUMAN) Fourteen days after enforcement (T015), review `vercel firewall traffic list --rule <id> --since 14d` and support reports for legitimate-user blocks, add a due-dated follow-up to the T009 reminder issue, and record the outcome in the runbook Go-live record, per SC-003 (partial)
- [ ] T025 (HUMAN) Burst-test a preview deployment URL for `/api/bands/search?q=a` after T007 and record in `docs/runbooks/edge-rate-limit.md` whether the rule applies to preview deployments, correcting the "Environments" row if it does not, per spec edge case "preview environments" and plan: research R7 (partial)
- [X] T026 Extend `app/api/edge-rate-limit-rule.test.ts` to parse the first json block in `docs/runbooks/edge-rate-limit.md` and assert it deep-equals `specs/007-edge-rate-limit-baseline/contracts/firewall-rule.json`, so the runbook copy cannot drift, per FR-009 (partial)
