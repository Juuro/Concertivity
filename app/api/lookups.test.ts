// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { GET as bandName } from "./bands/validate/route"
import { GET as festivalSearch } from "./festivals/search/route"
import { GET as festivalName } from "./festivals/validate/route"

const mocks = vi.hoisted(() => ({
  searchFestivals: vi.fn(),
  searchArtist: vi.fn(),
  searchEvent: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => ({ user: { id: "u1" } })) } },
}))
vi.mock("@/lib/festivals", () => ({ searchFestivals: mocks.searchFestivals }))
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/utils/musicbrainz", () => ({
  searchMusicBrainzArtist: mocks.searchArtist,
  searchMusicBrainzEvent: mocks.searchEvent,
}))

const request = (path: string) => new NextRequest(`http://localhost${path}`)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.searchFestivals.mockResolvedValue([])
})

describe("festival search input", () => {
  const search = (query: string) =>
    festivalSearch(request(`/api/festivals/search?${query}`))

  test("trims and shortens the text", async () => {
    await search(`q=${encodeURIComponent(`  ${"a".repeat(150)}  `)}`)
    expect(mocks.searchFestivals).toHaveBeenCalledWith("a".repeat(100), 10)
  })

  test.each([
    ["abc", 10],
    ["-1", 1],
    ["999", 50],
  ])("limit=%s gives %i", async (limit, expected) => {
    await search(`q=rock&limit=${limit}`)
    expect(mocks.searchFestivals).toHaveBeenCalledWith("rock", expected)
  })

  test("returns nothing for text that is too short", async () => {
    expect(await (await search("q=%20a%20")).json()).toEqual([])
    expect(mocks.searchFestivals).not.toHaveBeenCalled()
  })
})

describe.each([
  ["band", bandName, mocks.searchArtist],
  ["festival", festivalName, mocks.searchEvent],
])("%s name check input", (_label, handler, lookup) => {
  test.each(["", "a", "a".repeat(201), "a%00b"])("refuses %s", async (name) => {
    expect((await handler(request(`/x?name=${name}`))).status).toBe(400)
    expect(lookup).not.toHaveBeenCalled()
  })
})

describe("band name check", () => {
  const check = async (name: string) =>
    (await bandName(request(`/x?name=${name}`))).json()

  test("offers the MusicBrainz name for a near miss", async () => {
    mocks.searchArtist.mockResolvedValue({ mbid: "m1", name: "Radiohead" })
    expect(await check("Radiohed")).toEqual({
      found: true,
      name: "Radiohead",
      correctedName: "Radiohead",
      source: "musicbrainz",
    })
  })

  test("offers no correction when only the case differs", async () => {
    mocks.searchArtist.mockResolvedValue({ mbid: "m1", name: "Radiohead" })
    expect(await check("radiohead")).toEqual({
      found: true,
      name: "Radiohead",
      source: "musicbrainz",
    })
  })

  test("keeps keyboard punctuation when only its style differs", async () => {
    mocks.searchArtist.mockResolvedValue({
      mbid: "m1",
      name: "Guns N\u2019 Roses",
    })
    expect(await check("guns%20n'%20roses")).toEqual({
      found: true,
      name: "Guns N' Roses",
      source: "musicbrainz",
    })
  })

  test("refuses to answer when MusicBrainz is switched off", async () => {
    vi.stubEnv("ENABLE_MUSICBRAINZ", "false")
    try {
      const response = await bandName(request("/x?name=Radiohead"))
      expect(response.status).toBe(503)
      expect(mocks.searchArtist).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  test("reports a miss as not found", async () => {
    mocks.searchArtist.mockResolvedValueOnce(null)
    expect(await check("Nobody")).toEqual({ found: false })
  })

  test("does not report a failed check as not found", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.searchArtist.mockRejectedValueOnce(new Error("down"))
    const response = await bandName(request("/x?name=Metallica"))
    expect(response.status).toBe(503)
    expect(await response.json()).not.toHaveProperty("found")
  })
})
