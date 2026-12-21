---

description: "Task list for error-only session replay"
---

# Tasks: Error-Only Session Replay

**Input**: Design documents from `/specs/005-error-only-session-replay/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, quickstart.md (no contracts/: no interface changes)

**Tests**: One small unit test for the replay config, as planned in plan.md (guards SC-001/SC-002 against regression). No other test tasks.

**Organization**: Grouped by user story. US1 and US2 are both satisfied by the same config change (P1); US3 is the privacy copy (P2).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1, US2, US3
- Commands use Yarn 4 only. Imports via `@/*`.

## Phase 1: Setup

**Purpose**: Confirm starting state

- [X] T001 Confirm clean baseline: run `yarn lint`, `yarn test` and `yarn build` from repo root and note any pre-existing failures before changing code

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Testable replay config that both P1 stories depend on

**⚠️ CRITICAL**: US1/US2 changes build on this module

- [X] T002 Create `src/lib/sentry-replay-config.ts` exporting `REPLAY_SESSION_SAMPLE_RATE = 0`, `REPLAY_ON_ERROR_SAMPLE_RATE = 1.0`, and `replayIntegrationOptions` containing `stickySession: false` (plan D1; if the owner rejects D1, omit `stickySession` and do T010 fallback). Add a comment: error-only replay, legitimate interest, no consent gate (issue #227). Do not set any mask/block options (masking defaults stay, research R2).

**Checkpoint**: config module exists and is not yet used

---

## Phase 3: User Story 1 + 2 - Replay only on error (Priority: P1) 🎯 MVP

**Goal**: Error-free sessions produce no recording (US1); errored sessions still produce a replay (US2).

**Independent Test**: quickstart.md "Manual" steps 1-5: no replay envelope while browsing without errors; one replay envelope after a thrown error; no new cookies/`localStorage` keys, and no `sentryReplaySession` in `sessionStorage` (D1).

- [X] T003 [P] [US1] Add `src/lib/__tests__/sentry-replay-config.test.ts` (Vitest) asserting `REPLAY_SESSION_SAMPLE_RATE === 0`, `REPLAY_ON_ERROR_SAMPLE_RATE === 1`, and `replayIntegrationOptions.stickySession === false`
- [X] T004 [US1] [US2] In `instrumentation-client.ts`, import the config via `@/lib/sentry-replay-config`; change `integrations: [Sentry.replayIntegration()]` to `Sentry.replayIntegration(replayIntegrationOptions)`; set `replaysSessionSampleRate: REPLAY_SESSION_SAMPLE_RATE` and `replaysOnErrorSampleRate: REPLAY_ON_ERROR_SAMPLE_RATE`; replace the stale "10%" comments with a note that replay is recorded only when an error occurs. Leave `sendDefaultPii: false`, tracing, logs, and the PostHog init untouched.
- [X] T005 [US1] [US2] Run `yarn test` and `yarn lint`; confirm T003 passes and nothing else regressed (FR-008: `src/lib/__tests__/posthog-env.test.ts` and `posthog-consent.test.ts` still pass)

**Checkpoint**: MVP — behavior is correct even before the policy text ships. Do not release without Phase 4 (constitution: privacy policy must be updated).

---

## Phase 4: User Story 3 - Privacy policy describes error-only replay (Priority: P2)

**Goal**: Policy states error-only replay, purpose, legal basis, processor, and independence from the Settings toggle.

**Independent Test**: quickstart.md "Privacy page" steps 1-4.

- [X] T006 [US3] In `app/privacy/page.tsx`, edit the "Error and performance monitoring" list item in section 2 (near line 122): add that Sentry session replay is recorded only when an error occurs, for service stability, legal basis legitimate interest (Art. 6(1)(f) GDPR); say no replay is recorded for sessions without an error; say the Settings option for the user identifier controls only the identifier and does not disable error replay (FR-004, FR-007)
- [X] T007 [US3] In `app/privacy/page.tsx`, edit the Sentry entry in the recipients/processors list (near line 200): state Sentry also processes error-triggered session replay data (page content is masked by default), keep the existing DPA / SCC / EU-US DPF wording (FR-004)
- [X] T008 [US3] Read the PostHog paragraph in `app/privacy/page.tsx` (near lines 454 and 503) and confirm it does not contradict T006/T007 (it covers consent-based analytics replay only); edit only if contradictory, keeping PostHog behavior descriptions unchanged (FR-005, FR-008)

**Checkpoint**: policy matches behavior

---

## Phase 5: Polish & Cross-Cutting

- [X] T009 Run the full quickstart.md manual validation in a dev server (check first whether one is already running; do not start duplicates) and record results for SC-001, SC-002, SC-003, SC-004. Include the error-after-in-app-navigation check (quickstart step 5) to confirm `stickySession: false` still yields a replay after client-side navigation
- [X] T010 (skipped: D1 kept, `stickySession: false`) If plan D1 was rejected: remove `stickySession: false` from `src/lib/sentry-replay-config.ts` and its assertion in `src/lib/__tests__/sentry-replay-config.test.ts`, and add a sentence to the Sentry entry in `app/privacy/page.tsx` disclosing the `sentryReplaySession` `sessionStorage` entry (random id, cleared when the tab closes). Skip otherwise.
- [X] T011 Final `yarn lint`, `yarn test` and `yarn build` (constitution quality gates, all must pass); verify `git diff` touches only the files named in plan.md. Commit with Conventional Commits, e.g. `fix(privacy): record Sentry session replay only on error`

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5
- T003 [P] can run alongside T004 once T002 is done (different files)
- T006 and T007 edit the same file: do them sequentially, then T008
- Phase 4 can start in parallel with Phase 3 after T002 (different files), but release requires both

## Parallel Example

```text
After T002:  T003 (test file)  ||  T004 (instrumentation-client.ts)  ||  T006 (privacy page)
```

## Implementation Strategy

- **MVP**: Phase 1-3 (config change + test). Behavior fix is complete.
- **Ship together with** Phase 4 — policy must match behavior before production.
- Open decision D1 (`stickySession: false`) is confirmed or reverted via T002/T010.
