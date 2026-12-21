import { describe, expect, it } from "vitest"

import {
  REPLAY_ON_ERROR_SAMPLE_RATE,
  REPLAY_SESSION_SAMPLE_RATE,
  replayIntegrationOptions,
} from "@/lib/sentry-replay-config"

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
