import type * as Sentry from "@sentry/nextjs"

/**
 * Sentry Session Replay is error-only (issue #227, Option B).
 *
 * - No session is recorded at random: the session sample rate is 0.
 * - A replay is sent only when an error occurs (buffer mode).
 * - Legal basis: legitimate interest in service stability (Art. 6(1)(f) GDPR),
 *   disclosed in the privacy policy. Deliberately NOT consent-gated.
 * - `stickySession: false` keeps Sentry from writing its `sentryReplaySession`
 *   record to sessionStorage, so no client-side identifier is stored.
 * - Masking defaults (text, inputs, media) are intentionally left unchanged.
 */
export const REPLAY_SESSION_SAMPLE_RATE = 0
export const REPLAY_ON_ERROR_SAMPLE_RATE = 1.0

export const replayIntegrationOptions = {
  stickySession: false,
} satisfies NonNullable<Parameters<typeof Sentry.replayIntegration>[0]>
