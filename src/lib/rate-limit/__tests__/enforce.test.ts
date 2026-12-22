// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const { checkStoreMock, hasStoreFlagMock, captureMessage } = vi.hoisted(() => ({
  checkStoreMock: vi.fn(),
  hasStoreFlagMock: vi.fn(),
  captureMessage: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureMessage }))
vi.mock("@/lib/rate-limit/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rate-limit/store")>()
  return {
    ...actual,
    checkStore: checkStoreMock,
    hasStoreFlag: hasStoreFlagMock,
  }
})

import {
  enforceRateLimit,
  resetReporterForTests,
} from "@/lib/rate-limit/enforce"
import { resetFallbackForTests } from "@/lib/rate-limit/fallback"
import { StoreUnavailableError } from "@/lib/rate-limit/store"
import { hashAddress } from "@/lib/rate-limit/clientIp"

const SECRET = "x".repeat(32)
const IP = "203.0.113.7"

function req(headers: Record<string, string> = { "x-forwarded-for": IP }) {
  return new Request("https://example.test/api/x", { headers })
}

const allow = { success: true, retryAfterSeconds: 60 }
const deny = { success: false, retryAfterSeconds: 60 }

let consoleError: ReturnType<typeof vi.spyOn>
let original: string | undefined

beforeEach(() => {
  original = process.env.RATE_LIMIT_HASH_SECRET
  process.env.RATE_LIMIT_HASH_SECRET = SECRET
  vi.clearAllMocks()
  resetFallbackForTests()
  resetReporterForTests()
  hasStoreFlagMock.mockReturnValue(true)
  checkStoreMock.mockResolvedValue(allow)
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  if (original === undefined) delete process.env.RATE_LIMIT_HASH_SECRET
  else process.env.RATE_LIMIT_HASH_SECRET = original
  consoleError.mockRestore()
  vi.useRealTimers()
})

describe("shared count (US1)", () => {
  test("an allowed request returns null", async () => {
    expect(await enforceRateLimit(req(), { group: "public-read" })).toBeNull()
  })

  test("a denied request returns the 429 contract", async () => {
    checkStoreMock.mockResolvedValue(deny)
    const res = await enforceRateLimit(req(), { group: "public-read" })
    expect(res?.status).toBe(429)
    expect(res?.headers.get("Retry-After")).toBe("60")
    expect(await res?.json()).toEqual({
      error: "rate_limited",
      retryAfterSeconds: 60,
    })
  })

  test("a feedback denial waits the 15 minute window", async () => {
    checkStoreMock.mockResolvedValue({ success: false, retryAfterSeconds: 900 })
    const res = await enforceRateLimit(req(), { group: "feedback" })
    expect(res?.headers.get("Retry-After")).toBe("900")
  })

  test("scopes in one group use separate namespaces", async () => {
    await enforceRateLimit(req(), {
      group: "external-cost",
      scope: "ai-search",
      ip: { max: 20, window: "60 s" },
    })
    await enforceRateLimit(req(), {
      group: "external-cost",
      scope: "from-setlist",
      ip: { max: 40, window: "60 s" },
    })
    expect(checkStoreMock.mock.calls[0][0].scope).toBe("ai-search")
    expect(checkStoreMock.mock.calls[1][0].scope).toBe("from-setlist")
    expect(checkStoreMock.mock.calls[0][0].limit.max).toBe(20)
    expect(checkStoreMock.mock.calls[1][0].limit.max).toBe(40)
  })

  test("the stored identifier is the keyed hash, never the raw address", async () => {
    await enforceRateLimit(req(), { group: "public-read" })
    const call = checkStoreMock.mock.calls[0][0]
    expect(call.kind).toBe("ip")
    expect(call.identifier).toBe(hashAddress(IP))
    expect(call.identifier).not.toContain("203")
  })

  test("a window that passes lets the caller in again", async () => {
    checkStoreMock.mockResolvedValueOnce(deny).mockResolvedValueOnce(allow)
    expect(
      (await enforceRateLimit(req(), { group: "public-read" }))?.status
    ).toBe(429)
    expect(await enforceRateLimit(req(), { group: "public-read" })).toBeNull()
  })
})

