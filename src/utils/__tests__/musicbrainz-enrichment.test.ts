import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const fetchMock = vi.fn()

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  })
}

type Route = () => Response | Promise<Response>
type Routes = Partial<
  Record<"search" | "lookup" | "event" | "wikidata" | "commons", Route>
>

const happy = {
  search: () =>
    json({ artists: [{ id: "mbid-1", name: "Radiohead", score: 100 }] }),
  lookup: () =>
    json({
      relations: [
        {
          type: "wikidata",
          url: { resource: "https://www.wikidata.org/wiki/Q44190" },
        },
        {
          type: "official homepage",
          url: { resource: "https://radiohead.com" },
        },
      ],
    }),
  wikidata: () =>
    json({
      entities: {
        Q44190: {
          claims: { P18: [{ mainsnak: { datavalue: { value: "Band.jpg" } } }] },
        },
      },
    }),
  commons: () =>
    json({
      query: {
        pages: {
          "1": {
            title: "File:Band.jpg",
            imageinfo: [
              {
                url: "https://upload.wikimedia.org/full.jpg",
                thumburl: "https://upload.wikimedia.org/thumb.jpg",
              },
            ],
          },
        },
      },
    }),
  event: () => json({ events: [{ id: "e1", name: "Fest", score: 100 }] }),
} satisfies Routes

function route(overrides: Routes = {}) {
  const routes = { ...happy, ...overrides }
  fetchMock.mockImplementation(async (input: string) => {
    const url = new URL(String(input))
    if (url.hostname === "musicbrainz.org") {
      if (url.pathname.startsWith("/ws/2/event")) return routes.event()
      if (url.pathname.startsWith("/ws/2/artist/")) {
        return url.searchParams.has("query") ? routes.search() : routes.lookup()
      }
    }
    if (url.hostname === "www.wikidata.org") return routes.wikidata()
    if (url.hostname === "commons.wikimedia.org") return routes.commons()
    throw new Error(`unexpected url ${url.href}`)
  })
}

async function load() {
  vi.resetModules()
  return import("../musicbrainz")
}

/** Run a promise-returning call while advancing fake timers until it settles. */
async function settle<T>(promise: Promise<T>, ms = 120_000): Promise<T> {
  // Step the clock so timers that are only scheduled after earlier awaits
  // (retry backoff) still fire before the budget runs out.
  let done = false
  promise.then(
    () => {
      done = true
    },
    () => {
      done = true
    }
  )
  for (let elapsed = 0; elapsed < ms && !done; elapsed += 500) {
    await vi.advanceTimersByTimeAsync(500)
  }
  return promise
}

