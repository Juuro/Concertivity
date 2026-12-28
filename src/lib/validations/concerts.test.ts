import { describe, expect, it } from "vitest"
import {
  MAX_BANDS_PER_CONCERT,
  MAX_CONCERT_COST,
  MAX_FESTIVAL_NAME_LENGTH,
  MAX_VENUE_LENGTH,
  concertIdSchema,
  createConcertSchema,
  updateConcertSchema,
} from "./concerts"

const VALID_CREATE = {
  date: "2026-06-01",
  latitude: 52.52,
  longitude: 13.405,
  venue: "Columbiahalle",
  isFestival: false,
  bandIds: [{ bandId: "b1", isHeadliner: true }],
}

describe("concertIdSchema", () => {
  it("accepts non-empty ids up to 64 chars", () => {
    expect(concertIdSchema.safeParse("c1").success).toBe(true)
    expect(concertIdSchema.safeParse("a".repeat(64)).success).toBe(true)
  })

  it.each(["", "a".repeat(65), "bad\u0000id"])("rejects %j", (id) => {
    expect(concertIdSchema.safeParse(id).success).toBe(false)
  })
})

describe("createConcertSchema", () => {
  it("accepts the exact payload shape sent by ConcertForm", () => {
    const parsed = createConcertSchema.safeParse({
      date: "2026-06-15",
      latitude: 52.52,
      longitude: 13.405,
      venue: "  Columbiahalle  ",
      isFestival: false,
      festivalId: undefined,
      festivalName: undefined,
      cost: null,
      bandIds: [
        { bandId: "b1", isHeadliner: true },
        { bandId: "b2", isHeadliner: false },
      ],
    })

    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.data).toEqual({
      date: new Date("2026-06-15T00:00:00.000Z"),
      latitude: 52.52,
      longitude: 13.405,
      venue: "Columbiahalle",
      isFestival: false,
      festivalId: undefined,
      festivalName: undefined,
      cost: undefined,
      bandIds: [
        { bandId: "b1", isHeadliner: true },
        { bandId: "b2", isHeadliner: false },
      ],
    })
  })

  it("accepts 0 coordinates, string numbers, ISO datetimes, and 0 cost", () => {
    const parsed = createConcertSchema.safeParse({
      date: "2026-06-01T20:00:00.000Z",
      latitude: 0,
      longitude: "0",
      venue: "Null Island Stage",
      cost: "0",
      bandIds: [{ bandId: "b1" }],
    })

    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.data.latitude).toBe(0)
    expect(parsed.data.longitude).toBe(0)
    expect(parsed.data.cost).toBe(0)
    expect(parsed.data.isFestival).toBe(false)
  })

  it("accepts boundary coordinates and max Decimal(10, 2) cost", () => {
    const parsed = createConcertSchema.safeParse({
      ...VALID_CREATE,
      latitude: -90,
      longitude: 180,
      cost: MAX_CONCERT_COST,
    })
    expect(parsed.success).toBe(true)
  })

  it.each([
    ["missing date", { ...VALID_CREATE, date: undefined }],
    ["empty date", { ...VALID_CREATE, date: "" }],
    ["invalid calendar date", { ...VALID_CREATE, date: "2026-02-31" }],
    ["invalid month", { ...VALID_CREATE, date: "2026-13-01" }],
    ["invalid ISO rollover", { ...VALID_CREATE, date: "2026-02-30T12:00:00Z" }],
    ["garbage date", { ...VALID_CREATE, date: "next tuesday" }],
    ["numeric date", { ...VALID_CREATE, date: 1700000000000 }],
    ["missing latitude", { ...VALID_CREATE, latitude: undefined }],
    ["latitude too low", { ...VALID_CREATE, latitude: -90.01 }],
    ["latitude too high", { ...VALID_CREATE, latitude: 90.01 }],
    ["latitude NaN string", { ...VALID_CREATE, latitude: "NaN" }],
    ["latitude boolean", { ...VALID_CREATE, latitude: true }],
    ["missing longitude", { ...VALID_CREATE, longitude: undefined }],
    ["longitude too low", { ...VALID_CREATE, longitude: -180.01 }],
    ["longitude too high", { ...VALID_CREATE, longitude: 180.01 }],
    ["longitude garbage", { ...VALID_CREATE, longitude: "13abc" }],
    ["missing venue", { ...VALID_CREATE, venue: undefined }],
    ["blank venue", { ...VALID_CREATE, venue: "   " }],
    [
      "overlong venue",
      { ...VALID_CREATE, venue: "a".repeat(MAX_VENUE_LENGTH + 1) },
    ],
    ["null char venue", { ...VALID_CREATE, venue: "Club\u0000X" }],
    ["negative cost", { ...VALID_CREATE, cost: -0.01 }],
    ["negative string cost", { ...VALID_CREATE, cost: "-5" }],
    ["NaN cost", { ...VALID_CREATE, cost: Number.NaN }],
    ["Infinity cost", { ...VALID_CREATE, cost: Number.POSITIVE_INFINITY }],
    ["non-numeric cost", { ...VALID_CREATE, cost: "12.5eur" }],
    ["overflow cost", { ...VALID_CREATE, cost: 100_000_000 }],
    ["rounding overflow cost", { ...VALID_CREATE, cost: 99_999_999.999 }],
    ["non-boolean isFestival", { ...VALID_CREATE, isFestival: "true" }],
    ["empty festivalId", { ...VALID_CREATE, festivalId: "" }],
    ["blank festivalName", { ...VALID_CREATE, festivalName: "   " }],
    [
      "overlong festivalName",
      {
        ...VALID_CREATE,
        festivalName: "f".repeat(MAX_FESTIVAL_NAME_LENGTH + 1),
      },
    ],
    ["non-array bandIds", { ...VALID_CREATE, bandIds: "b1" }],
    ["empty bandId", { ...VALID_CREATE, bandIds: [{ bandId: "" }] }],
    [
      "non-boolean isHeadliner",
      { ...VALID_CREATE, bandIds: [{ bandId: "b1", isHeadliner: "yes" }] },
    ],
    [
      "too many bandIds",
      {
        ...VALID_CREATE,
        bandIds: Array.from({ length: MAX_BANDS_PER_CONCERT + 1 }, (_, i) => ({
          bandId: `b-${i}`,
        })),
      },
    ],
  ])("rejects %s", (_label, body) => {
    expect(createConcertSchema.safeParse(body).success).toBe(false)
  })
})

