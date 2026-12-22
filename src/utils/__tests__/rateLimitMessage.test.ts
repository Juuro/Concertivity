import { describe, expect, test } from "vitest"
import { formatWait, parseRateLimited } from "../rateLimitMessage"

describe("parseRateLimited", () => {
  test("returns the wait for the unified 429", () => {
    expect(
      parseRateLimited(429, { error: "rate_limited", retryAfterSeconds: 60 })
    ).toBe(60)
  })

  test("rounds up and defaults to 60 for a bad wait", () => {
    expect(
      parseRateLimited(429, { error: "rate_limited", retryAfterSeconds: 1.2 })
    ).toBe(2)
    expect(parseRateLimited(429, { error: "rate_limited" })).toBe(60)
  })

  test("returns null for other statuses or bodies", () => {
    expect(parseRateLimited(500, { error: "rate_limited" })).toBeNull()
    expect(parseRateLimited(429, { error: "Too many" })).toBeNull()
    expect(parseRateLimited(429, null)).toBeNull()
    expect(parseRateLimited(429, "x")).toBeNull()
  })
})

describe("formatWait", () => {
  test("seconds under a minute", () => {
    expect(formatWait(1)).toBe("about 1 second")
    expect(formatWait(30)).toBe("about 30 seconds")
  })

  test("minutes from 60 seconds, rounded up", () => {
    expect(formatWait(60)).toBe("about 1 minute")
    expect(formatWait(900)).toBe("about 15 minutes")
    expect(formatWait(61)).toBe("about 2 minutes")
  })
})
