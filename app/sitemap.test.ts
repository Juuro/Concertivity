import { describe, expect, it } from "vitest"
import sitemap from "./sitemap"

describe("sitemap", () => {
  it("lists no user profiles", () => {
    const urls = sitemap().map((entry) => new URL(entry.url).pathname)

    expect(urls).toContain("/pricing")
    expect(urls.filter((path) => path.startsWith("/u/"))).toEqual([])
  })
})
