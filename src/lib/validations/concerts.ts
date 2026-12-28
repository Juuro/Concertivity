import { z } from "zod"
import { idSchema, textSchema } from "@/lib/validations/fields"

export const MAX_VENUE_LENGTH = 200
export const MAX_FESTIVAL_NAME_LENGTH = 200
/** Only bounds the request: well above the line-up of a large festival. */
export const MAX_BANDS_PER_CONCERT = 1000
/** Maximum value fitting Prisma `@db.Decimal(10, 2)` (99,999,999.99). */
export const MAX_CONCERT_COST_CENTS = 9_999_999_999
export const MAX_CONCERT_COST = MAX_CONCERT_COST_CENTS / 100

export const concertIdSchema = idSchema

const MAX_NUMERIC_STRING_LENGTH = 32
/** Digits after `\d+` need the dot, so a long digit string cannot backtrack. */
const NUMERIC_STRING_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/

function isValidCalendarDate(
  year: number,
  month: number,
  day: number
): boolean {
  if (
    year < 1000 ||
    year > 9999 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false
  }
  const probe = new Date(Date.UTC(year, month - 1, day))
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  )
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? (value === 0 ? 0 : value) : null
  }
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (trimmed.length > MAX_NUMERIC_STRING_LENGTH) return null
    if (!NUMERIC_STRING_RE.test(trimmed)) return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? (parsed === 0 ? 0 : parsed) : null
  }
  return null
}

const coordinateSchema = (min: number, max: number) =>
  z.unknown().transform((value, ctx) => {
    const parsed = parseFiniteNumber(value)
    if (parsed === null) {
      ctx.addIssue({
        code: "custom",
        message: "expected a finite number",
      })
      return z.NEVER
    }
    if (parsed < min || parsed > max) {
      ctx.addIssue({
        code: "custom",
        message: `must be between ${min} and ${max}`,
      })
      return z.NEVER
    }
    return parsed
  })

export const latitudeSchema = coordinateSchema(-90, 90)
export const longitudeSchema = coordinateSchema(-180, 180)

export const concertDateSchema = textSchema
  .trim()
  .min(1, "required")
  .transform((value, ctx) => {
    const dateOnly = DATE_ONLY_RE.exec(value)
    if (dateOnly) {
      const year = Number(dateOnly[1])
      const month = Number(dateOnly[2])
      const day = Number(dateOnly[3])
      if (!isValidCalendarDate(year, month, day)) {
        ctx.addIssue({ code: "custom", message: "must be a valid date" })
        return z.NEVER
      }
      return new Date(Date.UTC(year, month - 1, day))
    }

    const isoDateTime = ISO_DATETIME_RE.exec(value)
    if (isoDateTime) {
      const year = Number(isoDateTime[1])
      const month = Number(isoDateTime[2])
      const day = Number(isoDateTime[3])
      const hour = Number(isoDateTime[4])
      const minute = Number(isoDateTime[5])
      const second = isoDateTime[6] !== undefined ? Number(isoDateTime[6]) : 0

      if (
        !isValidCalendarDate(year, month, day) ||
        hour > 23 ||
        minute > 59 ||
        second > 59
      ) {
        ctx.addIssue({ code: "custom", message: "must be a valid date" })
        return z.NEVER
      }

      const parsed = new Date(value)
      if (
        !Number.isFinite(parsed.getTime()) ||
        parsed.getUTCFullYear() < 1000 ||
        parsed.getUTCFullYear() > 9999
      ) {
        ctx.addIssue({ code: "custom", message: "must be a valid date" })
        return z.NEVER
      }
      return parsed
    }

    ctx.addIssue({ code: "custom", message: "must be a valid date" })
    return z.NEVER
  })

export const venueSchema = textSchema.trim().min(1).max(MAX_VENUE_LENGTH)

export const festivalNameSchema = textSchema
  .trim()
  .min(1)
  .max(MAX_FESTIVAL_NAME_LENGTH)

export const bandEntrySchema = z.object({
  bandId: idSchema,
  isHeadliner: z.boolean().optional(),
})

/**
 * Keeps one entry per band; a headliner entry wins. Stored concerts can hold a
 * band as shared headliner and as the user's support act (for example after an
 * admin band merge), and the edit form sends both entries back.
 */
export const bandIdsSchema = z
  .array(bandEntrySchema)
  .max(MAX_BANDS_PER_CONCERT)
  .transform((items) => {
    const byId = new Map<string, z.output<typeof bandEntrySchema>>()
    for (const item of items) {
      const kept = byId.get(item.bandId)
      if (!kept || (item.isHeadliner && !kept.isHeadliner)) {
        byId.set(item.bandId, item)
      }
    }
    return [...byId.values()]
  })

function costFieldSchema<Empty extends null | undefined>(emptyValue: Empty) {
  return z
    .unknown()
    .optional()
    .transform((value, ctx): number | Empty | undefined => {
      if (value === undefined) return undefined
      if (value === null || value === "") return emptyValue

      const parsed = parseFiniteNumber(value)
      if (parsed === null) {
        ctx.addIssue({
          code: "custom",
          message: "must be a valid non-negative number",
        })
        return z.NEVER
      }
      if (parsed < 0) {
        ctx.addIssue({
          code: "custom",
          message: "must be a non-negative number",
        })
        return z.NEVER
      }
      if (Math.round(parsed * 100) > MAX_CONCERT_COST_CENTS) {
        ctx.addIssue({
          code: "custom",
          message: `must not exceed ${MAX_CONCERT_COST}`,
        })
        return z.NEVER
      }
      return parsed
    })
}

export const createConcertSchema = z.object({
  date: concertDateSchema,
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  venue: venueSchema,
  isFestival: z.boolean().default(false),
  festivalId: idSchema.nullish().transform((value) => value ?? undefined),
  festivalName: festivalNameSchema
    .nullish()
    .transform((value) => value ?? undefined),
  cost: costFieldSchema(undefined),
  bandIds: bandIdsSchema.default([]),
})

export const updateConcertSchema = z.object({
  date: concertDateSchema.optional(),
  latitude: latitudeSchema.optional(),
  longitude: longitudeSchema.optional(),
  venue: venueSchema.optional(),
  isFestival: z.boolean().optional(),
  festivalId: idSchema.nullish(),
  festivalName: festivalNameSchema
    .nullish()
    .transform((value) => value ?? undefined),
  cost: costFieldSchema(null),
  bandIds: bandIdsSchema.optional(),
})

export type CreateConcertBody = z.output<typeof createConcertSchema>
export type UpdateConcertBody = z.output<typeof updateConcertSchema>
