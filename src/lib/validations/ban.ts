import { z } from "zod"
import { textSchema } from "@/lib/validations/fields"

export const banUserSchema = z.object({
  reason: textSchema
    .nullish()
    .transform((value) => (value ? value.slice(0, 500) : null)),
  // Without a time zone the value is read on the server's clock, as before.
  expiresAt: z.iso
    .datetime({ local: true, offset: true })
    .nullish()
    .transform((value) => (value ? new Date(value) : null))
    .refine(
      (date) => date === null || date.getTime() > Date.now(),
      "must be in the future"
    ),
})
