import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const { limitMock, ratelimitCtor, slidingWindow, redisCtor } = vi.hoisted(
  () => ({
    limitMock: vi.fn(),
    ratelimitCtor: vi.fn(),
    slidingWindow: vi.fn((max: number, window: string) => ({ max, window })),
    redisCtor: vi.fn(),
  })
)

vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    constructor(opts: unknown) {
      ratelimitCtor(opts)
    }
    limit = limitMock
    static slidingWindow = slidingWindow
  }
  return { Ratelimit }
})
vi.mock("@upstash/redis", () => {
  class Redis {
    constructor(opts: unknown) {
      redisCtor(opts)
    }
  }
  return { Redis }
})

import {
  checkStore,
  hasStoreFlag,
  isStoreEnabled,
  resetStoreForTests,
  StoreUnavailableError,
  STORE_TIMEOUT_MS,
} from "@/lib/rate-limit/store"

const ENV_KEYS = [
  "ENABLE_SHARED_RATE_LIMIT",
  "KV_REST_API_URL",
  "KV_REST_API_TOKEN",
  "RATE_LIMIT_HASH_SECRET",
] as const
const saved: Record<string, string | undefined> = {}

const input = {
  group: "external-cost",
  scope: "ai-search",
  kind: "u",
  identifier: "user-1",
  limit: { max: 10, window: "60 s" },
} as const

function enable() {
  process.env.ENABLE_SHARED_RATE_LIMIT = "true"
  process.env.KV_REST_API_URL = "https://example.invalid"
  process.env.KV_REST_API_TOKEN = "token"
  process.env.RATE_LIMIT_HASH_SECRET = "s".repeat(32)
}

beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k]
  vi.clearAllMocks()
  resetStoreForTests()
  enable()
  limitMock.mockResolvedValue({
    success: true,
    limit: 10,
    remaining: 9,
    reset: Date.now() + 1000,
    pending: Promise.resolve(),
  })
})
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k]
    else process.env[k] = saved[k]
  }
})

describe("flag and configuration", () => {
  test("enabled only with the flag and all three variables", () => {
    expect(isStoreEnabled()).toBe(true)
    for (const k of ENV_KEYS) {
      const v = process.env[k]
      delete process.env[k]
      expect(isStoreEnabled()).toBe(false)
      process.env[k] = v
    }
  })

  test("a short hash secret disables the store", () => {
    process.env.RATE_LIMIT_HASH_SECRET = "short"
    expect(isStoreEnabled()).toBe(false)
  })

  test("hasStoreFlag reports the flag alone", () => {
    delete process.env.KV_REST_API_URL
    expect(hasStoreFlag()).toBe(true)
    process.env.ENABLE_SHARED_RATE_LIMIT = "false"
    expect(hasStoreFlag()).toBe(false)
  })

  test("a disabled store throws and never builds a client", async () => {
    delete process.env.KV_REST_API_TOKEN
    await expect(checkStore(input)).rejects.toMatchObject({
      reason: "not-enabled",
    })
    expect(redisCtor).not.toHaveBeenCalled()
  })
})

describe("checkStore", () => {
  test("reuses one Ratelimit per group, scope, kind and limit", async () => {
    await checkStore(input)
    await checkStore({ ...input, identifier: "user-2" })
    expect(ratelimitCtor).toHaveBeenCalledTimes(1)
    await checkStore({ ...input, kind: "ip" })
    await checkStore({ ...input, scope: "from-setlist" })
    expect(ratelimitCtor).toHaveBeenCalledTimes(3)
    expect(redisCtor).toHaveBeenCalledTimes(1)
  })

  test("builds the client from the KV variables and a prefix per namespace", async () => {
    await checkStore(input)
    expect(redisCtor).toHaveBeenCalledWith({
      url: "https://example.invalid",
      token: "token",
    })
    expect(slidingWindow).toHaveBeenCalledWith(10, "60 s")
    expect(ratelimitCtor).toHaveBeenCalledWith(
      expect.objectContaining({
        prefix: "rl:external-cost:ai-search:u",
        timeout: STORE_TIMEOUT_MS,
      })
    )
    expect(STORE_TIMEOUT_MS).toBe(1500)
  })

  test("omits the scope segment when there is none", async () => {
    await checkStore({
      ...input,
      group: "feedback",
      scope: undefined,
      kind: "ip",
    })
    expect(ratelimitCtor).toHaveBeenCalledWith(
      expect.objectContaining({ prefix: "rl:feedback:ip" })
    )
  })

  test("passes the identifier through and maps success", async () => {
    const res = await checkStore(input)
    expect(limitMock).toHaveBeenCalledWith("user-1")
    expect(res).toEqual({ success: true, retryAfterSeconds: 60 })
  })

  test("a denied result waits the window length, never the store reset", async () => {
    limitMock.mockResolvedValue({
      success: false,
      reset: Date.now() + 2000,
      pending: Promise.resolve(),
    })
    expect(await checkStore(input)).toEqual({
      success: false,
      retryAfterSeconds: 60,
    })
    expect(
      await checkStore({ ...input, limit: { max: 12, window: "15 m" } })
    ).toMatchObject({ retryAfterSeconds: 900 })
  })

  test("a thrown error becomes StoreUnavailableError without the message", async () => {
    limitMock.mockRejectedValue(new Error("connect ECONNREFUSED secret-host"))
    const err = await checkStore(input).catch((e) => e)
    expect(err).toBeInstanceOf(StoreUnavailableError)
    expect(err.reason).toBe("error")
    expect(err.message).not.toContain("secret-host")
  })

  test("the library timeout result is a failure, not a pass", async () => {
    limitMock.mockResolvedValue({
      success: true,
      reason: "timeout",
      pending: Promise.resolve(),
    })
    await expect(checkStore(input)).rejects.toMatchObject({ reason: "timeout" })
  })

  test("a malformed result is a failure", async () => {
    limitMock.mockResolvedValue({})
    await expect(checkStore(input)).rejects.toMatchObject({
      reason: "malformed",
    })
    limitMock.mockResolvedValue(undefined)
    await expect(checkStore(input)).rejects.toMatchObject({
      reason: "malformed",
    })
  })

  test("a rejecting pending promise does not escape", async () => {
    const pending = Promise.reject(new Error("analytics down"))
    limitMock.mockResolvedValue({ success: true, pending })
    await expect(checkStore(input)).resolves.toMatchObject({ success: true })
  })
})
