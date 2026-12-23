// @vitest-environment node
import { existsSync } from "node:fs"
import path from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { baseOpenGraph, siteUrl } from "@/utils/seo"
import ImprintPage, { metadata as imprint } from "./imprint/page"
import PricingLayout, { metadata as pricing } from "./pricing/layout"
import PrivacyPage, { metadata as privacy } from "./privacy/page"
import RevocationPage, { metadata as revocation } from "./revocation/page"
import TermsPage, { metadata as terms } from "./terms/page"

vi.mock("@/components/layout-client", () => ({
  default: ({ children }: { children: unknown }) => children,
}))

describe("public page metadata", () => {
  it.each([
    ["/pricing", pricing],
    ["/imprint", imprint],
    ["/privacy", privacy],
    ["/terms", terms],
    ["/revocation", revocation],
  ])("%s names itself as canonical", (pathname, metadata) => {
    expect(metadata.alternates?.canonical).toBe(`${siteUrl}${pathname}`)
  })

  it("has a default preview image that exists", () => {
    expect(baseOpenGraph.images[0].url).toBe("/og-default.png")
    expect(existsSync(path.join(process.cwd(), "public/og-default.png"))).toBe(
      true
    )
  })

  it.each([
    ["imprint", ImprintPage],
    ["privacy", PrivacyPage],
    ["terms", TermsPage],
    ["revocation", RevocationPage],
  ])("%s still renders one heading", (_name, Page) => {
    expect(
      renderToStaticMarkup(createElement(Page)).match(/<h1/g)
    ).toHaveLength(1)
  })

  it("leaves pricing content untouched by the layout", () => {
    expect(PricingLayout({ children: "content" })).toBe("content")
  })
})
