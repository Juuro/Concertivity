import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

export type ReferenceValidationResult =
  | { ok: true }
  | { ok: false; response: NextResponse<{ error: string }> }

/**
 * Verifies that every referenced `bandId` and `festivalId` exists in the
 * database before any write (including festival creation) runs.
 */
export async function validateConcertReferences({
  bandIds,
  festivalId,
}: {
  bandIds?: ReadonlyArray<{ bandId: string }>
  festivalId?: string | null
}): Promise<ReferenceValidationResult> {
  if (bandIds && bandIds.length > 0) {
    const uniqueBandIds = [...new Set(bandIds.map((entry) => entry.bandId))]
    const existingBands = await prisma.band.findMany({
      where: { id: { in: uniqueBandIds } },
      select: { id: true },
    })
    if (existingBands.length !== uniqueBandIds.length) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "bandIds: one or more bands do not exist" },
          { status: 400 }
        ),
      }
    }
  }

  if (festivalId) {
    const existingFestival = await prisma.festival.findUnique({
      where: { id: festivalId },
      select: { id: true },
    })
    if (!existingFestival) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "festivalId: festival not found" },
          { status: 400 }
        ),
      }
    }
  }

  return { ok: true }
}
