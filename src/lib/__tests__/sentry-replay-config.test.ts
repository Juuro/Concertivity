import { beforeEach, describe, expect, it, vi } from "vitest"

import {
  REPLAY_ON_ERROR_SAMPLE_RATE,
  REPLAY_SESSION_SAMPLE_RATE,
  replayIntegrationOptions,
} from "@/lib/sentry-replay-config"

const sentryMock = vi.hoisted(() => ({
  init: vi.fn(),
  replayIntegration: vi.fn(() => ({ name: "Replay" })),
  captureRouterTransitionStart: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => sentryMock)
vi.mock("@/lib/posthog-client", () => ({
  initPostHogIfConsented: vi.fn(() => Promise.resolve()),
}))

describe("sentry replay config", () => {
  it("never records sessions that have no error", () => {
    expect(REPLAY_SESSION_SAMPLE_RATE).toBe(0)
  })

  it("records every session in which an error occurs", () => {
    expect(REPLAY_ON_ERROR_SAMPLE_RATE).toBe(1)
  })

  it("does not persist a replay session in browser storage", () => {
    expect(replayIntegrationOptions.stickySession).toBe(false)
  })

  it("does not override masking defaults", () => {
    expect(replayIntegrationOptions).not.toHaveProperty("maskAllText")
    expect(replayIntegrationOptions).not.toHaveProperty("maskAllInputs")
    expect(replayIntegrationOptions).not.toHaveProperty("blockAllMedia")
  })
})

describe("instrumentation-client wiring", () => {
  beforeEach(() => {
    vi.resetModules()
    sentryMock.init.mockClear()
    sentryMock.replayIntegration.mockClear()
  })

  it("passes the error-only replay config to Sentry", async () => {
    await import("../../../instrumentation-client")

    expect(sentryMock.replayIntegration).toHaveBeenCalledWith(
      replayIntegrationOptions
    )
    expect(sentryMock.init).toHaveBeenCalledTimes(1)
    const options = sentryMock.init.mock.calls[0][0]
    expect(options.replaysSessionSampleRate).toBe(0)
    expect(options.replaysOnErrorSampleRate).toBe(1)
  })
})
