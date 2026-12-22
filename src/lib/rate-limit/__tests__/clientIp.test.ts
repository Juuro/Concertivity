import { afterEach, beforeEach, describe, expect, test } from "vitest"
import { getClientAddress, hashAddress, hasHashSecret } from "../clientIp"

const SECRET = "a".repeat(32)

describe("getClientAddress", () => {
  test("prefers x-vercel-forwarded-for over x-forwarded-for", () => {
    const h = new Headers({
      "x-vercel-forwarded-for": "203.0.113.7",
      "x-forwarded-for": "198.51.100.99",
      "x-real-ip": "198.51.100.98",
    })
    expect(getClientAddress(h)).toBe("203.0.113.7")
  })

  test("takes the first, trimmed x-forwarded-for entry", () => {
    const h = new Headers({ "x-forwarded-for": " 203.0.113.7 , 10.0.0.1" })
    expect(getClientAddress(h)).toBe("203.0.113.7")
  })

  test("falls back to x-real-ip", () => {
    expect(getClientAddress(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe(
      "198.51.100.2"
    )
  })

  test("an empty x-forwarded-for falls back to x-real-ip", () => {
    const h = new Headers({
      "x-forwarded-for": " ",
      "x-real-ip": "198.51.100.2",
    })
    expect(getClientAddress(h)).toBe("198.51.100.2")
  })

  test("returns null when no header carries an address", () => {
    expect(getClientAddress(new Headers())).toBeNull()
    expect(getClientAddress(new Headers({ "x-forwarded-for": "" }))).toBeNull()
  })
})

describe("hashAddress", () => {
  const original = process.env.RATE_LIMIT_HASH_SECRET
  beforeEach(() => {
    process.env.RATE_LIMIT_HASH_SECRET = SECRET
  })
  afterEach(() => {
    if (original === undefined) delete process.env.RATE_LIMIT_HASH_SECRET
    else process.env.RATE_LIMIT_HASH_SECRET = original
  })

  test("is 32 hex characters and never contains the raw address", () => {
    const hash = hashAddress("203.0.113.7")
    expect(hash).toMatch(/^[0-9a-f]{32}$/)
    expect(hash).not.toContain("203")
  })

  test("is stable for one address and secret", () => {
    expect(hashAddress("203.0.113.7")).toBe(hashAddress("203.0.113.7"))
  })

  test("differs for another address or another secret", () => {
    const a = hashAddress("203.0.113.7")
    expect(hashAddress("203.0.113.8")).not.toBe(a)
    process.env.RATE_LIMIT_HASH_SECRET = "b".repeat(32)
    expect(hashAddress("203.0.113.7")).not.toBe(a)
  })

  test("throws when the secret is missing or shorter than 32 characters", () => {
    delete process.env.RATE_LIMIT_HASH_SECRET
    expect(() => hashAddress("203.0.113.7")).toThrow(/RATE_LIMIT_HASH_SECRET/)
    process.env.RATE_LIMIT_HASH_SECRET = "short"
    expect(() => hashAddress("203.0.113.7")).toThrow(/RATE_LIMIT_HASH_SECRET/)
  })

  test("hasHashSecret reflects the secret", () => {
    expect(hasHashSecret()).toBe(true)
    process.env.RATE_LIMIT_HASH_SECRET = "short"
    expect(hasHashSecret()).toBe(false)
    delete process.env.RATE_LIMIT_HASH_SECRET
    expect(hasHashSecret()).toBe(false)
  })
})
