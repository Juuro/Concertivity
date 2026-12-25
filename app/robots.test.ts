import { describe, expect, it } from "vitest"
import { GUIDES } from "@/content/guides"
import robots from "./robots"

describe("robots", () => {
  const rules = [robots().rules].flat()
  const general = rules.find((rule) => rule.userAgent === "*")
  const ai = rules.find((rule) => [rule.userAgent].flat().includes("GPTBot"))

  it("keeps AI crawlers off user profiles", () => {
    expect(ai?.disallow).toContain("/u/")
    expect(ai?.allow).not.toContain("/u/")
  })

  it("lets search engines read the noindex on profiles", () => {
    expect(general?.allow).toContain("/u/")
    expect(general?.disallow).not.toContain("/u/")
  })

  it("gives AI crawlers every general restriction too", () => {
    expect(ai?.disallow).toEqual(
      expect.arrayContaining([general?.disallow].flat())
    )
  })

  it("keeps the guides open to every crawler", () => {
    const paths = [
      "/guides/track-concerts",
      ...GUIDES.map((guide) => `/guides/${guide.slug}`),
    ]
    for (const rule of [general, ai]) {
      for (const blocked of [rule?.disallow ?? []].flat()) {
        expect(paths.filter((path) => path.startsWith(blocked))).toEqual([])
      }
    }
  })
})
