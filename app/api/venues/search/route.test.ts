// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { GET } from "./route"

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => null) } },
}))
vi.mock("@/lib/venues", () => ({ searchVenuesEnhanced: vi.fn(async () => []) }))

const { enforce } = vi.hoisted(() => ({ enforce: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: enforce }))

const get = (q = "berlin") =>
  GET(new NextRequest(`http://localhost/api/venues/search?q=${q}`))

beforeEach(() => {
  vi.resetAllMocks()
  enforce.mockResolvedValue(null)
})

describe("GET /api/venues/search rate limiting", () => {
  it("limits by address only, 30 per minute, as before", async () => {
    await get()
    expect(enforce).toHaveBeenCalledWith(expect.anything(), {
      group: "public-read",
      scope: "venues-search",
      ip: { max: 30, window: "60 s" },
    })
  })

  it("passes the unified 429 through before doing any search work", async () => {
    const limited = Response.json(
      { error: "rate_limited", retryAfterSeconds: 60 },
      { status: 429, headers: { "Retry-After": "60" } }
    )
    enforce.mockResolvedValue(limited)
    const res = await get()
    expect(res).toBe(limited)
  })
})
