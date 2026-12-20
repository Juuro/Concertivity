import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const fetchMock = vi.fn()

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  })
}

function unavailable(retryAfter?: string): Response {
  return new Response("busy", {
    status: 503,
    headers: retryAfter === undefined ? {} : { "retry-after": retryAfter },
  })
}

async function loadSuggest() {
  vi.resetModules()
  const mod = await import("../musicbrainz")
  return mod.searchMusicBrainzArtists
}

describe("searchMusicBrainzArtists", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    vi.stubGlobal("fetch", fetchMock)
    vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.spyOn(console, "error").mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("returns ok with mapped items on success", async () => {
    const search = await loadSuggest()
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ artists: [{ id: "m1", name: "Metallica", score: 100 }] })
    )

    await expect(search("metallica", 5)).resolves.toEqual({
      ok: true,
      items: [{ mbid: "m1", name: "Metallica" }],
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("treats a genuine zero-hit answer as ok with no items", async () => {
    const search = await loadSuggest()
    fetchMock.mockResolvedValueOnce(jsonResponse({ artists: [] }))

    await expect(search("zzzzqqq", 5)).resolves.toEqual({
      ok: true,
      items: [],
    })
  })

  it("returns ok with no items for a blank query without fetching", async () => {
    const search = await loadSuggest()

    await expect(search("   ", 5)).resolves.toEqual({ ok: true, items: [] })
    await expect(search("x", 0)).resolves.toEqual({ ok: true, items: [] })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("returns failure for a non-503 error status without retrying", async () => {
    const search = await loadSuggest()
    fetchMock.mockResolvedValueOnce(new Response("nope", { status: 500 }))

    await expect(search("metallica", 5)).resolves.toEqual({ ok: false })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("returns failure when the request rejects (timeout/network)", async () => {
    const search = await loadSuggest()
    fetchMock.mockRejectedValueOnce(new Error("fetch failed"))

    await expect(search("metallica", 5)).resolves.toEqual({ ok: false })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("returns failure when artists is not an array", async () => {
    const search = await loadSuggest()
    fetchMock.mockResolvedValueOnce(jsonResponse({ artists: { id: "x" } }))

    await expect(search("metallica", 5)).resolves.toEqual({ ok: false })
  })

  it("returns failure when an artist has no name, without logging the body", async () => {
    const search = await loadSuggest()
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ artists: [{ id: "m1", leaked: "secret-body" }] })
    )

    await expect(search("metallica", 5)).resolves.toEqual({ ok: false })
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain(
      "secret-body"
    )
  })

  it("returns failure, not a zero-hit, for a 200 body without an artists field", async () => {
    const search = await loadSuggest()
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: "Invalid query" }))

    await expect(search("metallica", 5)).resolves.toEqual({ ok: false })
  })

  it("does not switch suggestions off for other queries after a 4xx", async () => {
    const search = await loadSuggest()
    fetchMock
      .mockResolvedValueOnce(new Response("bad query", { status: 400 }))
      .mockResolvedValueOnce(jsonResponse({ artists: [] }))

    await expect(search("Guns (", 5)).resolves.toEqual({ ok: false })
    await vi.advanceTimersByTimeAsync(1200)
    await expect(search("metallica", 5)).resolves.toEqual({
      ok: true,
      items: [],
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("releases the slot when the body stalls after the headers", async () => {
    const search = await loadSuggest()
    const stalled = new Response("x", { status: 200 })
    vi.spyOn(stalled, "json").mockReturnValue(new Promise(() => {}))
    fetchMock
      .mockResolvedValueOnce(stalled)
      .mockResolvedValueOnce(jsonResponse({ artists: [] }))

    const first = search("slow", 5)
    await vi.advanceTimersByTimeAsync(4_000)
    await expect(first).resolves.toEqual({ ok: false })

    const second = search("next", 5)
    await vi.advanceTimersByTimeAsync(2_000)
    await expect(second).resolves.toEqual({ ok: true, items: [] })
  })

  it("returns failure when the response body is not valid JSON", async () => {
    const search = await loadSuggest()
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200 }))

    await expect(search("metallica", 5)).resolves.toEqual({ ok: false })
  })

  describe("503 retry", () => {
    it("retries once after 1s and returns the retry's items", async () => {
      const search = await loadSuggest()
      fetchMock
        .mockResolvedValueOnce(unavailable("1"))
        .mockResolvedValueOnce(
          jsonResponse({ artists: [{ id: "m1", name: "Metallica", score: 1 }] })
        )

      const pending = search("metallica", 5)
      await vi.advanceTimersByTimeAsync(999)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)

      await expect(pending).resolves.toEqual({
        ok: true,
        items: [{ mbid: "m1", name: "Metallica" }],
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)

      // No cooldown was armed: a later call is attempted.
      await vi.advanceTimersByTimeAsync(2000)
      fetchMock.mockResolvedValueOnce(jsonResponse({ artists: [] }))
      await expect(search("again", 5)).resolves.toEqual({
        ok: true,
        items: [],
      })
    })

    it("gives up after exactly two attempts and arms the cooldown", async () => {
      const search = await loadSuggest()
      fetchMock.mockResolvedValue(unavailable("1"))

      const pending = search("metallica", 5)
      await vi.advanceTimersByTimeAsync(5000)

      await expect(pending).resolves.toEqual({ ok: false })
      expect(fetchMock).toHaveBeenCalledTimes(2)

      // Cooldown armed: the next call fails fast without fetching.
      await expect(search("again", 5)).resolves.toEqual({ ok: false })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it("returns failure when the retry request itself rejects", async () => {
      const search = await loadSuggest()
      fetchMock
        .mockResolvedValueOnce(unavailable())
        .mockRejectedValueOnce(new Error("fetch failed"))

      const pending = search("metallica", 5)
      await vi.advanceTimersByTimeAsync(5000)

      await expect(pending).resolves.toEqual({ ok: false })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it("waits 1s when retry-after is missing, invalid or zero", async () => {
      for (const header of [undefined, "soon", "0"]) {
        const search = await loadSuggest()
        fetchMock.mockReset()
        fetchMock
          .mockResolvedValueOnce(unavailable(header))
          .mockResolvedValueOnce(jsonResponse({ artists: [] }))

        const pending = search("band", 5)
        await vi.advanceTimersByTimeAsync(999)
        expect(fetchMock).toHaveBeenCalledTimes(1)
        await vi.advanceTimersByTimeAsync(1)
        await expect(pending).resolves.toEqual({ ok: true, items: [] })
        expect(fetchMock).toHaveBeenCalledTimes(2)
      }
    })

    it("caps a large retry-after at 2s", async () => {
      const search = await loadSuggest()
      fetchMock
        .mockResolvedValueOnce(unavailable("30"))
        .mockResolvedValueOnce(jsonResponse({ artists: [] }))

      const pending = search("band", 5)
      await vi.advanceTimersByTimeAsync(1999)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)

      await expect(pending).resolves.toEqual({ ok: true, items: [] })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it("makes at most two fetches per request for concurrent 503s", async () => {
      const search = await loadSuggest()
      fetchMock.mockResolvedValue(unavailable("1"))

      const a = search("alpha", 5)
      const b = search("beta", 5)
      await vi.advanceTimersByTimeAsync(10_000)

      await expect(a).resolves.toEqual({ ok: false })
      await expect(b).resolves.toEqual({ ok: false })
      // Serialized behind the shared slot: B sees the cooldown A armed and
      // never hits the network.
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it("keeps a queued request at least one request interval after the retry", async () => {
      const search = await loadSuggest()
      const times: number[] = []
      fetchMock
        .mockImplementationOnce(async () => {
          times.push(Date.now())
          return unavailable("1")
        })
        .mockImplementation(async () => {
          times.push(Date.now())
          return jsonResponse({ artists: [] })
        })

      const a = search("alpha", 5)
      const b = search("beta", 5)
      await vi.advanceTimersByTimeAsync(10_000)

      await expect(a).resolves.toEqual({ ok: true, items: [] })
      await expect(b).resolves.toEqual({ ok: true, items: [] })
      expect(times).toHaveLength(3) // A, A's retry, B
      expect(times[2] - times[1]).toBeGreaterThanOrEqual(1100)
    })

    it("logs failures without the query text", async () => {
      const search = await loadSuggest()
      fetchMock.mockResolvedValue(unavailable("1"))

      const pending = search("secret-band-name", 5)
      await vi.advanceTimersByTimeAsync(5000)
      await pending

      const logged = JSON.stringify(vi.mocked(console.warn).mock.calls)
      expect(logged).toContain("503")
      expect(logged).not.toContain("secret-band-name")
    })
  })

  describe("fail-fast after non-503 failures", () => {
    it("short-circuits for 15s after a network error, then tries again", async () => {
      const search = await loadSuggest()
      fetchMock.mockRejectedValueOnce(new Error("fetch failed"))

      await expect(search("one", 5)).resolves.toEqual({ ok: false })
      await expect(search("two", 5)).resolves.toEqual({ ok: false })
      expect(fetchMock).toHaveBeenCalledTimes(1)

      await vi.advanceTimersByTimeAsync(15_000)
      fetchMock.mockResolvedValueOnce(jsonResponse({ artists: [] }))
      await expect(search("three", 5)).resolves.toEqual({
        ok: true,
        items: [],
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it("short-circuits after a non-503 error status", async () => {
      const search = await loadSuggest()
      fetchMock.mockResolvedValueOnce(new Response("nope", { status: 500 }))

      await expect(search("one", 5)).resolves.toEqual({ ok: false })
      await expect(search("two", 5)).resolves.toEqual({ ok: false })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it("aborts a hanging request after the short suggest timeout", async () => {
      const search = await loadSuggest()
      fetchMock.mockImplementationOnce(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () =>
              reject(new Error("aborted"))
            )
          })
      )

      const pending = search("slow", 5)
      await vi.advanceTimersByTimeAsync(4_000)

      await expect(pending).resolves.toEqual({ ok: false })
    })
  })

  it("keeps valid artists when one entry is malformed", async () => {
    const search = await loadSuggest()
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        artists: [
          { id: "bad", name: null },
          { id: "m1", name: "Metallica", score: 100 },
        ],
      })
    )

    await expect(search("metallica", 5)).resolves.toEqual({
      ok: true,
      items: [{ mbid: "m1", name: "Metallica" }],
    })
  })
})
