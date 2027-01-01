// @vitest-environment node
import { NextRequest, NextResponse } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { enforceRateLimit } from "@/lib/rate-limit"
import * as route from "./route"

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  getBand: vi.fn(),
  enrichBand: vi.fn(),
  checkBan: vi.fn(),
  logActivity: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  getSession: mocks.session,
}))
vi.mock("@/lib/ban", () => ({ checkUserBan: mocks.checkBan }))
vi.mock("@/lib/prisma", () => ({
  prisma: { adminActivity: { create: mocks.logActivity } },
}))
vi.mock("@/lib/bands", () => ({
  getBandBySlugLight: mocks.getBand,
  enrichBand: mocks.enrichBand,
}))

const call = (slug = "tool") =>
  route.POST(
    new NextRequest("http://localhost/api/bands/tool/enrich", {
      method: "POST",
    }),
    { params: Promise.resolve({ slug }) }
  )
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
  mocks.session.mockResolvedValue({ user: { id: "admin1", role: "admin" } })
  mocks.checkBan.mockResolvedValue({ banned: false })
  mocks.getBand.mockResolvedValue(band)
})

describe("POST /api/bands/[slug]/enrich", () => {
  test("cannot be started by following a link", () => {
    expect(route).not.toHaveProperty("GET")
  })

  test("rejects a signed-out caller", async () => {
    mocks.session.mockResolvedValue(null)
    expect((await call()).status).toBe(401)
    expect(mocks.enrichBand).not.toHaveBeenCalled()
  })

  test.each([{ role: "user" }, {}])(
    "refuses a caller without the admin role (%o)",
    async (role) => {
      mocks.session.mockResolvedValue({ user: { id: "u1", ...role } })
      mocks.getBand.mockResolvedValue(null)
      const res = await call()
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({ error: "Forbidden" })
      expect(enforceRateLimit).not.toHaveBeenCalled()
      expect(mocks.getBand).not.toHaveBeenCalled()
      expect(mocks.enrichBand).not.toHaveBeenCalled()
    }
  )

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

  describe("activity entry", () => {
    test.each([
      ["data is found", () => mocks.enrichBand.mockResolvedValue(true)],
      ["nothing is found", () => mocks.enrichBand.mockResolvedValue(false)],
      [
        "the lookup fails",
        () => mocks.enrichBand.mockRejectedValue(new Error("down")),
      ],
    ])("is written once, before the lookup, when %s", async (_case, setUp) => {
      setUp()
      await call()
      expect(mocks.logActivity).toHaveBeenCalledExactlyOnceWith({
        data: {
          userId: "admin1",
          action: "band_enrich",
          targetType: "band",
          targetId: "b1",
          details: { bandName: "Tool", imageOnly: false },
        },
      })
      expect(mocks.logActivity).toHaveBeenCalledBefore(mocks.enrichBand)
    })

    test("stops the enrichment when it cannot be saved", async () => {
      mocks.logActivity.mockRejectedValue(new Error("down"))
      const res = await call()
      expect(res.status).toBe(500)
      expect(await res.json()).toEqual({ error: "Failed to enrich band data" })
      expect(mocks.enrichBand).not.toHaveBeenCalled()
    })

    test.each([
      ["a signed-out caller", 401, () => mocks.session.mockResolvedValue(null)],
      [
        "a caller without the admin role",
        403,
        () =>
          mocks.session.mockResolvedValue({ user: { id: "u1", role: "user" } }),
      ],
      [
        "a caller over the limit",
        429,
        () =>
          vi
            .mocked(enforceRateLimit)
            .mockResolvedValue(new NextResponse(null, { status: 429 })),
      ],
      ["an unknown band", 404, () => mocks.getBand.mockResolvedValue(null)],
    ])("is not written for %s", async (_case, status, setUp) => {
      setUp()
      expect((await call()).status).toBe(status)
      expect(mocks.logActivity).not.toHaveBeenCalled()
      expect(mocks.enrichBand).not.toHaveBeenCalled()
    })

    test("is not written for an invalid slug", async () => {
      expect((await call("a".repeat(401))).status).toBe(404)
      expect(mocks.logActivity).not.toHaveBeenCalled()
      expect(mocks.enrichBand).not.toHaveBeenCalled()
    })

    test("is not written for a banned admin", async () => {
      mocks.checkBan.mockResolvedValue({ banned: true })
      const res = await call()
      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({
        error: "Your account has been suspended",
      })
      expect(mocks.logActivity).not.toHaveBeenCalled()
      expect(mocks.enrichBand).not.toHaveBeenCalled()
    })
  })
})
