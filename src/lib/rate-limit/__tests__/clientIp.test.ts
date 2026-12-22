import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import {
  getClientAddress,
  hashAddress,
  hasHashSecret,
} from "@/lib/rate-limit/clientIp"

const SECRET = "a".repeat(32)

describe("getClientAddress", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test("ignores x-vercel-forwarded-for when not running on Vercel", () => {
    vi.stubEnv("VERCEL", "")
    const h = new Headers({
      "x-vercel-forwarded-for": "203.0.113.7",
      "x-forwarded-for": "198.51.100.99",
    })
    expect(getClientAddress(h)).toBe("198.51.100.99")
    expect(
      getClientAddress(new Headers({ "x-vercel-forwarded-for": "203.0.113.7" }))
    ).toBeNull()
  })

  test("prefers x-vercel-forwarded-for over x-forwarded-for on Vercel", () => {
    vi.stubEnv("VERCEL", "1")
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

describe("IPv6 counting", () => {
  const key = (ip: string) =>
    getClientAddress(new Headers({ "x-forwarded-for": ip }))

  test("addresses in one /64 share a counter", () => {
    expect(key("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe(key("2001:DB8:1:2::1"))
    expect(key("2001:db8:1:2::1")).toBe("2001:0db8:0001:0002::/64")
  })

  test("another /64 gets its own counter", () => {
    expect(key("2001:db8:1:3::1")).not.toBe(key("2001:db8:1:2::1"))
  })

  test("IPv4-mapped IPv6 counts as the IPv4 address", () => {
    expect(key("::ffff:203.0.113.7")).toBe("203.0.113.7")
  })

  test("an IPv4-mapped address with an octet above 255 is not treated as IPv4", () => {
    expect(key("::ffff:999.1.1.1")).not.toBe("999.1.1.1")
  })

  test("IPv4-mapped IPv6 written in hex counts as the IPv4 address", () => {
    expect(key("::ffff:c000:0201")).toBe("192.0.2.1")
    expect(key("::ffff:cb00:7107")).toBe("203.0.113.7")
  })

  test("an IPv4 address with a port counts as the address alone", () => {
    expect(key("203.0.113.7:51234")).toBe("203.0.113.7")
    expect(key("203.0.113.7:80")).toBe(key("203.0.113.7:443"))
    expect(key("999.0.113.7:80")).toBe("999.0.113.7:80")
  })

  test("a bracketed IPv6 address with a port counts as the address alone", () => {
    expect(key("[2001:db8:1:2::1]:8080")).toBe(key("2001:db8:1:2::1"))
    expect(key("[2001:db8:1:2::1]:80")).toBe(key("[2001:db8:1:2::1]:443"))
  })

  test("IPv4 and unparseable values are left alone", () => {
    expect(key("203.0.113.7")).toBe("203.0.113.7")
    expect(key("not:an:address")).toBe("not:an:address")
    expect(key("1:2:3:4:5:6:7:8:9")).toBe("1:2:3:4:5:6:7:8:9")
  })

  test("handles brackets, zone ids and the loopback address", () => {
    expect(key("[2001:db8::1]")).toBe("2001:0db8:0000:0000::/64")
    expect(key("fe80::1%eth0")).toBe("fe80:0000:0000:0000::/64")
    expect(key("::1")).toBe("0000:0000:0000:0000::/64")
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
