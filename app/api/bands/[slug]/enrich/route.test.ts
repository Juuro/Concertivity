// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { GET } from "./route"

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  getBand: vi.fn(),
  enrichBand: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  getSession: mocks.session,
}))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/bands", () => ({
  getBandBySlugLight: mocks.getBand,
  enrichBand: mocks.enrichBand,
}))

const call = () =>
  GET(new NextRequest("http://localhost/api/bands/tool/enrich"), {
    params: Promise.resolve({ slug: "tool" }),
  })
const band = {
  id: "b1",
  name: "Tool",
  slug: "tool",
  url: "/band/tool/",
  imageUrl: null,
  imageEnrichedAt: null,
  websiteUrl: null,
  genres: [],
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.session.mockResolvedValue({ user: { id: "u1" } })
  mocks.getBand.mockResolvedValue(band)
})

describe("GET /api/bands/[slug]/enrich", () => {
  test("rejects a signed-out caller", async () => {
    mocks.session.mockResolvedValue(null)
    expect((await call()).status).toBe(401)
    expect(mocks.enrichBand).not.toHaveBeenCalled()
  })

  test("answers 404 for an unknown band", async () => {
    mocks.getBand.mockResolvedValue(null)
    expect((await call()).status).toBe(404)
    expect(mocks.enrichBand).not.toHaveBeenCalled()
  })

  test("says when nothing was found", async () => {
    mocks.enrichBand.mockResolvedValue(false)
    const res = await call()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      message: "No enrichment data available",
    })
  })

  test("returns the band as saved", async () => {
    mocks.enrichBand.mockResolvedValue(true)
    mocks.getBand
      .mockResolvedValueOnce(band)
      .mockResolvedValueOnce({ ...band, genres: ["art rock"] })
    expect(await (await call()).json()).toEqual({
      id: "b1",
      name: "Tool",
      slug: "tool",
      url: "/band/tool/",
      imageUrl: null,
      websiteUrl: null,
      genres: ["art rock"],
    })
    expect(mocks.enrichBand).toHaveBeenCalledWith("b1", "Tool")
  })

  test("answers 500 when saving fails", async () => {
    mocks.enrichBand.mockRejectedValue(new Error("down"))
    expect((await call()).status).toBe(500)
  })
})
