import { describe, expect, test } from "vitest"
import { validateWebsiteUrl } from "@/utils/validation"

describe("validateWebsiteUrl", () => {
  test("normalises http and https URLs", () => {
    expect(validateWebsiteUrl(" https://tool.example ")).toBe(
      "https://tool.example/"
    )
    expect(validateWebsiteUrl("http://tool.example/a")).toBe(
      "http://tool.example/a"
    )
  })

  test.each([null, undefined, "", "   ", "not a url", "javascript:alert(1)"])(
    "rejects %s",
    (input) => {
      expect(validateWebsiteUrl(input)).toBeNull()
    }
  )
})