describe("numeric strings", () => {
  it.each([
    ["5", 5],
    ["5.", 5],
    [".5", 0.5],
    ["+5.25", 5.25],
    [" 5.25 ", 5.25],
  ])("reads %j", (text, value) => {
    expect(updateConcertSchema.parse({ cost: text }).cost).toBe(value)
  })

  it.each(["latitude", "longitude", "cost"])(
    "refuses a very long %s without blocking",
    (field) => {
      const started = performance.now()
      const text = `${"1".repeat(200_000)}x`
      expect(updateConcertSchema.safeParse({ [field]: text }).success).toBe(
        false
      )
      expect(performance.now() - started).toBeLessThan(1000)
    }
  )
})

describe("bandIds with a repeated band", () => {
  it.each([
    ["create", createConcertSchema],
    ["update", updateConcertSchema],
  ])("keeps one entry on %s and lets the headliner win", (_label, schema) => {
    const parsed = schema.parse({
      ...VALID_CREATE,
      bandIds: [
        { bandId: "b1", isHeadliner: true },
        { bandId: "b2", isHeadliner: false },
        { bandId: "b3" },
        { bandId: "b1", isHeadliner: false },
        { bandId: "b2", isHeadliner: true },
        { bandId: "b3" },
      ],
    })

    expect(parsed.bandIds).toEqual([
      { bandId: "b1", isHeadliner: true },
      { bandId: "b2", isHeadliner: true },
      { bandId: "b3" },
    ])
  })
})

describe("updateConcertSchema", () => {
  it("allows partial updates and distinguishes absent vs cleared cost", () => {
    const empty = updateConcertSchema.safeParse({})
    expect(empty.success).toBe(true)
    if (empty.success) {
      expect(empty.data.cost).toBeUndefined()
      expect(empty.data.date).toBeUndefined()
    }

    for (const cleared of ["", null]) {
      const parsed = updateConcertSchema.safeParse({ cost: cleared })
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.cost).toBeNull()
      }
    }
  })

  it("allows clearing festivalId with null while refusing empty string", () => {
    const cleared = updateConcertSchema.safeParse({ festivalId: null })
    expect(cleared.success).toBe(true)
    if (cleared.success) {
      expect(cleared.data.festivalId).toBeNull()
    }
    expect(updateConcertSchema.safeParse({ festivalId: "" }).success).toBe(
      false
    )
  })
})
