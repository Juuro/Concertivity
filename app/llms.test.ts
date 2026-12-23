// @vitest-environment node
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { GUIDES } from "@/content/guides"

const llms = readFileSync(path.join(process.cwd(), "public/llms.txt"), "utf8")

describe("llms.txt", () => {
  it("links every guide", () => {
    expect(llms).toContain("https://concertivity.app/guides/track-concerts")
    for (const guide of GUIDES) {
      expect(llms).toContain(`https://concertivity.app/guides/${guide.slug}`)
    }
  })
})
