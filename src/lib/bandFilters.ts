import type { Prisma } from "@/generated/prisma/client"

/**
 * Bands without genres. The column allows null and `isEmpty` does not match
 * null, so both cases are listed.
 */
export const BANDS_WITHOUT_GENRES = {
  OR: [{ genres: { isEmpty: true } }, { genres: { equals: null } }],
} satisfies Prisma.BandWhereInput
