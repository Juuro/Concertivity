import { z } from "zod"
import {
  httpUrlSchema,
  MAX_SLUG_LENGTH,
  textSchema,
} from "@/lib/validations/fields"

export const WEBSITE_URL_MESSAGE =
  "Invalid website URL. Must be a valid http:// or https:// URL."
const IMAGE_URL_MESSAGE =
  "Invalid image URL. Must be a valid http:// or https:// URL."
const LASTFM_URL_MESSAGE =
  "Invalid Last.fm URL. Must be a valid http:// or https:// URL."

const nameSchema = textSchema.trim().min(1).max(200)

export const createBandSchema = z.object({
  name: nameSchema,
  // Empty means "generate one", like an absent slug.
  slug: textSchema
    .max(MAX_SLUG_LENGTH)
    .regex(/^$|^[a-z0-9]+(-[a-z0-9]+)*$/)
    .nullish(),
  websiteUrl: httpUrlSchema(WEBSITE_URL_MESSAGE).optional(),
  lastfmUrl: httpUrlSchema(LASTFM_URL_MESSAGE).optional(),
  genres: z.array(textSchema.trim().min(1).max(50)).max(20).nullish(),
  bio: textSchema.max(5000).nullish(),
})

export const updateBandSchema = z.object({
  name: nameSchema.optional(),
  websiteUrl: httpUrlSchema(WEBSITE_URL_MESSAGE).optional(),
  imageUrl: httpUrlSchema(IMAGE_URL_MESSAGE).optional(),
})
