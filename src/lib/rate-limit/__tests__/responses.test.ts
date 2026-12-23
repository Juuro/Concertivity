// @vitest-environment node
import { describe, expect, test } from "vitest"
import {
  limitedResponse,
  noAddressResponse,
  unavailableResponse,
} from "@/lib/rate-limit/responses"

describe("limitedResponse", () => {
  test("status, header and body agree", async () => {
    const res = limitedResponse(60)
    expect(res.status).toBe(429)
    expect(res.headers.get("Retry-After")).toBe("60")
    expect(await res.json()).toEqual({
      error: "rate_limited",
      retryAfterSeconds: 60,
    })
  })

  test("the wait is a whole number, at least 1", async () => {
    expect(limitedResponse(0).headers.get("Retry-After")).toBe("1")
    const res = limitedResponse(1.2)
    expect(res.headers.get("Retry-After")).toBe("2")
    expect((await res.json()).retryAfterSeconds).toBe(2)
  })
})

describe("unavailableResponse", () => {
  test("ai-search keeps its existing body", async () => {
    const res = unavailableResponse("ai-search")
    expect(res.status).toBe(503)
    expect(res.headers.get("Retry-After")).toBe("30")
    expect(await res.json()).toEqual({
      error: "Search is unavailable right now. Please use the form below.",
    })
  })

  test("from-setlist has its own message", async () => {
    const res = unavailableResponse("from-setlist")
    expect(res.status).toBe(503)
    expect(res.headers.get("Retry-After")).toBe("30")
    expect(await res.json()).toEqual({
      error:
        "Adding is unavailable right now. Please add the show with the form below.",
    })
  })
})

describe("noAddressResponse", () => {
  test("is a 400 with a stable code", async () => {
    const res = noAddressResponse()
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "client_address_unavailable" })
  })
})

describe("unavailableResponse without a scope", () => {
  test("uses the generic message", async () => {
    const res = unavailableResponse()
    expect(res.status).toBe(503)
    expect(await res.json()).toEqual({
      error: "This feature is unavailable right now. Please try again shortly.",
    })
  })
})
