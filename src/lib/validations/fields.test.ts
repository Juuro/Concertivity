// @vitest-environment node
import { describe, expect, test } from "vitest"
import {
  booleanParamSchema,
  freeTextSchema,
  httpUrlSchema,
  idSchema,
  pagingQuery,
  slugParamSchema,
  textSchema,
} from "./fields"
import { concertFiltersQuery } from "./lists"
import { slugify } from "@/utils/helpers"

const paging = pagingQuery(50, 100)

describe("pagingQuery", () => {
  test.each([
    [{}, { limit: 50, offset: 0 }],
    [
      { limit: "abc", offset: "abc" },
      { limit: 50, offset: 0 },
    ],
    [
      { limit: "-5", offset: "-1" },
      { limit: 1, offset: 0 },
    ],
    [
      { limit: "10000", offset: "1e30" },
      { limit: 100, offset: 1 },
    ],
    [{ offset: "100000000000000000000" }, { limit: 50, offset: 1_000_000_000 }],
  ])("%o gives %o", (input, expected) => {
    expect(paging.parse(input)).toEqual(expected)
  })
})

describe("text blocks", () => {
  test.each([
    ["textSchema", textSchema],
    ["freeTextSchema", freeTextSchema],
    ["idSchema", idSchema],
    ["slugParamSchema", slugParamSchema],
  ])("%s refuses a null character", (_name, schema) => {
    expect(schema.safeParse("a\u0000b").success).toBe(false)
  })

  test("limits lengths", () => {
    expect(idSchema.safeParse("").success).toBe(false)
    expect(idSchema.safeParse("a".repeat(65)).success).toBe(false)
    expect(slugParamSchema.safeParse("a".repeat(400)).success).toBe(true)
    expect(slugParamSchema.safeParse("a".repeat(401)).success).toBe(false)
    expect(freeTextSchema.safeParse("a".repeat(201)).success).toBe(false)
    expect(freeTextSchema.safeParse("a".repeat(200)).success).toBe(true)
  })
})

describe("long generated slugs", () => {
  test("accepts the slug of the longest band name as a list filter", () => {
    // Each of these letters becomes two in a slug.
    const slug = slugify("ö".repeat(200))
    expect(slug).toHaveLength(400)
    expect(concertFiltersQuery.safeParse({ bandSlug: slug }).success).toBe(true)
  })
})

describe("booleanParamSchema", () => {
  test("accepts absent, true and false only", () => {
    expect(booleanParamSchema.parse(undefined)).toBeUndefined()
    expect(booleanParamSchema.parse("true")).toBe(true)
    expect(booleanParamSchema.parse("false")).toBe(false)
    expect(booleanParamSchema.safeParse("TRUE").success).toBe(false)
    expect(booleanParamSchema.safeParse("1").success).toBe(false)
  })
})

describe("httpUrlSchema", () => {
  const url = httpUrlSchema("bad url")

  test("normalises, and treats empty and null as none", () => {
    expect(url.parse("https://a.example")).toBe("https://a.example/")
    expect(url.parse("")).toBeNull()
    expect(url.parse(null)).toBeNull()
  })

  test.each(["javascript:alert(1)", "data:text/html,x", "   ", "nope", 5])(
    "refuses %s",
    (value) => {
      expect(url.safeParse(value).success).toBe(false)
    }
  )
})
