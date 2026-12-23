// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { auth } from "@/lib/auth"
import { searchVenuesEnhanced } from "@/lib/venues"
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

const search = vi.mocked(searchVenuesEnhanced)
const getSession = vi.mocked(auth.api.getSession) as unknown as ReturnType<
  typeof vi.fn
>
const getUrl = (qs: string, headers: Record<string, string> = {}) =>
  GET(new NextRequest(`http://localhost/api/venues/search?${qs}`, { headers }))

describe("GET /api/venues/search after the limit check", () => {
  beforeEach(() => {
    search.mockResolvedValue([])
    getSession.mockResolvedValue(null)
  })

  it.each([["q=ab"], ["q="], [`q=${"a".repeat(101)}`], [""]])(
    "returns an empty list for a missing or out-of-range query (%s)",
    async (qs) => {
      const res = await getUrl(qs)
      expect(await res.json()).toEqual([])
      expect(search).not.toHaveBeenCalled()
    }
  )

  it("passes valid coordinates to the search", async () => {
    await getUrl("q=berlin&lat=52.5&lon=13.4")
    expect(search).toHaveBeenCalledWith("berlin", {
      userId: undefined,
      lat: 52.5,
      lon: 13.4,
    })
  })

  it("ignores coordinates that are out of range", async () => {
    await getUrl("q=berlin&lat=99&lon=999")
    expect(search).toHaveBeenCalledWith("berlin", {
      userId: undefined,
      lat: undefined,
      lon: undefined,
    })
  })

  it("falls back to the edge geolocation headers", async () => {
    await getUrl("q=berlin", {
      "x-vercel-ip-latitude": "48.1",
      "x-vercel-ip-longitude": "11.5",
    })
    expect(search).toHaveBeenCalledWith("berlin", {
      userId: undefined,
      lat: 48.1,
      lon: 11.5,
    })
  })

  it("personalizes results for a signed-in user", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" } })
    await getUrl("q=berlin")
    expect(search).toHaveBeenCalledWith(
      "berlin",
      expect.objectContaining({ userId: "u1" })
    )
  })

  it("still searches when the session lookup throws", async () => {
    getSession.mockRejectedValue(new Error("auth down"))
    const res = await getUrl("q=berlin")
    expect(res.status).toBe(200)
  })

  it("answers 500 when the search fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    search.mockRejectedValue(new Error("upstream"))
    const res = await getUrl("q=berlin")
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: "Failed to search venues" })
  })
})
