import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { GUIDES } from "@/content/guides"
import LandingGuides from "./LandingGuides"

describe("LandingGuides", () => {
  it("links every guide under a heading", () => {
    const { container } = render(<LandingGuides />)

    expect(
      screen.getByRole("heading", { level: 2, name: "Guides" })
    ).toBeInTheDocument()
    const links = [...container.querySelectorAll("a")].map((a) =>
      a.getAttribute("href")
    )
    expect(links).toContain("/guides/track-concerts")
    expect(links).toEqual(GUIDES.map((guide) => `/guides/${guide.slug}`))
  })
})