describe("key policy (US2)", () => {
  test("signed-in uses only the user key by default", async () => {
    await enforceRateLimit(req(), { group: "external-cost", userId: "u1" })
    expect(checkStoreMock).toHaveBeenCalledTimes(1)
    expect(checkStoreMock.mock.calls[0][0]).toMatchObject({
      kind: "u",
      identifier: "u1",
    })
  })

  test('signedIn "both" checks the user and the address', async () => {
    await enforceRateLimit(req(), {
      group: "external-cost",
      userId: "u1",
      signedIn: "both",
    })
    expect(checkStoreMock.mock.calls.map((c) => c[0].kind)).toEqual(["u", "ip"])
  })

  test('signedIn "both" refuses when the address check is denied', async () => {
    checkStoreMock.mockResolvedValueOnce(allow).mockResolvedValueOnce(deny)
    const res = await enforceRateLimit(req(), {
      group: "external-cost",
      userId: "u1",
      signedIn: "both",
    })
    expect(res?.status).toBe(429)
  })

  test("a user denial still counts the address, and both run together", async () => {
    checkStoreMock.mockResolvedValueOnce(deny)
    const res = await enforceRateLimit(req(), {
      group: "external-cost",
      userId: "u1",
      signedIn: "both",
    })
    expect(res?.status).toBe(429)
    expect(checkStoreMock).toHaveBeenCalledTimes(2)
  })

  test("the fallback reports the longest wait and counts every check", async () => {
    hasStoreFlagMock.mockReturnValue(false)
    const options = {
      group: "external-cost" as const,
      scope: "wait-test",
      userId: "u1",
      signedIn: "both" as const,
      user: { max: 1, window: "60 s" as const },
      ip: { max: 1, window: "15 m" as const },
    }
    expect(await enforceRateLimit(req(), options)).toBeNull()
    const res = await enforceRateLimit(req(), options)
    expect(res?.status).toBe(429)
    expect(res?.headers.get("Retry-After")).toBe("900")
  })

  test("the user and address checks do not wait for each other", async () => {
    const started: string[] = []
    checkStoreMock.mockImplementation(async (input: { kind: string }) => {
      started.push(input.kind)
      await new Promise((r) => setTimeout(r, 10))
      return allow
    })
    await enforceRateLimit(req(), {
      group: "external-cost",
      userId: "u1",
      signedIn: "both",
    })
    expect(started).toEqual(["u", "ip"])
  })

  test("the longest wait of the refusing checks is reported", async () => {
    checkStoreMock
      .mockResolvedValueOnce({ success: false, retryAfterSeconds: 60 })
      .mockResolvedValueOnce({ success: false, retryAfterSeconds: 900 })
    const res = await enforceRateLimit(req(), {
      group: "external-cost",
      userId: "u1",
      signedIn: "both",
    })
    expect(res?.headers.get("Retry-After")).toBe("900")
  })

  test("two signed-in users on one address do not count against each other", async () => {
    await enforceRateLimit(req(), { group: "mutation", userId: "u1" })
    await enforceRateLimit(req(), { group: "mutation", userId: "u2" })
    const ids = checkStoreMock.mock.calls.map((c) => c[0].identifier)
    expect(ids).toEqual(["u1", "u2"])
    expect(checkStoreMock.mock.calls.every((c) => c[0].kind === "u")).toBe(true)
  })

  test("anonymous uses the address key", async () => {
    await enforceRateLimit(req(), { group: "external-cost" })
    expect(checkStoreMock.mock.calls[0][0].kind).toBe("ip")
  })

  test.each(["public-read", "auth", "feedback"] as const)(
    "%s has no user limit and keys by address even for a signed-in caller",
    async (group) => {
      await enforceRateLimit(req(), { group, userId: "u1" })
      expect(checkStoreMock.mock.calls[0][0].kind).toBe("ip")
    }
  )

  test("anonymous with no address gets 400 and nothing is counted", async () => {
    const res = await enforceRateLimit(req({}), { group: "external-cost" })
    expect(res?.status).toBe(400)
    expect(await res?.json()).toEqual({ error: "client_address_unavailable" })
    expect(checkStoreMock).not.toHaveBeenCalled()
  })

  test("anonymous with no address gets 400 even with the shared store off", async () => {
    hasStoreFlagMock.mockReturnValue(false)
    const res = await enforceRateLimit(req({}), { group: "feedback" })
    expect(res?.status).toBe(400)
    expect(await res?.json()).toEqual({ error: "client_address_unavailable" })
  })

  test("signed-in with no address is served under the user limit", async () => {
    expect(
      await enforceRateLimit(req({}), { group: "external-cost", userId: "u1" })
    ).toBeNull()
    expect(checkStoreMock.mock.calls.map((c) => c[0].kind)).toEqual(["u"])
  })

  test('signed-in with no address skips the address check even with "both"', async () => {
    await enforceRateLimit(req({}), {
      group: "external-cost",
      userId: "u1",
      signedIn: "both",
    })
    expect(checkStoreMock.mock.calls.map((c) => c[0].kind)).toEqual(["u"])
  })

  test("a signed-in caller on an address-only group with no address gets 400", async () => {
    const res = await enforceRateLimit(req({}), {
      group: "public-read",
      userId: "u1",
    })
    expect(res?.status).toBe(400)
  })

  test("a user-only limit reached anonymously is a wiring error", async () => {
    await expect(
      enforceRateLimit(req(), {
        group: "mutation",
        scope: "paddle-checkout",
        user: { max: 10, window: "60 s" },
        ip: null,
      })
    ).rejects.toThrow(/no limit that applies/)
  })
})

