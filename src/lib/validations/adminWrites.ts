import { z } from "zod"
import { booleanParamSchema, idSchema } from "@/lib/validations/fields"

// 100 is the largest page an admin list can show, so no selection is larger.
const idList = z.array(idSchema).min(1).max(100)

/** A list is required: no request deletes every orphaned festival. */
export const deleteFestivalsSchema = z.object({ festivalIds: idList })

export const mergeBandsSchema = z.object({
  sourceId: idSchema,
  targetId: idSchema,
})

export const bulkEnrichSchema = z.object({
  bandIds: idList,
  imageOnly: z.boolean().default(false),
})

export const bulkGeocodeSchema = z.object({ concertIds: idList })

export const enrichBandSchema = z.object({
  imageOnly: z.boolean().default(false),
})

export const orphanBandsDeleteQuery = z.object({ dryRun: booleanParamSchema })

export const deleteBandQuery = z.object({ force: booleanParamSchema })
