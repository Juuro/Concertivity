import { describe, expect, test } from "vitest"
import { toExpiryIso } from "../banExpiry"

describe("toExpiryIso", () => {
  test("gives nothing for an empty field", () => {
    expect(toExpiryIso("")).toBeUndefined()
  })

  test("reads a datetime-local value in the browser's time zone", () => {
    const iso = toExpiryIso("2099-01-01T10:00")
    expect(iso).toBe(new Date(2099, 0, 1, 10, 0).toISOString())
    expect(iso).toMatch(/Z$/)
  })
})
