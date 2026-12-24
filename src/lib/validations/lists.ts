import { z } from "zod"
import {
  freeTextSchema,
  idSchema,
  limitSchema,
  pagingQuery,
  slugParamSchema,
  textSchema,
} from "@/lib/validations/fields"

const MAX_SEARCH_LENGTH = 100
const DEFAULT_THRESHOLD = 0.75

/** `year=` and friends come from empty filters, so they count as absent. */
const emptyAsAbsent = <S extends z.ZodType>(schema: S) =>
  z.preprocess((value) => value || undefined, schema.optional())

export const concertFiltersQuery = z.object({
  cursor: idSchema.optional(),
  direction: emptyAsAbsent(z.enum(["forward", "backward"])),
  year: emptyAsAbsent(
    z
      .string()
      .regex(/^\d{4}$/, "must be a four-digit year")
      .transform(Number)
  ),
  bandSlug: emptyAsAbsent(slugParamSchema),
  city: emptyAsAbsent(freeTextSchema),
})

export const festivalSearchQuery = z.object({
  q: textSchema
    .optional()
    .transform((value) =>
      (value ?? "").trim().slice(0, MAX_SEARCH_LENGTH).trim()
    ),
  limit: limitSchema(10, 50),
})

export const activityQuery = pagingQuery(20, 100).extend({
  action: freeTextSchema.optional(),
  targetType: freeTextSchema.optional(),
})

export const duplicatesQuery = z.object({
  limit: limitSchema(20, 50),
  threshold: z
    .string()
    .optional()
    .transform((value) => {
      const parsed = Number.parseFloat(value ?? "")
      return Number.isFinite(parsed) ? parsed : DEFAULT_THRESHOLD
    })
    .pipe(z.number().min(0).max(1)),
})

const NAME_MESSAGE = "Name parameter is required (min 2 characters)"

export const nameCheckQuery = z.object({
  name: textSchema
    .default("")
    .transform((value) => value.trim())
    .pipe(
      z
        .string()
        .min(2, { error: NAME_MESSAGE })
        .max(200, { error: "Name can be at most 200 characters" })
    ),
})
