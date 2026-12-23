import { describe, it, expect, vi, beforeEach } from "vitest"

const { mockMb, mockLf, mockSearchBands, mockCapture } = vi.hoisted(() => ({
  mockMb: vi.fn(),
  mockLf: vi.fn(),
  mockSearchBands: vi.fn(),
  mockCapture: vi.fn(),
}))

// Mirrors Next's behavior that matters here: only resolved values are stored,
// a rejected callback propagates and leaves the cache untouched.
const cacheStore = new Map<string, unknown>()
vi.mock("next/cache", () => ({
  unstable_cache:
    <A extends unknown[], R>(
      fn: (...args: A) => Promise<R>,
      keyParts: string[]
    ) =>
    async (...args: A): Promise<R> => {
      const key = JSON.stringify([keyParts, args])
      if (cacheStore.has(key)) return cacheStore.get(key) as R
      const value = await fn(...args)
      cacheStore.set(key, value)
      return value
    },
}))
vi.mock("@sentry/nextjs", () => ({ captureException: mockCapture }))
vi.mock("@/utils/musicbrainz", () => ({ searchMusicBrainzArtists: mockMb }))
vi.mock("@/utils/lastfm", () => ({ searchLastFmArtists: mockLf }))
vi.mock("@/lib/bands", () => ({ searchBands: mockSearchBands }))

import {
  mergeBandSearchResults,
  searchBandsWithSuggestions,
} from "../bandSearchMerge"

const dbBand = {
  id: "b1",
  name: "Local Band",
  slug: "local-band",
  url: "/band/local-band",
}

beforeEach(() => {
  cacheStore.clear()
  mockMb.mockReset()
  mockLf.mockReset()
  mockSearchBands.mockReset()
  mockCapture.mockReset()
  mockSearchBands.mockResolvedValue([])
  mockMb.mockResolvedValue({ ok: true, items: [] })
  mockLf.mockResolvedValue({ ok: true, items: [] })
  vi.stubEnv("ENABLE_EXTERNAL_BAND_SUGGEST", "true")
  vi.stubEnv("ENABLE_LASTFM", "true")
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(console, "error").mockImplementation(() => {})
})

