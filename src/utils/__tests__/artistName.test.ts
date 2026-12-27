import { describe, expect, it } from "vitest"
import {
  escapeLucene,
  isSameArtistName,
  toKeyboardPunctuation,
} from "../artistName"

describe("isSameArtistName", () => {
  it.each([
    ["Guns N' Roses", "Guns N\u2019 Roses"],
    ["Blink-182", "blink\u2010182"],
    [" RADIOHEAD ", "Radiohead"],
    ["Mot\u00f6rhead", "Moto\u0308rhead"],
  ])("treats %s and %s as equal", (a, b) => {
    expect(isSameArtistName(a, b)).toBe(true)
  })

  it.each([
    ["Muze", "Muse"],
    ["Blink 182", "blink\u2010182"],
    ["Mot\u00f6rhead", "Motorhead"],
  ])("keeps %s and %s apart", (a, b) => {
    expect(isSameArtistName(a, b)).toBe(false)
  })
})

describe("toKeyboardPunctuation", () => {
  it("replaces typographic quotes, dashes and ellipses only", () => {
    expect(
      toKeyboardPunctuation(
        "\u201cA\u201d \u2018n\u2019 B\u2010C\u2013D\u2026 \u00c9"
      )
    ).toBe("\"A\" 'n' B-C-D... \u00c9")
  })
})

describe("escapeLucene", () => {
  it("escapes characters with a meaning in a query", () => {
    expect(escapeLucene("AC/DC")).toBe("AC\\/DC")
    expect(escapeLucene("Sunn O)))")).toBe("Sunn O\\)\\)\\)")
    expect(escapeLucene('+-&|!(){}[]^"~*?:\\/')).toBe(
      '\\+\\-\\&\\|\\!\\(\\)\\{\\}\\[\\]\\^\\"\\~\\*\\?\\:\\\\\\/'
    )
  })

  it("leaves ordinary names alone", () => {
    expect(escapeLucene("Guns N' Roses")).toBe("Guns N' Roses")
  })
})
