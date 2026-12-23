import type { GeocodingData } from "@/types/geocoding"
import type { TransformedConcert } from "./types"

export interface PublicProfilePrivacyOptions {
  /** Target user's `hideLocationPublic` setting. */
  hideLocation: boolean
  /** Target user's `hideCostPublic` setting. */
  hideCost: boolean
  /** Reference time for "upcoming concert" (injectable for tests). */
  now?: Date
}

/**
 * Projects concerts of one user for a viewer who is NOT that user.
 *
 * - Notes are always removed (no public-notes setting exists).
 * - `hideCost` removes cost from `attendance.cost` and the deprecated top-level `cost`.
 * - `hideLocation` blanks venue, coordinates, city and the date of upcoming concerts.
 *
 * Pure: never mutates its input. API routes must not pass owners through this
 * function. The public profile page does: its first render shows every viewer,
 * the owner included, the public view.
 */
export function applyPublicProfilePrivacy(
  items: TransformedConcert[],
  { hideLocation, hideCost, now = new Date() }: PublicProfilePrivacyOptions
): TransformedConcert[] {
  return items.map((item) => {
    const result: TransformedConcert = { ...item }

    if (item.attendance) {
      result.attendance = {
        ...item.attendance,
        notes: null,
        ...(hideCost && { cost: null }),
      }
    }

    if (hideCost) {
      result.cost = null
    }

    if (hideLocation) {
      result.venue = null
      // A festival name (e.g. "Glastonbury") identifies the place.
      result.festival = null
      result.city = { lat: 0, lon: 0 }
      result.fields = {
        ...item.fields,
        geocoderAddressFields: { _normalized_city: "" } as GeocodingData,
      }
      if (new Date(item.date) > now) {
        result.date = ""
      }
    }

    return result
  })
}