describe("store outage (US5)", () => {
  const failClosedOptions = {
    group: "external-cost",
    scope: "ai-search",
    userId: "u1",
    failClosed: true,
  } as const

  test("flag off: fallback only, store untouched, nothing logged, never a 503", async () => {
    hasStoreFlagMock.mockReturnValue(false)
    expect(await enforceRateLimit(req(), failClosedOptions)).toBeNull()
    expect(checkStoreMock).not.toHaveBeenCalled()
    expect(consoleError).not.toHaveBeenCalled()
    expect(captureMessage).not.toHaveBeenCalled()
  })

  test("flag off still enforces the limit in memory", async () => {
    hasStoreFlagMock.mockReturnValue(false)
    const opts = {
      group: "mutation",
      scope: "t",
      userId: "u1",
      user: { max: 2, window: "60 s" },
    } as const
    expect(await enforceRateLimit(req(), opts)).toBeNull()
    expect(await enforceRateLimit(req(), opts)).toBeNull()
    const res = await enforceRateLimit(req(), opts)
    expect(res?.status).toBe(429)
    expect(res?.headers.get("Retry-After")).toBe("60")
  })

  test("store error on an ordinary route falls back to the in-memory limit", async () => {
    checkStoreMock.mockRejectedValue(new StoreUnavailableError("error"))
    const opts = {
      group: "mutation",
      scope: "t",
      userId: "u1",
      user: { max: 1, window: "60 s" },
    } as const
    expect(await enforceRateLimit(req(), opts)).toBeNull()
    expect((await enforceRateLimit(req(), opts))?.status).toBe(429)
  })

  test("a timeout falls back the same way", async () => {
    checkStoreMock.mockRejectedValue(new StoreUnavailableError("timeout"))
    expect(await enforceRateLimit(req(), { group: "public-read" })).toBeNull()
  })

  test("failClosed returns 503 with Retry-After and never a 429", async () => {
    checkStoreMock.mockRejectedValue(new StoreUnavailableError("error"))
    const res = await enforceRateLimit(req(), failClosedOptions)
    expect(res?.status).toBe(503)
    expect(res?.headers.get("Retry-After")).toBe("30")
    expect(await res?.json()).toEqual({
      error: "Search is unavailable right now. Please use the form below.",
    })
  })

  test("from-setlist gets its own 503 message", async () => {
    checkStoreMock.mockRejectedValue(new StoreUnavailableError("error"))
    const res = await enforceRateLimit(req(), {
      ...failClosedOptions,
      scope: "from-setlist",
    })
    expect(res?.status).toBe(503)
    expect((await res?.json()).error).toMatch(/Adding is unavailable/)
  })

  test("recovery uses the shared count again", async () => {
    checkStoreMock
      .mockRejectedValueOnce(new StoreUnavailableError("error"))
      .mockResolvedValueOnce(deny)
    const opts = { group: "public-read" } as const
    expect(await enforceRateLimit(req(), opts)).toBeNull()
    expect((await enforceRateLimit(req(), opts))?.status).toBe(429)
  })

  test("an unexpected error from the store path is treated as a store failure", async () => {
    checkStoreMock.mockRejectedValue(new TypeError("boom"))
    expect(await enforceRateLimit(req(), { group: "public-read" })).toBeNull()
    expect((await enforceRateLimit(req(), failClosedOptions))?.status).toBe(503)
  })

  test("a missing hash secret with the flag on is a store failure", async () => {
    delete process.env.RATE_LIMIT_HASH_SECRET
    const res = await enforceRateLimit(req(), {
      group: "external-cost",
      scope: "ai-search",
      failClosed: true,
    })
    expect(res?.status).toBe(503)
    expect(checkStoreMock).not.toHaveBeenCalled()
  })

  test("a missing hash secret on a signed-in request leaves no unhandled rejection", async () => {
    delete process.env.RATE_LIMIT_HASH_SECRET
    checkStoreMock.mockRejectedValue(new StoreUnavailableError("not-enabled"))
    const unhandled = vi.fn()
    process.on("unhandledRejection", unhandled)
    try {
      const res = await enforceRateLimit(req(), {
        group: "external-cost",
        scope: "ai-search",
        failClosed: true,
        userId: "u1",
        signedIn: "both",
      })
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(res?.status).toBe(503)
      expect(unhandled).not.toHaveBeenCalled()
    } finally {
      process.off("unhandledRejection", unhandled)
    }
  })

  test("a failure on one route does not hide a failure on another", async () => {
    checkStoreMock.mockRejectedValue(new StoreUnavailableError("error"))
    await enforceRateLimit(req(), { group: "feedback" })
    await enforceRateLimit(req(), {
      group: "external-cost",
      scope: "ai-search",
      failClosed: true,
    })
    expect(captureMessage).toHaveBeenCalledTimes(2)
  })

  test("failures are reported once a minute without identifiers", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"))
    checkStoreMock.mockRejectedValue(new StoreUnavailableError("timeout"))
    await enforceRateLimit(req(), {
      group: "public-read",
      userId: "secret-user",
    })
    await enforceRateLimit(req(), { group: "public-read" })
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(captureMessage).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(60_001)
    await enforceRateLimit(req(), { group: "public-read" })
    expect(consoleError).toHaveBeenCalledTimes(2)
    expect(captureMessage).toHaveBeenCalledTimes(2)

    const logged = JSON.stringify([
      consoleError.mock.calls,
      captureMessage.mock.calls,
    ])
    expect(logged).toContain("rate_limit_store_unavailable")
    expect(logged).toContain("timeout")
    expect(logged).not.toContain(IP)
    expect(logged).not.toContain(hashAddress(IP))
    expect(logged).not.toContain("secret-user")
  })
})
