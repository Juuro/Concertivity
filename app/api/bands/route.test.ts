// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { POST } from "./route"

const { createBand, enrichBandData, findBandByName, freeBandSlug, scheduled } =
  vi.hoisted(() => ({
    scheduled: [] as (() => Promise<void>)[],
    createBand: vi.fn(),
    enrichBandData: vi.fn(),
    findBandByName: vi.fn(),
    freeBandSlug: vi.fn(),
  }))

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<void>) => scheduled.push(task),
}))
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  getSession: vi.fn(async () => ({ user: { id: "u1" } })),
}))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/bands", () => ({
  createBand,
  enrichBandData,
  findBandByName,
  freeBandSlug,
}))

const post = (body: unknown = { name: "Tool" }) =>
  POST(
    new NextRequest("http://localhost/api/bands", {
      method: "POST",
      body: JSON.stringify(body),
    })
  )

const stored = (name: string, slug: string) => ({
  id: "b9",
  name,
  slug,
  createdById: "x",
})

beforeEach(() => {
  scheduled.length = 0
  findBandByName.mockReset().mockResolvedValue(null)
  freeBandSlug.mockReset().mockResolvedValue("free-slug")
  createBand.mockReset().mockImplementation(async (input) => ({
    id: "b2",
    ...input,
  }))
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("POST /api/bands for an existing band", () => {
  test.each([
    ["TOOL", "Tool", "tool", undefined],
    ["Guns N’ Roses", "Guns N' Roses", "guns-n-roses", undefined],
    ["АРИЯ", "Ария", "band-1", undefined],
    ["АРИЯ", "Ария", "band-1", "aria"],
  ])("offers the band that %s already has", async (typed, name, slug, sent) => {
    findBandByName.mockResolvedValue(stored(name, slug))
    const res = await post({ name: typed, slug: sent })
    expect(res.status).toBe(409)
    expect((await res.json()).band).toEqual({ id: "b9", name, slug })
    expect(createBand).not.toHaveBeenCalled()
  })

  test("does not offer a different band that shares the slug", async () => {
    findBandByName.mockResolvedValue(stored("44", "44"))
    const res = await post({ name: "+44" })
    expect(res.status).toBe(409)
    expect((await res.json()).band).toBeNull()
    expect(createBand).not.toHaveBeenCalled()
  })

  test("offers a band that was added at the same moment", async () => {
    findBandByName
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(stored("Tool", "tool"))
    createBand.mockRejectedValue({ code: "P2002" })
    const res = await post()
    expect(res.status).toBe(409)
    expect((await res.json()).band).toEqual({
      id: "b9",
      name: "Tool",
      slug: "tool",
    })
  })

  test("refuses a chosen slug that is taken, without a band", async () => {
    findBandByName.mockResolvedValue(stored("44", "44"))
    createBand.mockRejectedValue({ code: "P2002" })
    const res = await post({ name: "+44", slug: "taken" })
    expect(createBand).toHaveBeenCalled()
    expect(res.status).toBe(409)
    expect((await res.json()).band).toBeNull()
  })

  test("answers 409 without a band when the second lookup fails", async () => {
    findBandByName
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error("down"))
    createBand.mockRejectedValue({ code: "P2002" })
    const res = await post()
    expect(res.status).toBe(409)
    expect((await res.json()).band).toBeNull()
  })
})

describe("POST /api/bands", () => {
  test("creates the band with a slug that is free", async () => {
    expect((await post()).status).toBe(201)
    expect(freeBandSlug).toHaveBeenCalledWith("Tool")
    expect(createBand).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Tool", slug: "free-slug" })
    )
  })

  test("keeps a slug that the caller chose", async () => {
    expect((await post({ name: "Ария", slug: "aria" })).status).toBe(201)
    expect(createBand).toHaveBeenCalledWith(
      expect.objectContaining({ slug: "aria" })
    )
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
    freeBandSlug.mockResolvedValue("tool")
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
    ["genres not a list", { name: "Tool", genres: "rock" }],
    ["too many genres", { name: "Tool", genres: Array(21).fill("rock") }],
    ["long genre", { name: "Tool", genres: ["a".repeat(51)] }],
    ["empty genre", { name: "Tool", genres: [""] }],
    ["blank genre", { name: "Tool", genres: ["rock", "  "] }],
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
    expect(scheduled).toHaveLength(0)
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
    await post({ name: "Tool", websiteUrl: "", genres: null })
    expect(createBand).toHaveBeenCalledWith({
      name: "Tool",
      slug: "tool",
      createdById: "u1",
    })
  })

  test.each([
    { lastfmUrl: "https://www.last.fm/music/Tool", bio: "A band." },
    { lastfmUrl: "ftp://x.example", bio: "a".repeat(5001) },
    { lastfmUrl: 5, bio: {} },
  ])("ignores a Last.fm link and a biography", async (old) => {
    expect((await post({ name: "Tool", ...old })).status).toBe(201)
    expect(createBand).toHaveBeenCalledWith({
      name: "Tool",
      slug: "tool",
      createdById: "u1",
    })
  })

  test("enriches the new band after the response", async () => {
    await post()
    expect(enrichBandData).not.toHaveBeenCalled()
    expect(scheduled).toHaveLength(1)
    await scheduled[0]()
    expect(enrichBandData).toHaveBeenCalledWith("b1", "Tool")
  })

  test("creates the band even when enrichment fails", async () => {
    enrichBandData.mockRejectedValue(new Error("MusicBrainz down"))
    expect((await post()).status).toBe(201)
  })

  test("answers 401 before looking at the input", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null)
    expect((await post({ name: 5 })).status).toBe(401)
  })
})
