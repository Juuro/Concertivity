import { describe, expect, it } from "vitest"
import { getGuide, GUIDES } from "@/content/guides"

const unique = (values: string[]) => new Set(values).size === values.length

describe("GUIDES", () => {
  it("has the four planned guides", () => {
    expect(GUIDES.map((g) => g.slug)).toEqual([
      "track-concerts",
      "rebuild-concert-history",
      "concert-statistics",
      "share-concert-history",
    ])
  })

  it("has unique slugs, titles and descriptions", () => {
    expect(unique(GUIDES.map((g) => g.slug))).toBe(true)
    expect(unique(GUIDES.map((g) => g.title))).toBe(true)
    expect(unique(GUIDES.map((g) => g.description))).toBe(true)
  })

  it("has well-formed, complete entries", () => {
    expect(GUIDES.length).toBeGreaterThan(0)
    for (const guide of GUIDES) {
      expect(guide.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(guide.description.length).toBeLessThanOrEqual(160)
      expect(guide.answer).not.toBe("")
      expect(guide.steps.length).toBeGreaterThan(0)
      expect(guide.product.length).toBeGreaterThan(0)
    }
  })

  it("finds a guide by slug", () => {
    expect(getGuide("track-concerts")?.slug).toBe("track-concerts")
    expect(getGuide("nope")).toBeUndefined()
  })
})
