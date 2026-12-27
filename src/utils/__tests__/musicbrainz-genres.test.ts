import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const fetchMock = vi.fn()

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status })

type Claim = { id?: string; rank?: string }
const claims = (...list: Claim[]) =>
  json({
    entities: {
      Q1: {
        claims: {
          P136: list.map(({ id, rank = "normal" }) => ({
            rank,
            mainsnak: id
              ? { snaktype: "value", datavalue: { value: { id } } }
              : { snaktype: "somevalue" },
          })),
        },
      },
    },
  })

const labels = (names: Record<string, string | null>) =>
  json({
    entities: Object.fromEntries(
      Object.entries(names).map(([id, value]) => [
        id,
        { labels: value === null ? {} : { en: { value, language: "mul" } } },
      ])
    ),
  })

type Reply = () => Response | Promise<Response>
interface Replies {
  search: Reply
  lookup: Reply
  claims: Reply
  labels: Reply
}

const happy: Replies = {
  search: () => json({ artists: [{ id: "mbid-1", name: "Radiohead" }] }),
  lookup: () =>
    json({
      relations: [
        {
          type: "wikidata",
          url: { resource: "https://www.wikidata.org/wiki/Q1" },
        },
        {
          type: "official homepage",
          url: { resource: "https://radiohead.com" },
        },
      ],
    }),
  claims: () => claims({ id: "Q10" }, { id: "Q11" }),
  labels: () => labels({ Q10: "art rock", Q11: "alternative rock" }),
}

function route(overrides: Partial<Replies> = {}) {
  const replies = { ...happy, ...overrides }
  fetchMock.mockImplementation(async (input: string) => {
    const url = new URL(String(input))
    if (url.hostname === "musicbrainz.org") {
      return url.searchParams.has("query") ? replies.search() : replies.lookup()
    }
    if (url.hostname === "www.wikidata.org") {
      return url.searchParams.get("props") === "labels"
        ? replies.labels()
        : replies.claims()
    }
    throw new Error(`unexpected url ${url.href}`)
  })
}

const callsTo = (host: string) =>
  fetchMock.mock.calls
    .map(([u]) => new URL(String(u)))
    .filter((u) => u.hostname === host)

async function load() {
  vi.resetModules()
  return import("../musicbrainz")
}

/** Advance fake timers until the promise settles. */
async function settle<T>(promise: Promise<T>, ms = 120_000): Promise<T> {
  let done = false
  const finish = () => {
    done = true
  }
  promise.then(finish, finish)
  for (let elapsed = 0; elapsed < ms && !done; elapsed += 500) {
    await vi.advanceTimersByTimeAsync(500)
  }
  return promise
}

async function genresOf(name = "Radiohead") {
  const { getArtistGenres } = await load()
  return settle(getArtistGenres(name))
}

