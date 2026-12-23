import { render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import { GUIDES } from "@/content/guides"
import { baseOpenGraph, siteUrl } from "@/utils/seo"
import GuidePage, { generateMetadata } from "./page"

vi.mock("@/components/layout-client", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND")
  }),
}))

const params = (slug: string) => ({ params: Promise.resolve({ slug }) })

describe("GuidePage", () => {
  it("answers first, then offers registration", async () => {
    const { container } = render(await GuidePage(params("track-concerts")))

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
    const text = container.textContent ?? ""
    const guide = GUIDES[0]
    expect(text.indexOf(guide.answer)).toBeGreaterThan(-1)
    expect(text.indexOf(guide.answer)).toBeLessThan(
      text.indexOf(guide.product[0])
    )
    expect(screen.getByRole("link", { name: "Start free" })).toHaveAttribute(
      "href",
      "/register"
    )
  })

  it("links every guide to all the others", async () => {
    for (const guide of GUIDES) {
      const { container, unmount } = render(await GuidePage(params(guide.slug)))
      const links = [...container.querySelectorAll('a[href^="/guides/"]')].map(
        (a) => a.getAttribute("href")
      )
      expect(links.sort()).toEqual(
        GUIDES.filter((g) => g.slug !== guide.slug)
          .map((g) => `/guides/${g.slug}`)
          .sort()
      )
      unmount()
    }
  })

  it("returns not found for an unknown guide", async () => {
    await expect(GuidePage(params("nope"))).rejects.toThrow("NOT_FOUND")
  })

  it("describes itself", async () => {
    const guide = GUIDES[0]
    const url = `${siteUrl}/guides/${guide.slug}`
    const metadata = await generateMetadata(params(guide.slug))

    expect(metadata.title).toBe(guide.title)
    expect(metadata.description).toBe(guide.description)
    expect(metadata.alternates?.canonical).toBe(url)
    expect(metadata.openGraph).toEqual({
      ...baseOpenGraph,
      title: guide.title,
      description: guide.description,
      url,
    })
  })

  it("has no metadata of its own for an unknown guide", async () => {
    expect(await generateMetadata(params("nope"))).toEqual({})
  })
})