describe("searchBandsWithSuggestions", () => {
  it("does not remember a failed lookup: the next identical query refetches", async () => {
    mockMb.mockResolvedValueOnce({ ok: false })
    const first = await searchBandsWithSuggestions("metallica", 10)
    expect(first.externalUnavailable).toBe(true)

    mockMb.mockResolvedValueOnce({
      ok: true,
      items: [{ mbid: "m1", name: "Metallica" }],
    })
    const second = await searchBandsWithSuggestions("metallica", 10)

    expect(mockMb).toHaveBeenCalledTimes(2)
    expect(second.externalUnavailable).toBe(false)
    expect(second.results).toEqual([
      {
        kind: "suggestion",
        name: "Metallica",
        source: "musicbrainz",
        externalId: "m1",
      },
    ])
  })

  it("remembers a genuine zero-hit result", async () => {
    await searchBandsWithSuggestions("zzzzqqq", 10)
    const again = await searchBandsWithSuggestions("zzzzqqq", 10)

    expect(mockMb).toHaveBeenCalledTimes(1)
    expect(mockLf).toHaveBeenCalledTimes(1)
    expect(again).toEqual({ results: [], externalUnavailable: false })
  })

  it("keeps good results and caches only the healthy source when one fails", async () => {
    mockMb.mockResolvedValue({ ok: false })
    mockLf.mockResolvedValue({ ok: true, items: [{ name: "Metallica" }] })

    const first = await searchBandsWithSuggestions("metallica", 10)
    expect(first.externalUnavailable).toBe(false)
    expect(first.results).toHaveLength(1)

    await searchBandsWithSuggestions("metallica", 10)
    expect(mockMb).toHaveBeenCalledTimes(2) // failure not stored
    expect(mockLf).toHaveBeenCalledTimes(1) // success stored
  })

  it("flags unavailable when one source fails and the other has zero hits", async () => {
    mockLf.mockResolvedValue({ ok: false })
    const res = await searchBandsWithSuggestions("nothing", 10)
    expect(res).toEqual({ results: [], externalUnavailable: true })
  })

  it("flags unavailable when every source fails", async () => {
    mockMb.mockResolvedValue({ ok: false })
    mockLf.mockResolvedValue({ ok: false })
    const res = await searchBandsWithSuggestions("metallica", 10)
    expect(res.externalUnavailable).toBe(true)
  })

  it("still returns local matches and the flag when externals fail", async () => {
    mockSearchBands.mockResolvedValue([dbBand])
    mockMb.mockResolvedValue({ ok: false })
    mockLf.mockResolvedValue({ ok: false })

    const res = await searchBandsWithSuggestions("local", 10)
    expect(res.results).toEqual([{ kind: "db", ...dbBand }])
    expect(res.externalUnavailable).toBe(true)
  })

  it("never flags unavailable when external suggestions are disabled", async () => {
    vi.stubEnv("ENABLE_EXTERNAL_BAND_SUGGEST", "false")
    mockSearchBands.mockResolvedValue([dbBand])

    const res = await searchBandsWithSuggestions("local", 10)
    expect(res).toEqual({
      results: [{ kind: "db", ...dbBand }],
      externalUnavailable: false,
    })
    expect(mockMb).not.toHaveBeenCalled()
    expect(mockLf).not.toHaveBeenCalled()
  })

  it("does not call Last.fm when ENABLE_LASTFM is off", async () => {
    vi.stubEnv("ENABLE_LASTFM", "false")
    await searchBandsWithSuggestions("metallica", 10)
    expect(mockLf).not.toHaveBeenCalled()
    expect(mockMb).toHaveBeenCalledTimes(1)
  })

  it("reports unexpected errors to Sentry without query text and flags unavailable", async () => {
    mockMb.mockRejectedValue(new Error("boom"))
    const res = await searchBandsWithSuggestions("secret-band", 10)

    expect(res.externalUnavailable).toBe(true)
    expect(mockCapture).toHaveBeenCalledTimes(1)
    const logged = JSON.stringify([
      vi.mocked(console.warn).mock.calls,
      vi.mocked(console.error).mock.calls,
      mockCapture.mock.calls[0]?.[1],
    ])
    expect(logged).not.toContain("secret-band")
  })

  it("does not report expected unavailability to Sentry", async () => {
    mockMb.mockResolvedValue({ ok: false })
    await searchBandsWithSuggestions("metallica", 10)
    expect(mockCapture).not.toHaveBeenCalled()
  })
})

describe("mergeBandSearchResults", () => {
  const mb = [
    { mbid: "m1", name: "Alpha" },
    { mbid: "m2", name: "Beta" },
  ]
  const lf = [{ name: "beta" }, { name: "Gamma" }]

  it("lists local bands first and drops external duplicates of earlier rows", () => {
    const out = mergeBandSearchResults(
      [{ ...dbBand, name: "Alpha" }],
      { mb, lf },
      10
    )
    expect(out.map((r) => [r.kind, r.name])).toEqual([
      ["db", "Alpha"],
      ["suggestion", "Beta"],
      ["suggestion", "Gamma"],
    ])
  })

  it("drops a repeated local band", () => {
    const out = mergeBandSearchResults(
      [dbBand, { ...dbBand, id: "b2" }],
      { mb: [], lf: [] },
      10
    )
    expect(out).toHaveLength(1)
  })

  it.each([
    [1, "db"],
    [2, "musicbrainz"],
    [4, "lastfm"],
  ])("stops at the limit (%i)", (limit) => {
    const out = mergeBandSearchResults(
      [dbBand],
      { mb, lf: [{ name: "Gamma" }, { name: "Delta" }] },
      limit
    )
    expect(out).toHaveLength(limit)
  })
})
