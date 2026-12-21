# Research: Error-Only Session Replay

## R1. What does "session rate 0 + on-error rate 1.0" do?

- **Decision**: Set `replaysSessionSampleRate: 0`, keep `replaysOnErrorSampleRate: 1.0`.
- **Rationale**: Sentry docs (sentry-javascript, `replay-internal`) describe this as buffer mode. The SDK keeps a short in-memory buffer and flushes it only when an error is captured (`sendBufferedReplayOrFlush`). Nothing is sent for error-free sessions. After a flush the replay continues as a session replay for that session.
- **Alternatives considered**: Removing `replayIntegration()` entirely (rejected: loses error replays, contradicts FR-002). Consent-gating (Option A, rejected in triage, FR-006).

## R2. Masking defaults

- **Decision**: Leave defaults untouched.
- **Rationale**: Integration defaults are `maskAllText`, `maskAllInputs`, `blockAllMedia` all `true`. The repo passes no overrides to `replayIntegration()`, so error replays are masked.
- **Alternatives considered**: Extra `block`/`mask` selectors, rejected as out of scope. Can be a follow-up.

## R3. Client-side storage (FR-003) — finding

- **Finding**: `@sentry/replay` has `stickySession` default `true`. It writes a random session record to `sessionStorage` under key `sentryReplaySession`. This also happens in buffer mode (the session is created and saved even when unsampled for full-session recording). Verified in `node_modules/@sentry/replay/build/npm/esm/index.js` (`REPLAY_SESSION_KEY`, `saveSession`, `createSession`, `stickySession = true`).
- **Implications**:
  - Not a new identifier: it already exists today, so FR-003 ("no new") holds.
  - It is still a non-essential client-side identifier (random id, tab lifetime, no cookie). A German deployment may need to weigh it under § 25 TDDDG / ePrivacy. This was not part of the triage brief.
- **Options**:
  - A. Keep default and disclose the `sessionStorage` entry in the privacy policy.
  - B. Set `stickySession: false`. Nothing is written to storage. Cost: a full page reload drops the buffer, so a replay only covers the current page load. In-app navigation is unaffected.
- **Recommendation**: B, because it removes the storage question and matches the intent of "no non-essential identifier". Needs owner confirmation since it goes beyond the triage brief. The plan implements B behind a flagged decision (see plan.md, D1).

## R4. Settings identifier toggle (FR-007)

- **Decision**: Replay is independent of the "include my identifier in error reports" setting.
- **Rationale**: Clarification 2026-12-21. The toggle governs the user id on Sentry events; replay carries none. Policy wording must not suggest otherwise.

## R5. Legal basis

- **Decision**: Legitimate interest (Art. 6(1)(f) GDPR), stated in policy.
- **Rationale**: Owner's triage decision. Not independently verified; flagged as risk. Sentry DPA already exists and Sentry is already listed as processor.
