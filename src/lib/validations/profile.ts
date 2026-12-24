import { z } from "zod"
import { textSchema } from "@/lib/validations/fields"

export const MAX_USERNAME_LENGTH = 50

const CURRENCIES = [
  "EUR",
  "USD",
  "GBP",
  "SEK",
  "NOK",
  "DKK",
  "CHF",
  "PLN",
  "CZK",
  "HUF",
] as const

const bare = (error: string) => ({ error, params: { bare: true } })

export const updateProfileSchema = z.object({
  // Length is checked in the route: a longer name already saved stays valid.
  username: textSchema
    .refine(
      (value) => /^[a-z0-9-]*$/.test(value),
      bare("Username can only contain lowercase letters, numbers, and hyphens")
    )
    .nullish(),
  // Empty means "leave unchanged".
  currency: z
    .string()
    .refine(
      (value) =>
        value === "" || (CURRENCIES as readonly string[]).includes(value),
      bare("Invalid currency")
    )
    .nullish(),
  isPublic: z.boolean().optional(),
  hideLocationPublic: z.boolean().optional(),
  hideCostPublic: z.boolean().optional(),
  includeUserIdInErrorReports: z.boolean().optional(),
})
