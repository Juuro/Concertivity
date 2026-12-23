# Quickstart: Validate Error-Only Session Replay

Prerequisites: `yarn install`, `NEXT_PUBLIC_SENTRY_DSN` set (any test DSN), dev server running (check first; do not start duplicates).

## Automated

1. `yarn test` — includes the replay-config unit test (both sample rates asserted; `stickySession` per plan D1).
2. `yarn lint`.

## Manual (SC-001, SC-002, SC-004)

1. Open the site in a fresh private window. DevTools → Network, filter `envelope` / `sentry`.
2. Browse several pages and interact without errors. Expect: no replay envelope (no `replay_event` / `replay_recording` item).
3. Application tab: confirm no new cookies or `localStorage` keys; confirm `sessionStorage` has no `sentryReplaySession` (if D1 = B).
4. In the console, trigger an error (e.g. `setTimeout(() => { throw new Error("replay test") })`). Expect: an envelope containing a replay for that session.
5. Navigate between several pages in-app (client-side), then trigger an error as in step 4. Expect: a replay envelope still sent (verifies `stickySession: false` does not break buffering across navigation).
6. Reload and confirm behavior is unchanged for an error-free session.

## Privacy page (SC-003, FR-004/005/007)

1. Open `/privacy`.
2. Error-monitoring section states replay is recorded only on error, for stability, legitimate interest (Art. 6(1)(f)).
3. Processor list names Sentry for error-triggered replay.
4. Text does not say the Settings identifier toggle disables replay, and does not contradict the PostHog replay paragraph.
