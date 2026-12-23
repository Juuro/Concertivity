import { describe, test, expect, beforeEach, afterEach, vi } from "vitest"
import { createRateLimiter } from "@/lib/rateLimit"

describe("createRateLimiter", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2024-01-01T00:00:00.000Z"))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  test("allows up to `max` requests per key within the window", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 3 })
    expect(limiter.check("a")).toBe(true)
    expect(limiter.check("a")).toBe(true)
    expect(limiter.check("a")).toBe(true)
    expect(limiter.check("a")).toBe(false)
  })

  test("tracks keys independently", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 })
    expect(limiter.check("a")).toBe(true)
    expect(limiter.check("b")).toBe(true)
    expect(limiter.check("a")).toBe(false)
  })

  test("resets after the window elapses", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1 })
    expect(limiter.check("a")).toBe(true)
    expect(limiter.check("a")).toBe(false)
    vi.advanceTimersByTime(60_001)
    expect(limiter.check("a")).toBe(true)
  })

  test("fails closed when the key map is saturated with active entries", () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 5,
      maxEntries: 2,
    })
    expect(limiter.check("a")).toBe(true)
    expect(limiter.check("b")).toBe(true)
    // Map is full of non-expired entries; a brand-new key is rejected.
    expect(limiter.check("c")).toBe(false)
    // Existing keys still work.
    expect(limiter.check("a")).toBe(true)
  })

  test("can drop the oldest key instead of refusing new ones", () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 1,
      maxEntries: 2,
      evictOldestWhenFull: true,
    })
    expect(limiter.check("a")).toBe(true)
    expect(limiter.check("b")).toBe(true)
    expect(limiter.check("c")).toBe(true)
    // "b" is still counted, "a" was dropped and starts over.
    expect(limiter.check("b")).toBe(false)
    expect(limiter.check("a")).toBe(true)
  })
})
