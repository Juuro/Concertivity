import { describe, expect, it } from "vitest"
import { applyPublicProfilePrivacy } from "@/lib/concerts/public-privacy"
import type { TransformedConcert } from "@/lib/concerts/types"

const NOW = new Date("2026-06-01T12:00:00Z")

function concert(
  overrides: Partial<TransformedConcert> = {}
): TransformedConcert {
  return {
    id: "c1",
    date: "2026-01-15T20:00:00.000Z",
    city: { lat: 52.52, lon: 13.405 },
    venue: "Columbiahalle",
    bands: [],
    isFestival: false,
    festival: null,
    fields: { geocoderAddressFields: { _normalized_city: "Berlin" } },
    attendance: { id: "uc1", userId: "u1", cost: "49.50", notes: "Great show" },
    userId: "u1",
    cost: "49.50",
    ...overrides,
  }
}

const visible = { hideLocation: false, hideCost: false, now: NOW }

describe("applyPublicProfilePrivacy", () => {
  describe("hide location", () => {
    it("blanks venue, coordinates and city", () => {
      const [out] = applyPublicProfilePrivacy([concert()], {
        ...visible,
        hideLocation: true,
      })

      expect(out.venue).toBeNull()
      expect(out.city).toEqual({ lat: 0, lon: 0 })
      expect(out.fields.geocoderAddressFields).toEqual({
        _normalized_city: "",
      })
    })

    it("removes the festival, whose name identifies the place", () => {
      const input = concert({
        isFestival: true,
        festival: { fields: { name: "Glastonbury", url: "https://example.org" } },
      })

      const [out] = applyPublicProfilePrivacy([input], {
        ...visible,
        hideLocation: true,
      })

      expect(out.festival).toBeNull()
      expect(JSON.stringify(out)).not.toContain("Glastonbury")
      expect(input.festival).not.toBeNull()
    })

    it("keeps the festival when hide location is off", () => {
      const input = concert({
        isFestival: true,
        festival: { fields: { name: "Glastonbury" } },
      })

      const [out] = applyPublicProfilePrivacy([input], visible)

      expect(out.festival).toEqual({ fields: { name: "Glastonbury" } })
    })

    it("blanks the date of upcoming concerts only", () => {
      const past = concert({ id: "past", date: "2026-01-15T20:00:00.000Z" })
      const future = concert({ id: "future", date: "2026-12-24T20:00:00.000Z" })

      const [outPast, outFuture] = applyPublicProfilePrivacy([past, future], {
        ...visible,
        hideLocation: true,
      })

      expect(outPast.date).toBe("2026-01-15T20:00:00.000Z")
      expect(outFuture.date).toBe("")
    })

    it("leaves location untouched when hide location is off", () => {
      const input = concert({ date: "2026-12-24T20:00:00.000Z" })
      const [out] = applyPublicProfilePrivacy([input], visible)

      expect(out.venue).toBe("Columbiahalle")
      expect(out.city).toEqual({ lat: 52.52, lon: 13.405 })
      expect(out.fields.geocoderAddressFields).toEqual({
        _normalized_city: "Berlin",
      })
      expect(out.date).toBe("2026-12-24T20:00:00.000Z")
    })
  })

  describe("hide cost", () => {
    it("nulls attendance.cost and the deprecated top-level cost", () => {
      const [out] = applyPublicProfilePrivacy([concert()], {
        ...visible,
        hideCost: true,
      })

      expect(out.cost).toBeNull()
      expect(out.attendance?.cost).toBeNull()
      expect(JSON.stringify(out)).not.toContain("49.50")
    })

    it("keeps cost when hide cost is off", () => {
      const [out] = applyPublicProfilePrivacy([concert()], visible)

      expect(out.cost).toBe("49.50")
      expect(out.attendance?.cost).toBe("49.50")
    })
  })

  describe("notes", () => {
    it.each([
      ["hide cost off", { ...visible }],
      ["hide cost on", { ...visible, hideCost: true }],
      ["everything hidden", { hideLocation: true, hideCost: true, now: NOW }],
    ])("never exposes notes (%s)", (_label, opts) => {
      const [out] = applyPublicProfilePrivacy([concert()], opts)

      expect(out.attendance?.notes).toBeNull()
      expect(JSON.stringify(out)).not.toContain("Great show")
    })

    it("keeps other attendance fields", () => {
      const [out] = applyPublicProfilePrivacy([concert()], visible)

      expect(out.attendance).toMatchObject({ id: "uc1", userId: "u1" })
    })
  })

  it("handles items without attendance", () => {
    const input = concert({ attendance: undefined, cost: undefined })

    expect(() =>
      applyPublicProfilePrivacy([input], {
        hideLocation: true,
        hideCost: true,
        now: NOW,
      })
    ).not.toThrow()
  })

  it("does not mutate its input", () => {
    const input = concert({ date: "2026-12-24T20:00:00.000Z" })
    const snapshot = structuredClone(input)

    applyPublicProfilePrivacy([input], {
      hideLocation: true,
      hideCost: true,
      now: NOW,
    })

    expect(input).toEqual(snapshot)
  })
})