describe("musicbrainz enrichment", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    vi.stubGlobal("fetch", fetchMock)
    vi.stubEnv("ENABLE_MUSICBRAINZ", "true")
    vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.spyOn(console, "error").mockImplementation(() => {})
    route()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  describe("searchMusicBrainzArtist", () => {
    const search = async (name: string) => {
      const { searchMusicBrainzArtist } = await load()
      return settle(searchMusicBrainzArtist(name))
    }

    it("finds nothing and sends no request when the feature flag is off", async () => {
      vi.stubEnv("ENABLE_MUSICBRAINZ", "false")
      await expect(search("Radiohead")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("prefers an exact case-insensitive name match", async () => {
      route({
        search: () =>
          json({
            artists: [
              { id: "a", name: "Radiohead Tribute", score: 100 },
              { id: "b", name: "RADIOHEAD", score: 80 },
            ],
          }),
      })
      await expect(search("radiohead")).resolves.toEqual({
        mbid: "b",
        name: "RADIOHEAD",
      })
    })

    it("falls back to the first hit and returns null for no hits", async () => {
      route({
        search: () =>
          json({ artists: [{ id: "a", name: "Something Else", score: 90 }] }),
      })
      await expect(search("zzz")).resolves.toEqual({
        mbid: "a",
        name: "Something Else",
      })

      route({ search: () => json({ artists: [] }) })
      await expect(search("zzz")).resolves.toBeNull()
    })

    it("skips an odd entry and refuses an unusable response", async () => {
      route({
        search: () => json({ artists: [{ id: 1 }, { id: "a", name: "Tool" }] }),
      })
      await expect(search("tool")).resolves.toEqual({ mbid: "a", name: "Tool" })

      for (const body of [{ error: "x" }, { artists: [{ id: 1 }] }, null]) {
        route({ search: () => json(body) })
        await expect(search("tool")).rejects.toThrow()
      }
    })

    it("throws on a repeated 503 and on other error statuses", async () => {
      route({ search: () => new Response("", { status: 503 }) })
      await expect(search("x")).rejects.toThrow(/rate limit/)
      expect(fetchMock).toHaveBeenCalledTimes(2)

      fetchMock.mockClear()
      route({ search: () => new Response("", { status: 500 }) })
      await expect(search("x")).rejects.toThrow(/500/)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it("recovers from a single 503", async () => {
      let searches = 0
      route({
        search: () =>
          ++searches === 1 ? new Response("", { status: 503 }) : happy.search(),
      })
      await expect(search("Radiohead")).resolves.toEqual({
        mbid: "mbid-1",
        name: "Radiohead",
      })
    })

    it("takes its turn and keeps MusicBrainz requests a second apart", async () => {
      const { searchMusicBrainzArtist, getArtistWebsiteUrl } = await load()
      const sentAt: number[] = []
      const timed = (reply: Route) => () => {
        sentAt.push(Date.now())
        return reply()
      }
      route({ search: timed(happy.search), lookup: timed(happy.lookup) })
      await settle(
        Promise.all([
          getArtistWebsiteUrl("Radiohead"),
          searchMusicBrainzArtist("Tool"),
          searchMusicBrainzArtist("Muse"),
        ])
      )
      expect(sentAt).toHaveLength(4)
      for (let i = 1; i < sentAt.length; i++) {
        expect(sentAt[i] - sentAt[i - 1]).toBeGreaterThanOrEqual(1000)
      }
    })

    it("prefers a match that differs only in punctuation style", async () => {
      route({
        search: () =>
          json({
            artists: [
              { id: "a", name: "Guns N\u2019 Roses Tribute" },
              { id: "b", name: "Guns N\u2019 Roses" },
            ],
          }),
      })
      await expect(search("Guns N' Roses")).resolves.toMatchObject({
        mbid: "b",
      })
    })

    it("escapes query syntax in the name", async () => {
      await search("AC/DC")
      const url = new URL(String(fetchMock.mock.calls[0][0]))
      expect(url.searchParams.get("query")).toBe("artist:AC\\/DC")
    })

    it("stops waiting for a busy slot and leaves the queue intact", async () => {
      const { searchMusicBrainzArtist, getArtistWebsiteUrl } = await load()
      let searches = 0
      route({
        search: () =>
          ++searches === 1
            ? new Response(new ReadableStream()) // holds the slot for 10 s
            : happy.search(),
      })
      const website = getArtistWebsiteUrl("Radiohead")
      const startedAt = Date.now()
      await expect(settle(searchMusicBrainzArtist("Tool"))).rejects.toThrow(
        /busy/
      )
      expect(Date.now() - startedAt).toBeLessThanOrEqual(5_500)
      expect(searches).toBe(1)

      await expect(settle(website)).resolves.toBe("https://radiohead.com")
      await expect(
        settle(searchMusicBrainzArtist("Radiohead"))
      ).resolves.toMatchObject({ name: "Radiohead" })
    })

    it("gives up on a stalled body and lets the next lookup through", async () => {
      const { searchMusicBrainzArtist, getArtistWebsiteUrl } = await load()
      route({ search: () => new Response(new ReadableStream()) })
      await expect(
        settle(searchMusicBrainzArtist("Tool"), 15_000)
      ).rejects.toThrow(/timed out/)

      route()
      await expect(
        settle(getArtistWebsiteUrl("Radiohead"), 15_000)
      ).resolves.toBe("https://radiohead.com")
    })
  })

  describe("searchMusicBrainzEvent", () => {
    it("returns null for a blank name without fetching", async () => {
      const { searchMusicBrainzEvent } = await load()
      await expect(searchMusicBrainzEvent("  ")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("prefers an exact match, else the first event, else null", async () => {
      const { searchMusicBrainzEvent } = await load()
      route({
        event: () =>
          json({
            events: [
              { id: "1", name: "Fest Warmup", score: 100 },
              { id: "2", name: "FEST", score: 70 },
            ],
          }),
      })
      await expect(searchMusicBrainzEvent("fest")).resolves.toEqual({
        name: "FEST",
      })

      route({
        event: () => json({ events: [{ id: "1", name: "Other", score: 1 }] }),
      })
      await vi.advanceTimersByTimeAsync(2000)
      await expect(searchMusicBrainzEvent("fest")).resolves.toEqual({
        name: "Other",
      })

      route({ event: () => json({ events: [] }) })
      await vi.advanceTimersByTimeAsync(2000)
      await expect(searchMusicBrainzEvent("fest")).resolves.toBeNull()
    })

    it("returns null on an error status", async () => {
      const { searchMusicBrainzEvent } = await load()
      route({ event: () => new Response("", { status: 500 }) })
      await expect(searchMusicBrainzEvent("fest")).resolves.toBeNull()
    })

    it("returns null on 503 and pauses further calls (cooldown)", async () => {
      const { searchMusicBrainzEvent } = await load()
      route({ event: () => new Response("", { status: 503 }) })
      await expect(searchMusicBrainzEvent("fest")).resolves.toBeNull()
      fetchMock.mockClear()

      await expect(searchMusicBrainzEvent("fest")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe("getArtistImageUrl", () => {
    it("returns null when the feature flag is off or the name is blank", async () => {
      const { getArtistImageUrl } = await load()
      await expect(getArtistImageUrl("  ")).resolves.toBeNull()

      vi.stubEnv("ENABLE_MUSICBRAINZ", "false")
      await expect(getArtistImageUrl("Radiohead")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("walks MusicBrainz → Wikidata → Commons and caches the thumbnail", async () => {
      const { getArtistImageUrl } = await load()
      const first = getArtistImageUrl("Radiohead")
      await expect(settle(first, 10_000)).resolves.toBe(
        "https://upload.wikimedia.org/thumb.jpg"
      )
      const calls = fetchMock.mock.calls.length

      await expect(getArtistImageUrl("radiohead")).resolves.toBe(
        "https://upload.wikimedia.org/thumb.jpg"
      )
      expect(fetchMock.mock.calls.length).toBe(calls)
    })

    it("shares one in-flight lookup between concurrent callers", async () => {
      const { getArtistImageUrl } = await load()
      const a = getArtistImageUrl("Radiohead")
      const b = getArtistImageUrl("Radiohead")
      await vi.advanceTimersByTimeAsync(10_000)
      await expect(a).resolves.toBe(await b)
      expect(
        fetchMock.mock.calls.filter(([u]) => String(u).includes("?query="))
          .length
      ).toBe(1)
    })

    it("falls back to the full image url when there is no thumbnail", async () => {
      const { getArtistImageUrl } = await load()
      route({
        commons: () =>
          json({
            query: {
              pages: { "1": { imageinfo: [{ url: "https://x/full.jpg" }] } },
            },
          }),
      })
      await expect(
        settle(getArtistImageUrl("Radiohead"), 10_000)
      ).resolves.toBe("https://x/full.jpg")
    })

    it.each([
      ["artist not found", { search: () => json({ artists: [] }) }],
      ["no wikidata relation", { lookup: () => json({ relations: [] }) }],
      [
        "wikidata id that is not a Q-id",
        {
          lookup: () =>
            json({
              relations: [
                { type: "wikidata", url: { resource: "https://x/notq" } },
              ],
            }),
        },
      ],
      [
        "no P18 image claim",
        { wikidata: () => json({ entities: { Q44190: { claims: {} } } }) },
      ],
      [
        "commons page missing",
        { commons: () => json({ query: { pages: { "-1": {} } } }) },
      ],
      ["commons without pages", { commons: () => json({ query: {} }) }],
    ] as [string, Routes][])("returns null: %s", async (_name, overrides) => {
      const { getArtistImageUrl } = await load()
      route(overrides)
      await expect(
        settle(getArtistImageUrl("Radiohead"), 10_000)
      ).resolves.toBeNull()
    })

    it.each(["search", "lookup", "wikidata", "commons"] as const)(
      "gives up on a stalled %s body without remembering a miss",
      async (step) => {
        const { getArtistImageUrl } = await load()
        route({ [step]: () => new Response(new ReadableStream()) })
        await expect(settle(getArtistImageUrl("Radiohead"))).resolves.toBeNull()

        route()
        await expect(settle(getArtistImageUrl("Radiohead"))).resolves.toBe(
          "https://upload.wikimedia.org/thumb.jpg"
        )
      }
    )

    it.each([
      ["search", { artists: "no list" }],
      ["lookup", { relations: "no list" }],
      ["wikidata", { error: { code: "x" } }],
      [
        "wikidata",
        {
          entities: {
            Q44190: {
              claims: { P18: [{ mainsnak: { datavalue: { value: 1 } } }] },
            },
          },
        },
      ],
      ["commons", { query: { pages: { "1": { imageinfo: [{ url: 1 }] } } } }],
    ] as const)("finds nothing in an odd %s response", async (step, body) => {
      const { getArtistImageUrl } = await load()
      route({ [step]: () => json(body) })
      await expect(
        settle(getArtistImageUrl("Radiohead"), 10_000)
      ).resolves.toBeNull()
    })

    it("skips an odd relation and keeps the rest", async () => {
      const { getArtistWebsiteUrl } = await load()
      route({
        lookup: () =>
          json({
            relations: [
              { type: "official homepage" },
              {
                type: "official homepage",
                url: { resource: "https://radiohead.com" },
              },
            ],
          }),
      })
      await expect(
        settle(getArtistWebsiteUrl("Radiohead"), 10_000)
      ).resolves.toBe("https://radiohead.com")
    })

    it("caches a permanent failure (non-network error status)", async () => {
      const { getArtistImageUrl } = await load()
      route({ lookup: () => new Response("", { status: 500 }) })
      await expect(
        settle(getArtistImageUrl("Radiohead"), 10_000)
      ).resolves.toBeNull()
      fetchMock.mockClear()

      await expect(getArtistImageUrl("Radiohead")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("treats wikidata/commons error statuses as permanent failures", async () => {
      const { getArtistImageUrl } = await load()
      route({ wikidata: () => new Response("", { status: 500 }) })
      await expect(
        settle(getArtistImageUrl("A Band"), 10_000)
      ).resolves.toBeNull()

      route({ commons: () => new Response("", { status: 500 }) })
      await expect(
        settle(getArtistImageUrl("B Band"), 10_000)
      ).resolves.toBeNull()
    })

    it("retries once after a 503, then gives up while the cooldown holds", async () => {
      const { getArtistImageUrl } = await load()
      route({ search: () => new Response("", { status: 503 }) })

      await expect(settle(getArtistImageUrl("Radiohead"))).resolves.toBeNull()
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("Retrying after")
      )

      // Cooldown is active: a new artist is skipped without fetching.
      fetchMock.mockClear()
      await expect(getArtistImageUrl("Other Band")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("recovers from a single 503 without pausing other lookups", async () => {
      const { getArtistImageUrl, getArtistWebsiteUrl } = await load()
      let searches = 0
      route({
        search: () =>
          ++searches === 1 ? new Response("", { status: 503 }) : happy.search(),
      })
      const both = Promise.all([
        getArtistImageUrl("Radiohead"),
        getArtistWebsiteUrl("Other Band"),
      ])

      await expect(settle(both, 15_000)).resolves.toEqual([
        "https://upload.wikimedia.org/thumb.jpg",
        "https://radiohead.com",
      ])
      // Failed attempt, its retry, and the other band.
      expect(searches).toBe(3)
    })

    it("gives up on a 503 once retries are exhausted and caches the miss", async () => {
      const { getArtistImageUrl } = await load()
      route({ search: () => new Response("", { status: 503 }) })
      // retryCount at the limit: no retry, goes straight to "Skipping".
      await expect(
        settle(getArtistImageUrl("Radiohead", 1), 10_000)
      ).resolves.toBeNull()
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("Skipping")
      )
    })

    it("retries transient network errors with backoff, then gives up uncached", async () => {
      const { getArtistImageUrl } = await load()
      fetchMock.mockRejectedValue(new Error("fetch failed"))

      await expect(settle(getArtistImageUrl("Radiohead"))).resolves.toBeNull()
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("Giving up")
      )
      // 1 initial attempt + 2 retries.
      expect(fetchMock).toHaveBeenCalledTimes(3)

      // Not cached: a later visit tries again.
      fetchMock.mockClear()
      route()
      await expect(
        settle(getArtistImageUrl("Radiohead"), 10_000)
      ).resolves.toBe("https://upload.wikimedia.org/thumb.jpg")
    })

    it("logs the cooldown pause at most once per interval", async () => {
      const { getArtistImageUrl } = await load()
      route({ search: () => new Response("", { status: 503 }) })
      await settle(getArtistImageUrl("Radiohead", 1), 10_000)
      vi.mocked(console.warn).mockClear()

      await getArtistImageUrl("Band A")
      await getArtistImageUrl("Band B")
      const paused = vi
        .mocked(console.warn)
        .mock.calls.filter(([m]) => String(m).includes("paused"))
      expect(paused).toHaveLength(1)
    })
  })

  describe("getArtistWebsiteUrl", () => {
    it("returns null when the flag is off or the name is blank", async () => {
      const { getArtistWebsiteUrl } = await load()
      await expect(getArtistWebsiteUrl(" ")).resolves.toBeNull()
      vi.stubEnv("ENABLE_MUSICBRAINZ", "false")
      await expect(getArtistWebsiteUrl("Radiohead")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("returns the official homepage, caches it and dedupes concurrent calls", async () => {
      const { getArtistWebsiteUrl } = await load()
      const a = getArtistWebsiteUrl("Radiohead")
      const b = getArtistWebsiteUrl("radiohead")
      await vi.advanceTimersByTimeAsync(10_000)
      await expect(a).resolves.toBe("https://radiohead.com")
      await expect(b).resolves.toBe("https://radiohead.com")
      const calls = fetchMock.mock.calls.length

      await expect(getArtistWebsiteUrl("Radiohead")).resolves.toBe(
        "https://radiohead.com"
      )
      expect(fetchMock.mock.calls.length).toBe(calls)
    })

    it("returns null and caches when the artist or homepage is missing", async () => {
      const { getArtistWebsiteUrl } = await load()
      route({ search: () => json({ artists: [] }) })
      await expect(
        settle(getArtistWebsiteUrl("Nobody"), 10_000)
      ).resolves.toBeNull()

      route({ lookup: () => json({ relations: [] }) })
      await expect(
        settle(getArtistWebsiteUrl("No Site"), 10_000)
      ).resolves.toBeNull()
    })

    it("caches a permanent failure", async () => {
      const { getArtistWebsiteUrl } = await load()
      route({ lookup: () => new Response("", { status: 500 }) })
      await expect(
        settle(getArtistWebsiteUrl("Radiohead"), 10_000)
      ).resolves.toBeNull()
      fetchMock.mockClear()

      await expect(getArtistWebsiteUrl("Radiohead")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("retries once after a 503, then pauses while the cooldown holds", async () => {
      const { getArtistWebsiteUrl } = await load()
      route({ search: () => new Response("", { status: 503 }) })

      await expect(settle(getArtistWebsiteUrl("Radiohead"))).resolves.toBeNull()
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("Retrying after")
      )

      fetchMock.mockClear()
      await expect(getArtistWebsiteUrl("Other Band")).resolves.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it("skips and caches the miss once 503 retries are exhausted", async () => {
      const { getArtistWebsiteUrl } = await load()
      route({ search: () => new Response("", { status: 503 }) })
      await expect(
        settle(getArtistWebsiteUrl("Radiohead", 1), 10_000)
      ).resolves.toBeNull()
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining("Skipping")
      )
    })

    it("retries transient network errors, then gives up uncached", async () => {
      const { getArtistWebsiteUrl } = await load()
      fetchMock.mockRejectedValue(new Error("fetch failed"))

      await expect(settle(getArtistWebsiteUrl("Radiohead"))).resolves.toBeNull()
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("Giving up")
      )
      expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    it("logs the cooldown pause at most once per interval", async () => {
      const { getArtistWebsiteUrl } = await load()
      route({ search: () => new Response("", { status: 503 }) })
      await settle(getArtistWebsiteUrl("Radiohead", 1), 10_000)
      vi.mocked(console.warn).mockClear()

      await getArtistWebsiteUrl("Band A")
      await getArtistWebsiteUrl("Band B")
      const paused = vi
        .mocked(console.warn)
        .mock.calls.filter(([m]) => String(m).includes("paused"))
      expect(paused).toHaveLength(1)
    })
  })

  describe("remembered artist", () => {
    const musicBrainzCalls = () =>
      fetchMock.mock.calls.filter(([u]) =>
        String(u).startsWith("https://musicbrainz.org/")
      ).length

    it("needs two MusicBrainz requests for image and website together", async () => {
      const { getArtistImageUrl, getArtistWebsiteUrl } = await load()
      const both = Promise.all([
        getArtistImageUrl("Radiohead"),
        getArtistWebsiteUrl("radiohead "),
      ])
      await expect(settle(both)).resolves.toEqual([
        "https://upload.wikimedia.org/thumb.jpg",
        "https://radiohead.com",
      ])
      expect(musicBrainzCalls()).toBe(2)
    })

    it("remembers that there is no such artist", async () => {
      const { getArtistImageUrl, getArtistWebsiteUrl } = await load()
      route({ search: () => json({ artists: [] }) })
      await settle(getArtistImageUrl("Nobody"))
      await settle(getArtistWebsiteUrl("Nobody"))
      expect(musicBrainzCalls()).toBe(1)
    })

    it("looks the artist up again after 10 minutes", async () => {
      const { getArtistImageUrl, getArtistWebsiteUrl } = await load()
      await settle(getArtistImageUrl("Radiohead"))
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      await settle(getArtistWebsiteUrl("Radiohead"))
      expect(musicBrainzCalls()).toBe(4)
    })

    it("does not remember a failure", async () => {
      const { getArtistImageUrl, getArtistWebsiteUrl } = await load()
      route({ lookup: () => new Response("", { status: 500 }) })
      await settle(getArtistImageUrl("Radiohead"))
      route()
      await expect(settle(getArtistWebsiteUrl("Radiohead"))).resolves.toBe(
        "https://radiohead.com"
      )
    })

    it("forgets the oldest artist beyond 500", async () => {
      const { getArtistImageUrl, getArtistWebsiteUrl } = await load()
      // One request per artist, so 501 of them fit into the 10 minutes.
      route({ search: () => json({ artists: [] }) })
      for (let i = 0; i <= 500; i++) {
        await settle(getArtistImageUrl(`Band ${i}`))
      }
      fetchMock.mockClear()
      await settle(getArtistWebsiteUrl("Band 500"))
      expect(musicBrainzCalls()).toBe(0)
      await settle(getArtistWebsiteUrl("Band 0"))
      expect(musicBrainzCalls()).toBe(1)
    })
  })
})
