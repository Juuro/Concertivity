// This file configures the initialization of Sentry on the client.
// The added config here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs"

import { initPostHogIfConsented } from "@/lib/posthog-client"
import {
  REPLAY_ON_ERROR_SAMPLE_RATE,
  REPLAY_SESSION_SAMPLE_RATE,
  replayIntegrationOptions,
} from "@/lib/sentry-replay-config"

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Session Replay is error-only; see src/lib/sentry-replay-config.ts
  integrations: [Sentry.replayIntegration(replayIntegrationOptions)],

  // Sample 10% of traces in production to control volume and cost
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1,
  // Enable logs to be sent to Sentry
  enableLogs: true,

  // No random session replays: a replay is recorded only when an error occurs.
  replaysSessionSampleRate: REPLAY_SESSION_SAMPLE_RATE,
  replaysOnErrorSampleRate: REPLAY_ON_ERROR_SAMPLE_RATE,

  // Only explicit setUser({ id }) identifies users; no default PII (GDPR minimization)
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/options/#sendDefaultPii
  sendDefaultPii: false,
})

void initPostHogIfConsented().catch((error) => {
  console.error("PostHog initialization failed", error)
})

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
