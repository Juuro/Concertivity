// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { betterAuthCustomRules, authLimitFor } from "@/lib/rate-limit/authRules"
import { resetFallbackForTests } from "@/lib/rate-limit/fallback"
import { POST } from "./route"

const { handler } = vi.hoisted(() => ({
  handler: vi.fn(async () => Response.json({ ok: true })),
}))
vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn() }))
vi.mock("@/lib/auth", () => ({ auth: {} }))
vi.mock("better-auth/next-js", () => ({
  toNextJsHandler: () => ({ GET: handler, POST: handler }),
}))

const post = (path: string, ip = "203.0.113.7") =>
  POST(
    new Request(`http://localhost/api/auth${path}`, {
      method: "POST",
      headers: { "x-forwarded-for": ip },
    })
  )

async function statuses(path: string, count: number, ip?: string) {
  const result: number[] = []
  for (let i = 0; i < count; i++) result.push((await post(path, ip)).status)
  return result
}

beforeEach(() => {
  vi.unstubAllEnvs()
  handler.mockClear()
  resetFallbackForTests()
})

describe("POST /api/auth/* rate limiting", () => {
  it.each(["/sign-in/email", "/sign-up/email", "/reset-password"])(
    "allows 10 per minute on %s and refuses the 11th without calling auth",
    async (path) => {
      expect(await statuses(path, 10)).toEqual(Array(10).fill(200))
      handler.mockClear()
      const res = await post(path)
      expect(res.status).toBe(429)
      expect(res.headers.get("Retry-After")).toBe("60")
      expect(await res.json()).toEqual({
        error: "rate_limited",
        retryAfterSeconds: 60,
      })
      expect(handler).not.toHaveBeenCalled()
    }
  )

  it.each(["/request-password-reset", "/send-verification-email"])(
    "allows 3 per minute on %s",
    async (path) => {
      expect(await statuses(path, 4)).toEqual([200, 200, 200, 429])
    }
  )

  it("counts the two e-mail actions separately", async () => {
    await statuses("/request-password-reset", 3)
    expect((await post("/send-verification-email")).status).toBe(200)
  })

  it("counts each address separately", async () => {
    await statuses("/sign-in/email", 10)
    expect((await post("/sign-in/email", "198.51.100.1")).status).toBe(200)
  })

  it.each(["/sign-in/email/", "//sign-in/email", "/sign-in//email"])(
    "counts the path variant %s",
    async (variant) => {
      await statuses("/sign-in/email", 10)
      expect((await post(variant)).status).toBe(429)
    }
  )

  it.each(["/sign-out", "/get-session", "/update-user"])(
    "does not limit %s",
    async (path) => {
      expect(await statuses(path, 15)).toEqual(Array(15).fill(200))
    }
  )

  it("counts every path for which the built-in limiter is switched off", () => {
    for (const path of Object.keys(betterAuthCustomRules)) {
      const sample = `/api/auth${path.replace(/\*/g, "email")}`
      expect(authLimitFor(sample), path).not.toBeNull()
    }
  })
})
