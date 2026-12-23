import { describe, expect, it } from "vitest"
import { GUIDES } from "@/content/guides"
import sitemap from "./sitemap"

describe("sitemap", () => {
  it("lists no user profiles", () => {
    const urls = sitemap().map((entry) => new URL(entry.url).pathname)

    expect(urls).toContain("/pricing")
    expect(urls.filter((path) => path.startsWith("/u/"))).toEqual([])
  })

  it("lists every guide", () => {
    const paths = sitemap().map((entry) => new URL(entry.url).pathname)

    expect(paths).toContain("/guides/track-concerts")
    for (const guide of GUIDES) {
      expect(paths).toContain(`/guides/${guide.slug}`)
    }
  })
})
