import { describe, expect, test } from "vitest"
import { GROUPS, resolveLimits, windowSeconds } from "@/lib/rate-limit/groups"

describe("GROUPS defaults", () => {
  test("match the documented table", () => {
    expect(GROUPS["external-cost"]).toEqual({
      user: { max: 20, window: "60 s" },
      ip: { max: 30, window: "60 s" },
    })
    expect(GROUPS["public-read"]).toEqual({
      user: null,
      ip: { max: 60, window: "60 s" },
    })
    expect(GROUPS.mutation).toEqual({
      user: { max: 60, window: "60 s" },
      ip: { max: 120, window: "60 s" },
    })
    expect(GROUPS.auth).toEqual({ user: null, ip: { max: 10, window: "60 s" } })
    expect(GROUPS.feedback).toEqual({
      user: null,
      ip: { max: 12, window: "15 m" },
    })
  })
})

describe("windowSeconds", () => {
  test("converts windows to whole seconds", () => {
    expect(windowSeconds("60 s")).toBe(60)
    expect(windowSeconds("15 m")).toBe(900)
  })
})

describe("resolveLimits", () => {
  test("uses group defaults without overrides or scope", () => {
    const r = resolveLimits({ group: "external-cost" })
    expect(r.user).toEqual({ max: 20, window: "60 s" })
    expect(r.ip).toEqual({ max: 30, window: "60 s" })
    expect(r.scope).toBeUndefined()
    expect(r.signedIn).toBe("user")
  })

  test("an override replaces a limit and keeps the other", () => {
    const r = resolveLimits({
      group: "external-cost",
      scope: "ai-search",
      user: { max: 10, window: "60 s" },
      signedIn: "both",
    })
    expect(r.user).toEqual({ max: 10, window: "60 s" })
    expect(r.ip).toEqual({ max: 30, window: "60 s" })
    expect(r.signedIn).toBe("both")
  })

  test("null removes a limit", () => {
    const r = resolveLimits({
      group: "mutation",
      scope: "paddle-checkout",
      user: { max: 10, window: "60 s" },
      ip: null,
    })
    expect(r.ip).toBeNull()
  })

  test("an override without a scope throws", () => {
    expect(() =>
      resolveLimits({ group: "mutation", user: { max: 10, window: "60 s" } })
    ).toThrow(/without a scope/)
  })

  test("both limits null throws", () => {
    expect(() =>
      resolveLimits({
        group: "mutation",
        scope: "x",
        user: null,
        ip: null,
      })
    ).toThrow(/no limits/)
  })

  test("a group with no user limit resolves to the address limit only", () => {
    const r = resolveLimits({ group: "feedback" })
    expect(r.user).toBeNull()
    expect(r.ip).toEqual({ max: 12, window: "15 m" })
  })
})
