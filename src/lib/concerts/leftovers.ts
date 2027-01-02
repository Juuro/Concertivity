import type { PrismaClient } from "../../generated/prisma/client"

/** The caller passes the client, so that it decides which database is used. */
export type ConcertClient = Pick<PrismaClient, "concert">

const WITHOUT_ATTENDEES = { attendees: { none: {} } }

/**
 * Concerts left behind by past account deletions. One that still names a
 * deprecated owner may be unmigrated data of an existing user, so it is kept.
 */
const LEFTOVER = { ...WITHOUT_ATTENDEES, userId: null }

export async function countLeftoverConcerts(
  client: ConcertClient
): Promise<{ leftover: number; keptWithOwner: number }> {
  const [leftover, keptWithOwner] = await Promise.all([
    client.concert.count({ where: LEFTOVER }),
    client.concert.count({
      where: { ...WITHOUT_ATTENDEES, userId: { not: null } },
    }),
  ])
  return { leftover, keptWithOwner }
}

/** Returns the number of deleted concerts. */
export async function deleteLeftoverConcerts(
  client: ConcertClient
): Promise<number> {
  const { count } = await client.concert.deleteMany({ where: LEFTOVER })
  return count
}
