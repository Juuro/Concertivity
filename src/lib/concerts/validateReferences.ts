import { InvalidConcertReferenceError } from "@/lib/concerts/errors"
import { prisma } from "@/lib/prisma"

/**
 * Throws `InvalidConcertReferenceError` unless every referenced `bandId` and
 * `festivalId` exists. Call it before any write, including festival creation.
 */
export async function assertConcertReferencesExist({
  bandIds,
  festivalId,
}: {
  bandIds?: ReadonlyArray<{ bandId: string }>
  festivalId?: string | null
}): Promise<void> {
  if (bandIds && bandIds.length > 0) {
    const uniqueBandIds = [...new Set(bandIds.map((entry) => entry.bandId))]
    const existingBands = await prisma.band.findMany({
      where: { id: { in: uniqueBandIds } },
      select: { id: true },
    })
    if (existingBands.length !== uniqueBandIds.length) {
      throw new InvalidConcertReferenceError(
        "bandIds: one or more bands do not exist"
      )
    }
  }

  if (festivalId) {
    const existingFestival = await prisma.festival.findUnique({
      where: { id: festivalId },
      select: { id: true },
    })
    if (!existingFestival) {
      throw new InvalidConcertReferenceError("festivalId: festival not found")
    }
  }
}
