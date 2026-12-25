import { z } from "zod"
import { validateWebsiteUrl } from "@/utils/validation"

const MAX_OFFSET = 1_000_000_000

/** Base of every text value: PostgreSQL cannot store the null character. */
export const textSchema = z
  .string()
  .refine((value) => !value.includes("\u0000"), "contains a null character")

export const freeTextSchema = textSchema.max(200)
export const idSchema = textSchema.min(1).max(64)
/** A name has at most 200 characters, and slugify turns some into two. */
export const MAX_SLUG_LENGTH = 400
export const slugParamSchema = textSchema.min(1).max(MAX_SLUG_LENGTH)

export const booleanParamSchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true")
  .optional()

/** An http(s) link. Empty text and null both mean "no link". */
export const httpUrlSchema = (message: string) =>
  textSchema
    .max(2048)
    .nullable()
    .transform((value, ctx) => {
      if (value === null || value === "") return null

      const url = validateWebsiteUrl(value)
      if (url) return url

      // `bare`: the message is a full sentence, shown without the field name.
      ctx.addIssue({ code: "custom", message, params: { bare: true } })
      return z.NEVER
    })

const clamped = (fallback: number, min: number, max: number) =>
  z
    .string()
    .optional()
    .transform((value) => {
      const parsed = Number.parseInt(value ?? "", 10)
      return Number.isFinite(parsed)
        ? Math.min(Math.max(parsed, min), max)
        : fallback
    })

export const limitSchema = (fallback: number, max: number) =>
  clamped(fallback, 1, max)

/** Lenient on purpose: paging degrades to a usable page instead of failing. */
export const pagingQuery = (defaultLimit: number, maxLimit: number) =>
  z.object({
    limit: limitSchema(defaultLimit, maxLimit),
    offset: clamped(0, 0, MAX_OFFSET),
  })
