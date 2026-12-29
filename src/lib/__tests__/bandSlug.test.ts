// @vitest-environment node
import { describe, expect, test } from "vitest"
import { bandSlug, bandSlugs, isBandOfName } from "@/lib/bandSlug"
import { MAX_SLUG_LENGTH } from "@/lib/validations/fields"

const SLUG_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/

describe("bandSlug", () => {
  test.each([
    ["Tool", "tool"],
    ["Motörhead", "motoerhead"],
    ["Motörhead".normalize("NFD"), "motoerhead"],
    ["Guns N' Roses", "guns-n-roses"],
    ["Guns N’ Roses", "guns-n-roses"],
    ["Guns N\u02bc Roses", "guns-n-roses"],
    ["AC/DC", "ac-dc"],
    ["AC DC", "ac-dc"],
    ["Beyoncé", "beyonce"],
    ["+44", "44"],
    ["T-ke", "t-ke"],
  ])("keeps the readable slug of %s", (name, slug) => {
    expect(bandSlug(name)).toBe(slug)
  })

  test("gives names without Latin letters distinct, routable slugs", () => {
    const names = ["Ария", "Кино", "日本語", "五月天", "!!!", "???"]
    const slugs = names.map(bandSlug)
    expect(new Set(slugs).size).toBe(names.length)
    for (const slug of slugs) expect(slug).toMatch(/^band-[0-9a-f]{12}$/)
  })

  test.each([
    ["A東京", "A北京", /^a-[0-9a-f]{12}$/],
    ["Tőke", "Tűke", /^t-ke-[0-9a-f]{12}$/],
  ])("tells %s and %s apart", (a, b, format) => {
    expect(bandSlug(a)).toMatch(format)
    expect(bandSlug(b)).toMatch(format)
    expect(bandSlug(a)).not.toBe(bandSlug(b))
  })

  test.each([
    [" АРИЯ ", "Ария"],
    ["Йорш".normalize("NFD"), "Йорш"],
    ["TŐKE", "Tőke"],
    ["Ÿ", "ÿ"],
    ["GROẞ", "groß"],
    ["Д’Арк", "Д'Арк"],
  ])("gives the spellings %s and %s one slug", (a, b) => {
    expect(bandSlug(a)).toBe(bandSlug(b))
  })
})

describe("bandSlugs", () => {
  test.each(["A", "Ария", "!!!", "ß".repeat(200), `${"ß".repeat(199)}龍`])(
    "lists valid slugs for %s, the usual one first",
    (name) => {
      const [usual, second, third] = bandSlugs(name)
      expect(usual).toBe(bandSlug(name))
      expect(third).not.toBe(usual)
      expect(third).not.toBe(second)
      for (const slug of [usual, second, third]) {
        expect(slug).toMatch(SLUG_FORMAT)
        expect(slug.length).toBeLessThanOrEqual(MAX_SLUG_LENGTH)
      }
    }
  )
})

describe("isBandOfName", () => {
  test.each([
    ["Tool", "tool", "TOOL", true],
    ["Ария", "aria", "АРИЯ", true],
    ["AC/DC", "ac-dc", "AC DC", true],
    ["A東京", "a", "A", false],
    ["Tőke", "t-ke", "Tűke", false],
    ["!!!", "chk-chk-chk", "Chk Chk Chk", false],
    ["Tool", "tool", "Korn", false],
    ["44", bandSlugs("44")[1], "+44", true],
  ])("band %s (%s) for the name %s: %s", (name, slug, typed, expected) => {
    expect(isBandOfName({ name, slug }, typed)).toBe(expected)
  })
})
