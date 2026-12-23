import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { checkFallback, resetFallbackForTests } from "@/lib/rate-limit/fallback"

const limit = { max: 2, window: "60 s" } as const

describe("checkFallback", () => {
  beforeEach(() => {
    resetFallbackForTests()
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  test("allows up to max, then denies with the full window as wait", () => {
    expect(checkFallback("mutation", "s", "u", "a", limit).allowed).toBe(true)
    expect(checkFallback("mutation", "s", "u", "a", limit).allowed).toBe(true)
    const denied = checkFallback("mutation", "s", "u", "a", limit)
    expect(denied.allowed).toBe(false)
    expect(denied.retryAfterSeconds).toBe(60)
  })

  test("identifiers, scopes and groups do not share counts", () => {
    const one = { max: 1, window: "60 s" } as const
    expect(checkFallback("mutation", "s", "u", "a", one).allowed).toBe(true)
    expect(checkFallback("mutation", "s", "u", "b", one).allowed).toBe(true)
    expect(checkFallback("mutation", "t", "u", "a", one).allowed).toBe(true)
    expect(checkFallback("auth", "s", "u", "a", one).allowed).toBe(true)
    expect(checkFallback("mutation", "s", "ip", "a", one).allowed).toBe(true)
    expect(checkFallback("mutation", "s", "u", "a", one).allowed).toBe(false)
  })

  test("resets after the window", () => {
    const one = { max: 1, window: "60 s" } as const
    checkFallback("mutation", "s", "u", "a", one)
    expect(checkFallback("mutation", "s", "u", "a", one).allowed).toBe(false)
    vi.advanceTimersByTime(60_001)
    expect(checkFallback("mutation", "s", "u", "a", one).allowed).toBe(true)
  })

  test("a 15 minute window waits 900 seconds", () => {
    const fb = { max: 1, window: "15 m" } as const
    checkFallback("feedback", undefined, "ip", "a", fb)
    expect(
      checkFallback("feedback", undefined, "ip", "a", fb).retryAfterSeconds
    ).toBe(900)
  })

  test("never fails open when the key map is full (FR-011)", () => {
    const one = { max: 1, window: "60 s" } as const
    for (let i = 0; i < 5000; i++) {
      expect(
        checkFallback("public-read", "v", "ip", `ip-${i}`, one).allowed
      ).toBe(true)
    }
    expect(checkFallback("public-read", "v", "ip", "new-ip", one).allowed).toBe(
      false
    )
  })

  test.each([
    ["auth", true],
    ["public-read", false],
  ] as const)("a full %s map admits a new address: %s", (group, admitted) => {
    resetFallbackForTests()
    const limit = { max: 10, window: "60 s" } as const
    for (let i = 0; i < 5000; i++) {
      checkFallback(group, undefined, "ip", `address-${i}`, limit)
    }
    expect(
      checkFallback(group, undefined, "ip", "newcomer", limit).allowed
    ).toBe(admitted)
  })
})
