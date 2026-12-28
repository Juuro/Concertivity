// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { getSession as readSession } from "@/lib/auth"
import { searchConcertCandidates } from "@/lib/concerts/aiSearch"
import { POST } from "./route"

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/concerts/aiSearch", () => ({
  searchConcertCandidates: vi.fn(),
  buildCreateInputFromSetlist: vi.fn(),
}))
vi.mock("@/lib/concerts/mutations/create", () => ({ createConcert: vi.fn() }))
vi.mock("@/lib/concerts/revalidate", () => ({
  revalidateConcertCaches: vi.fn(),
}))

const { enforce } = vi.hoisted(() => ({ enforce: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: enforce }))

const getSession = vi.mocked(readSession) as unknown as ReturnType<typeof vi.fn>

const body = { prose: "Stones London 1999" }
const post = () =>
  POST(
    new NextRequest("http://localhost/api/concerts/ai-search", {
      method: "POST",
      body: JSON.stringify(body),
    })
  )

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv("ENABLE_CONCERT_AI_SEARCH", "true")
  getSession.mockResolvedValue({ user: { id: "user_1" } })
  enforce.mockResolvedValue(null)
})

describe("POST /api/concerts/ai-search rate limiting", () => {
  it("does not count a request while the feature flag is off", async () => {
    vi.stubEnv("ENABLE_CONCERT_AI_SEARCH", "false")
    const res = await post()
    expect(res.status).toBe(403)
    expect(enforce).not.toHaveBeenCalled()
  })

  it("does not count an unauthenticated request", async () => {
    getSession.mockResolvedValue(null)
    const res = await post()
    expect(res.status).toBe(401)
    expect(enforce).not.toHaveBeenCalled()
  })

  it("keeps its limits, counts both user and address, and fails closed", async () => {
    enforce.mockResolvedValue(
      Response.json({ error: "rate_limited" }, { status: 429 })
    )
    await post()
    expect(enforce).toHaveBeenCalledWith(expect.anything(), {
      group: "external-cost",
      scope: "ai-search",
      userId: "user_1",
      user: { max: 10, window: "60 s" },
      ip: { max: 20, window: "60 s" },
      signedIn: "both",
      failClosed: true,
    })
  })

  it("passes a 429 through unchanged", async () => {
    const limited = Response.json(
      { error: "rate_limited", retryAfterSeconds: 60 },
      { status: 429, headers: { "Retry-After": "60" } }
    )
    enforce.mockResolvedValue(limited)
    const res = await post()
    expect(res).toBe(limited)
  })

  it("passes a 503 through unchanged", async () => {
    const unavailable = Response.json({ error: "unavailable" }, { status: 503 })
    enforce.mockResolvedValue(unavailable)
    const res = await post()
    expect(res.status).toBe(503)
  })
})

const search = vi.mocked(searchConcertCandidates)
const postBody = (raw: string) =>
  POST(
    new NextRequest("http://localhost/api/concerts/ai-search", {
      method: "POST",
      body: raw,
    })
  )

describe("POST /api/concerts/ai-search after the limit check", () => {
  it("rejects a body that is not JSON", async () => {
    const res = await postBody("not json")
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "Invalid JSON body" })
    expect(search).not.toHaveBeenCalled()
  })

  it("rejects prose that is too short", async () => {
    const res = await postBody(JSON.stringify({ prose: "a" }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "Tell me a bit more" })
  })

  it("returns the search result for valid prose", async () => {
    search.mockResolvedValue({ candidates: [], parsed: null, hint: null })
    const res = await post()
    expect(res.status).toBe(200)
    expect(search).toHaveBeenCalledWith("Stones London 1999", "user_1")
  })

  it("answers 503 with Retry-After when the search itself fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    search.mockRejectedValue(new Error("groq down"))
    const res = await post()
    expect(res.status).toBe(503)
    expect(res.headers.get("Retry-After")).toBe("30")
    expect(await res.json()).toEqual({
      error: "Search is unavailable right now. Please use the form below.",
    })
  })
})