describe("getArtistGenres", () => {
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

  it("returns the names in the order listed", async () => {
    await expect(genresOf()).resolves.toEqual(["art rock", "alternative rock"])
  })

  it("asks for English names with fallback, in one request", async () => {
    await genresOf()
    const [, names] = callsTo("www.wikidata.org")
    expect(callsTo("www.wikidata.org")).toHaveLength(2)
    expect(names.searchParams.get("ids")).toBe("Q10|Q11")
    expect(names.searchParams.get("languages")).toBe("en")
    expect(names.searchParams.get("languagefallback")).toBe("1")
  })

  it("puts preferred genres first and leaves deprecated ones out", async () => {
    route({
      claims: () =>
        claims(
          { id: "Q10" },
          { id: "Q12", rank: "deprecated" },
          { id: "Q11", rank: "preferred" }
        ),
      labels: () => labels({ Q10: "a", Q11: "b", Q12: "c" }),
    })
    await expect(genresOf()).resolves.toEqual(["b", "a"])
  })

  it("skips unusable genres before cutting to 5", async () => {
    route({
      claims: () =>
        claims({}, ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `Q${n}` }))),
      labels: () =>
        labels({
          Q1: "One",
          Q2: null,
          Q3: "one",
          Q4: "two",
          Q5: "three",
          Q6: "four",
          Q7: "five",
          Q8: "six",
        }),
    })
    await expect(genresOf()).resolves.toEqual([
      "One",
      "two",
      "three",
      "four",
      "five",
    ])
  })

  it("accepts a match that differs only in case", async () => {
    await expect(genresOf(" RADIOHEAD ")).resolves.toHaveLength(2)
  })

  it("accepts a match that differs only in punctuation style", async () => {
    route({
      search: () =>
        json({ artists: [{ id: "mbid-1", name: "blink\u2010182" }] }),
    })
    await expect(genresOf("Blink-182")).resolves.toHaveLength(2)
  })

  it("returns nothing for a different matched name, without asking Wikidata", async () => {
    await expect(genresOf("Radiohed")).resolves.toEqual([])
    expect(callsTo("www.wikidata.org")).toHaveLength(0)
  })

  it.each<[string, Partial<Replies>]>([
    ["unknown artist", { search: () => json({ artists: [] }) }],
    ["no Wikidata entry", { lookup: () => json({ relations: [] }) }],
    [
      "no genres listed",
      { claims: () => json({ entities: { Q1: { claims: { P18: [] } } } }) },
    ],
    [
      "no claims at all",
      { claims: () => json({ entities: { Q1: { claims: [] } } }) },
    ],
    ["malformed claims", { claims: () => json({ error: "nope" }) }],
    ["malformed names", { labels: () => json([]) }],
    ["body that is not JSON", { claims: () => new Response("<html>") }],
    ["error status", { labels: () => json({}, 500) }],
    ["MusicBrainz error", { lookup: () => json({}, 500) }],
  ])("returns nothing: %s", async (_name, overrides) => {
    route(overrides)
    await expect(genresOf()).resolves.toEqual([])
  })

  it("returns nothing when the switch is off or the name is blank", async () => {
    await expect(genresOf("  ")).resolves.toEqual([])
    vi.stubEnv("ENABLE_MUSICBRAINZ", "false")
    await expect(genresOf()).resolves.toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("retries a network error without asking MusicBrainz again", async () => {
    let attempts = 0
    route({
      claims: () => {
        attempts += 1
        if (attempts === 1) throw new Error("fetch failed")
        return happy.claims()
      },
    })
    await expect(genresOf()).resolves.toHaveLength(2)
    expect(callsTo("musicbrainz.org")).toHaveLength(2)
  })

  it("gives up when Wikidata stalls the body", async () => {
    route({ claims: () => new Response(new ReadableStream()) })
    await expect(genresOf()).resolves.toEqual([])
  })

  it("does not pause MusicBrainz after a Wikidata 503", async () => {
    const { getArtistGenres, getArtistWebsiteUrl } = await load()
    route({ claims: () => json({}, 503) })
    await expect(settle(getArtistGenres("Radiohead"))).resolves.toEqual([])
    expect(callsTo("www.wikidata.org")).toHaveLength(1)

    route()
    await expect(settle(getArtistWebsiteUrl("Radiohead"))).resolves.toBe(
      "https://radiohead.com"
    )
  })

  it("does not cache an empty result", async () => {
    const { getArtistGenres } = await load()
    route({ claims: () => claims() })
    await expect(settle(getArtistGenres("Radiohead"))).resolves.toEqual([])
    route()
    await expect(settle(getArtistGenres("Radiohead"))).resolves.toHaveLength(2)
  })

  it("shares the artist with the image and website lookups", async () => {
    const { getArtistGenres, getArtistImageUrl, getArtistWebsiteUrl } =
      await load()
    await settle(
      Promise.all([
        getArtistImageUrl("Radiohead"),
        getArtistWebsiteUrl("Radiohead"),
        getArtistGenres("Radiohead"),
      ])
    )
    expect(callsTo("musicbrainz.org")).toHaveLength(2)
  })
})
