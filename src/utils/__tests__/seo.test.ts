import { describe, expect, it } from "vitest"
import { normalizeSiteUrl } from "@/utils/seo"

describe("normalizeSiteUrl", () => {
  it.each([
    [undefined, "https://concertivity.app"],
    ["", "https://concertivity.app"],
    ["https://concertivity.app/", "https://concertivity.app"],
    ["concertivity.app", "https://concertivity.app"],
    ["http://localhost:3000", "http://localhost:3000"],
    ["https://", "https://concertivity.app"],
  ])("normalises %j", (input, expected) => {
    expect(normalizeSiteUrl(input)).toBe(expected)
  })
})
