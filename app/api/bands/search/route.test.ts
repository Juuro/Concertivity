import { describe, it, expect, vi, beforeEach } from "vitest"
import { NextRequest } from "next/server"

const { mockSearch } = vi.hoisted(() => ({ mockSearch: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn(async () => null) }))
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => null),
}))
vi.mock("@/lib/bandSearchMerge", () => ({
  searchBandsWithSuggestions: mockSearch,
}))

import { GET } from "./route"

const call = (qs: string) =>
  GET(new NextRequest(`http://localhost/api/bands/search${qs}`))

describe("GET /api/bands/search", () => {
  beforeEach(() => {
    mockSearch.mockReset()
  })

  it("returns an empty, available response for a missing or short query without searching", async () => {
    for (const qs of ["", "?q=", "?q=a", "?q=%20a%20"]) {
      const res = await call(qs)
      await expect(res.json()).resolves.toEqual({
        results: [],
        externalUnavailable: false,
      })
    }
    expect(mockSearch).not.toHaveBeenCalled()
  })

  it("passes the service response through unchanged, including the unavailable flag", async () => {
    mockSearch.mockResolvedValue({ results: [], externalUnavailable: true })

    const res = await call("?q=metallica")

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({
      results: [],
      externalUnavailable: true,
    })
    expect(mockSearch).toHaveBeenCalledWith("metallica", 10)
  })

  it("caps limit at 50", async () => {
    mockSearch.mockResolvedValue({ results: [], externalUnavailable: false })

    await call("?q=metallica&limit=500")

    expect(mockSearch).toHaveBeenCalledWith("metallica", 50)
  })

  it("falls back to the default limit for a non-numeric limit instead of passing NaN", async () => {
    mockSearch.mockResolvedValue({ results: [], externalUnavailable: false })

    await call("?q=metallica&limit=abc")

    expect(mockSearch).toHaveBeenCalledWith("metallica", 10)
  })

  it("clamps zero and negative limits to 1", async () => {
    mockSearch.mockResolvedValue({ results: [], externalUnavailable: false })

    await call("?q=metallica&limit=0")
    await call("?q=metallica&limit=-5")

    expect(mockSearch).toHaveBeenNthCalledWith(1, "metallica", 1)
    expect(mockSearch).toHaveBeenNthCalledWith(2, "metallica", 1)
  })

  it("truncates an overlong query", async () => {
    mockSearch.mockResolvedValue({ results: [], externalUnavailable: false })

    await call(`?q=${"a".repeat(500)}`)

    expect(mockSearch).toHaveBeenCalledWith("a".repeat(100), 10)
  })
})
