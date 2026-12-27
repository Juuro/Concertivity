// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { auth } from "@/lib/auth"
import { enrichBandData } from "@/lib/bands"
import { POST } from "./route"

const { create, findFirst, findUnique } = vi.hoisted(() => ({
  create: vi.fn(),
  findFirst: vi.fn(),
  findUnique: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => ({ user: { id: "u1" } })) } },
}))
vi.mock("@/lib/bands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bands")>()),
  enrichBandData: vi.fn(),
}))
vi.mock("@/lib/concerts/read", () => ({ getConcertsByBand: vi.fn() }))
vi.mock("@/lib/prisma", () => ({
  prisma: { band: { create, findFirst, findUnique } },
}))

const post = (body: unknown = { name: "Tool" }) =>
  POST(
    new NextRequest("http://localhost/api/bands", {
      method: "POST",
      body: JSON.stringify(body),
    })
  )

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  findFirst.mockResolvedValue(null)
  findUnique.mockResolvedValue(null)
  create.mockImplementation(async ({ data }) => ({ id: "b2", ...data }))
})

describe("POST /api/bands for an existing band", () => {
  test("returns the matching band after a concurrent insert", async () => {
    const band = { id: "b9", name: "TOOL", slug: "tool" }
    create.mockRejectedValueOnce({ code: "P2002" })
    findUnique.mockResolvedValue({ ...band, createdById: "other" })
    const res = await post()
    expect(res.status).toBe(409)
    expect((await res.json()).band).toEqual(band)
    expect(enrichBandData).not.toHaveBeenCalled()
  })

  test("does not replace a caller's slug or offer a different band", async () => {
    create.mockRejectedValueOnce({ code: "P2002" })
    findUnique.mockResolvedValue({ id: "b1", name: "44", slug: "44" })
    const res = await post({ name: "+44", slug: "44" })
    expect(res.status).toBe(409)
    expect((await res.json()).band).toBeNull()
    expect(create).toHaveBeenCalledTimes(1)
  })

  test("reuses the existing URL even if the name does not slugify", async () => {
    const band = { id: "b1", name: "Ария", slug: "aria" }
    findFirst.mockResolvedValue(band)
    const res = await post({ name: "АРИЯ" })
    expect(res.status).toBe(409)
    expect((await res.json()).band).toEqual(band)
    expect(create).not.toHaveBeenCalled()
  })

  test("creates a different URL when generated slugs collide", async () => {
    create.mockRejectedValueOnce({ code: "P2002" })
    findUnique.mockResolvedValue({ id: "b1", name: "44", slug: "44" })
    const res = await post({ name: "+44" })
    expect(res.status).toBe(201)
    const band = await res.json()
    expect(band.name).toBe("+44")
    expect(band.slug).not.toBe("44")
    expect(band.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  test("answers 409 without a band when the lookup fails", async () => {
    create.mockRejectedValueOnce({ code: "P2002" })
    findUnique.mockRejectedValue(new Error("down"))
    const res = await post()
    expect(res.status).toBe(409)
    expect((await res.json()).band).toBeNull()
  })
})

describe("POST /api/bands", () => {
  test("honors a custom slug", async () => {
    const res = await post({ name: "Ария", slug: "aria" })
    expect(res.status).toBe(201)
    expect((await res.json()).url).toBe("/band/aria/")
    expect(enrichBandData).toHaveBeenCalledWith("b2", "Ария")
  })

  test("generates distinct, routable slugs without Latin characters", async () => {
    const slugs = new Set<string>()
    for (const name of ["唐朝", "日本語", "Ария", "!!!", "龍".repeat(200)]) {
      const res = await post({ name, slug: "" })
      expect(res.status).toBe(201)
      const band = await res.json()
      expect(band.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(band.slug.length).toBeLessThanOrEqual(400)
      expect(band.url).toBe(`/band/${band.slug}/`)
      expect(slugs.has(band.slug)).toBe(false)
      slugs.add(band.slug)
    }
  })

  test("needs a name", async () => {
    expect((await post({})).status).toBe(400)
  })

  test("answers 500 for another failure", async () => {
    create.mockRejectedValue(new Error("down"))
    expect((await post()).status).toBe(500)
  })
})

describe("POST /api/bands input", () => {
  const raw = (body?: string) =>
    POST(
      new NextRequest("http://localhost/api/bands", { method: "POST", body })
    )

  test.each([
    ["no name", {}],
    ["blank name", { name: "   " }],
    ["non-text name", { name: 5 }],
    ["long name", { name: "a".repeat(201) }],
    ["null character", { name: "a\u0000" }],
    ["bad slug", { name: "Tool", slug: "Not A Slug" }],
    ["script website", { name: "Tool", websiteUrl: "javascript:alert(1)" }],
    ["bad Last.fm link", { name: "Tool", lastfmUrl: "ftp://x.example" }],
    ["genres not a list", { name: "Tool", genres: "rock" }],
    ["too many genres", { name: "Tool", genres: Array(21).fill("rock") }],
    ["long genre", { name: "Tool", genres: ["a".repeat(51)] }],
    ["empty genre", { name: "Tool", genres: [""] }],
    ["blank genre", { name: "Tool", genres: ["rock", "  "] }],
    ["long bio", { name: "Tool", bio: "a".repeat(5001) }],
    ["long slug", { name: "Tool", slug: "a".repeat(401) }],
    [
      "long website URL",
      { name: "Tool", websiteUrl: `https://a.com/${"a".repeat(2048)}` },
    ],
  ])("refuses %s", async (_label, body) => {
    const res = await post(body)
    expect(res.status).toBe(400)
    expect(typeof (await res.json()).error).toBe("string")
    expect(create).not.toHaveBeenCalled()
    expect(enrichBandData).not.toHaveBeenCalled()
  })

  test.each([undefined, "{", "[]"])("refuses the body %s", async (body) => {
    expect((await raw(body)).status).toBe(400)
    expect(create).not.toHaveBeenCalled()
  })

  test("creates a band from what the concert form sends", async () => {
    expect((await post({ name: " Tool " })).status).toBe(201)
    expect(create).toHaveBeenCalledWith({
      data: { name: "Tool", slug: "tool", createdById: "u1", genres: [] },
    })
  })

  test("treats empty and null optionals as absent", async () => {
    await post({ name: "Tool", websiteUrl: "", bio: null, genres: null })
    expect(create).toHaveBeenCalledWith({
      data: { name: "Tool", slug: "tool", createdById: "u1", genres: [] },
    })
  })

  test("answers 401 before looking at the input", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValueOnce(null)
    expect((await post({ name: 5 })).status).toBe(401)
  })
})
