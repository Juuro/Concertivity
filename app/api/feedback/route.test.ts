// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { POST } from "./route"

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => null) } },
}))
vi.mock("@/lib/prisma", () => ({
  prisma: { appFeedback: { create: vi.fn() } },
}))

const { enforce } = vi.hoisted(() => ({ enforce: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: enforce }))

const post = (body: unknown = {}) =>
  POST(
    new NextRequest("http://localhost/api/feedback", {
      method: "POST",
      body: JSON.stringify(body),
    })
  )

beforeEach(() => {
  vi.resetAllMocks()
  enforce.mockResolvedValue(null)
})

describe("POST /api/feedback rate limiting", () => {
  it("uses the feedback group (12 per 15 minutes per address)", async () => {
    await post()
    expect(enforce).toHaveBeenCalledWith(expect.anything(), {
      group: "feedback",
    })
  })

  it("passes the unified 429 through before reading the body", async () => {
    const limited = Response.json(
      { error: "rate_limited", retryAfterSeconds: 900 },
      { status: 429, headers: { "Retry-After": "900" } }
    )
    enforce.mockResolvedValue(limited)
    const res = await post({ message: "A long enough message here" })
    expect(res).toBe(limited)
  })
})
