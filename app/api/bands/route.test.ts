// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { auth } from "@/lib/auth"
import { POST } from "./route"

const { createBand, enrichBandData, findUnique } = vi.hoisted(() => ({
  createBand: vi.fn(),
  enrichBandData: vi.fn(),
  findUnique: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => ({ user: { id: "u1" } })) } },
}))
vi.mock("@/lib/bands", () => ({ createBand, enrichBandData }))
vi.mock("@/lib/prisma", () => ({ prisma: { band: { findUnique } } }))

const post = (body: unknown = { name: "Tool" }) =>
  POST(
    new NextRequest("http://localhost/api/bands", {
      method: "POST",
      body: JSON.stringify(body),
    })
  )

beforeEach(() => {
  findUnique.mockReset()
  vi.spyOn(console, "error").mockImplementation(() => {})
  createBand.mockRejectedValue({ code: "P2002" })
})

describe("POST /api/bands for an existing band", () => {
  test("returns the band with the conflict", async () => {
    const band = { id: "b9", name: "TOOL", slug: "tool" }
    findUnique.mockResolvedValue(band)
    const res = await post()
    expect(res.status).toBe(409)
    expect((await res.json()).band).toEqual(band)
    expect(findUnique).toHaveBeenCalledWith({
      where: { slug: "tool" },
      select: { id: true, name: true, slug: true },
    })
  })

  test("does not offer a different band that shares the slug", async () => {
    findUnique.mockResolvedValue({ id: "b1", name: "44", slug: "44" })
    const res = await post({ name: "+44" })
    expect(res.status).toBe(409)
    expect((await res.json()).band).toBeNull()
  })

  test("looks nothing up for a name without a slug", async () => {
    const res = await post({ name: "Ария" })
    expect((await res.json()).band).toBeNull()
    expect(findUnique).not.toHaveBeenCalled()
  })

  test("answers 409 without a band when the lookup fails", async () => {
    findUnique.mockRejectedValue(new Error("down"))
    expect((await (await post()).json()).band).toBeNull()
  })
})

describe("POST /api/bands", () => {
  test("creates the band", async () => {
    createBand.mockResolvedValue({ id: "b2", name: "Tool", slug: "tool" })
    expect((await post()).status).toBe(201)
  })

  test("needs a name", async () => {
    expect((await post({})).status).toBe(400)
  })

  test("answers 500 for another failure", async () => {
    createBand.mockRejectedValue(new Error("down"))
    expect((await post()).status).toBe(500)
  })
})

describe("POST /api/bands input", () => {
  const raw = (body?: string) =>
    POST(
      new NextRequest("http://localhost/api/bands", { method: "POST", body })
    )

  beforeEach(() => {
    enrichBandData.mockReset()
    createBand.mockReset()
    createBand.mockResolvedValue({ id: "b1", name: "Tool", slug: "tool" })
  })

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
    expect(createBand).not.toHaveBeenCalled()
    expect(enrichBandData).not.toHaveBeenCalled()
  })

  test.each([undefined, "{", "[]"])("refuses the body %s", async (body) => {
    expect((await raw(body)).status).toBe(400)
    expect(createBand).not.toHaveBeenCalled()
  })

  test("creates a band from what the concert form sends", async () => {
    expect((await post({ name: " Tool " })).status).toBe(201)
    expect(createBand).toHaveBeenCalledWith({
      name: "Tool",
      slug: "tool",
      createdById: "u1",
    })
  })

  test("treats empty and null optionals as absent", async () => {
    await post({ name: "Tool", websiteUrl: "", bio: null, genres: null })
    expect(createBand).toHaveBeenCalledWith({
      name: "Tool",
      slug: "tool",
      createdById: "u1",
    })
  })

  test("answers 401 before looking at the input", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValueOnce(null)
    expect((await post({ name: 5 })).status).toBe(401)
  })
})
